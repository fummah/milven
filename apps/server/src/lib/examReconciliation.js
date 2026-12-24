import {
	ATTEMPT_STATUS,
	MOCK_STATUS,
	SUBMISSION_REASON,
	attemptDeadlineDate,
	findMockContextForExam,
	isTerminalAttemptStatus,
	isTerminalMockStatus,
	reconcileMockStateInTx,
	sweepExamLifecycle
} from './examLifecycle.js';

function attemptRepairFor(attempt, parentMock, now) {
	if (!attempt || attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) return null;
	if (parentMock && isTerminalMockStatus(parentMock.status)) {
		const targetStatus = parentMock.status === MOCK_STATUS.CANCELLED
			? ATTEMPT_STATUS.CANCELLED
			: parentMock.status === MOCK_STATUS.TERMINATED
				? ATTEMPT_STATUS.TERMINATED
				: parentMock.status === MOCK_STATUS.FAILED
					? ATTEMPT_STATUS.FAILED
					: ATTEMPT_STATUS.CLOSED;
		return {
			action: 'finalize_terminal_attempt',
			targetStatus,
			submissionReason: parentMock.statusReason || SUBMISSION_REASON.ADMIN_CLOSED,
			preserveExistingScore: attempt.scorePercent != null
		};
	}
	const deadline = attemptDeadlineDate(attempt, parentMock);
	if (deadline && now.getTime() >= deadline.getTime()) {
		return {
			action: 'expire_in_progress_attempt',
			targetStatus: ATTEMPT_STATUS.EXPIRED,
			submissionReason: SUBMISSION_REASON.TIME_EXPIRED,
			deadlineAt: deadline.toISOString(),
			preserveExistingScore: attempt.scorePercent != null
		};
	}
	return null;
}

async function legacyScheduledCandidates(prisma) {
	if (!prisma?.mockExam?.findMany) return [];
	const legacy = await prisma.mockExam.findMany({
		where: { isScheduled: true, scheduledExamId: null },
		select: {
			id: true, userId: true, courseId: true, title: true, scheduledById: true,
			availableFrom: true, availableUntil: true, breakMinutes: true,
			session1Minutes: true, session2Minutes: true,
			session1ExamId: true, session2ExamId: true, status: true,
			createdAt: true
		}
	}).catch(() => []);
	return legacy.map(mock => ({
		action: 'backfill_master_schedule',
		mockExamId: mock.id,
		userId: mock.userId,
		courseId: mock.courseId,
		title: mock.title || 'Scheduled Mock Exam',
		scheduledById: mock.scheduledById,
		session1ExamId: mock.session1ExamId,
		session2ExamId: mock.session2ExamId
	}));
}

export async function scanExamLifecycleReconciliation(prisma, { now = new Date() } = {}) {
	const report = {
		generatedAt: now.toISOString(),
		summary: {
			activeAttemptsScanned: 0,
			attemptsToFinalize: 0,
			mocksToReconcile: 0,
			expiredUnstartedMocks: 0,
			expiredBreaks: 0,
			staleSessionMocks: 0,
			legacyScheduledMocksToBackfill: 0,
			expiredMasterSchedules: 0,
			totalRepairs: 0
		},
		candidates: []
	};

	const activeAttempts = await prisma.examAttempt.findMany({
		where: { status: ATTEMPT_STATUS.IN_PROGRESS },
		include: { exam: { select: { id: true, name: true, timeLimitMinutes: true } } },
		orderBy: { startedAt: 'asc' }
	}).catch(() => []);
	report.summary.activeAttemptsScanned = activeAttempts.length;
	for (const attempt of activeAttempts) {
		const context = await findMockContextForExam(prisma, attempt.examId, attempt.userId);
		const parentMock = context?.mock || null;
		const repair = attemptRepairFor(attempt, parentMock, now);
		if (!repair) continue;
		report.summary.attemptsToFinalize += 1;
		report.candidates.push({
			entity: 'ExamAttempt',
			id: attempt.id,
			userId: attempt.userId,
			examId: attempt.examId,
			mockExamId: parentMock?.id || null,
			currentStatus: attempt.status,
			currentScorePercent: attempt.scorePercent,
			...repair
		});
	}

	const mocks = await prisma.mockExam.findMany({
		where: { status: { notIn: [MOCK_STATUS.COMPLETED, MOCK_STATUS.CANCELLED, MOCK_STATUS.EXPIRED, MOCK_STATUS.CLOSED, MOCK_STATUS.TERMINATED, MOCK_STATUS.FAILED] } },
		select: {
			id: true, userId: true, status: true, isScheduled: true, availableFrom: true,
			availableUntil: true, breakEndsAt: true, session1ExamId: true, session2ExamId: true,
			session1Score: true, session2Score: true
		}
	}).catch(() => []);
	const mockByExamId = new Map();
	for (const mock of mocks) {
		if (mock.session1ExamId) mockByExamId.set(mock.session1ExamId, { mock, session: 1 });
		if (mock.session2ExamId) mockByExamId.set(mock.session2ExamId, { mock, session: 2 });
	}
	if (mocks.length) {
		const attempts = await prisma.examAttempt.findMany({
			where: {
				status: { notIn: [ATTEMPT_STATUS.IN_PROGRESS] },
				OR: [
					{ examId: { in: mocks.map(m => m.session1ExamId).filter(Boolean) } },
					{ examId: { in: mocks.map(m => m.session2ExamId).filter(Boolean) } }
				]
			},
			orderBy: [{ startedAt: 'desc' }],
			select: { examId: true, userId: true, status: true, scorePercent: true }
		}).catch(() => []);
		const latestByMock = new Map();
		for (const attempt of attempts) {
			const match = mockByExamId.get(attempt.examId);
			if (!match) continue;
			const key = `${match.mock.id}:${match.session}`;
			if (!latestByMock.has(key) && attempt.userId === match.mock.userId) latestByMock.set(key, attempt);
		}
		for (const mock of mocks) {
			let action = null;
			if ([MOCK_STATUS.PENDING, MOCK_STATUS.SCHEDULED].includes(mock.status) && mock.availableUntil && now >= new Date(mock.availableUntil)) {
				action = { action: 'expire_unstarted_mock', targetStatus: MOCK_STATUS.EXPIRED, submissionReason: SUBMISSION_REASON.AVAILABILITY_EXPIRED };
				report.summary.expiredUnstartedMocks += 1;
			} else if (mock.status === MOCK_STATUS.BREAK && mock.breakEndsAt && now >= new Date(mock.breakEndsAt)) {
				action = { action: 'complete_expired_break', targetStatus: MOCK_STATUS.COMPLETED, submissionReason: SUBMISSION_REASON.BREAK_EXPIRED };
				report.summary.expiredBreaks += 1;
			} else if (mock.status === MOCK_STATUS.SESSION1) {
				const latest = latestByMock.get(`${mock.id}:1`);
				if (latest && isTerminalAttemptStatus(latest.status)) {
					action = { action: 'reconcile_session1_mock', targetStatus: mock.session2ExamId ? MOCK_STATUS.BREAK : MOCK_STATUS.COMPLETED };
					report.summary.staleSessionMocks += 1;
				}
			} else if (mock.status === MOCK_STATUS.SESSION2) {
				const latest = latestByMock.get(`${mock.id}:2`);
				if (latest && isTerminalAttemptStatus(latest.status)) {
					action = { action: 'complete_session2_mock', targetStatus: MOCK_STATUS.COMPLETED };
					report.summary.staleSessionMocks += 1;
				}
			}
			if (action) {
				report.summary.mocksToReconcile += 1;
				report.candidates.push({
					entity: 'MockExam',
					id: mock.id,
					userId: mock.userId,
					currentStatus: mock.status,
					...action
				});
			}
		}
	}

	const legacy = await legacyScheduledCandidates(prisma);
	report.summary.legacyScheduledMocksToBackfill = legacy.length;
	for (const candidate of legacy) {
		report.candidates.push({ entity: 'MockExamSchedule', ...candidate });
	}
	report.summary.totalRepairs = report.summary.attemptsToFinalize
		+ report.summary.mocksToReconcile
		+ report.summary.legacyScheduledMocksToBackfill;

	if (prisma?.mockExamSchedule?.findMany) {
		const expiredMasters = await prisma.mockExamSchedule.findMany({
			where: { status: { in: ['SCHEDULED', 'ACTIVE'] }, availableUntil: { lte: now } },
			select: { id: true, title: true, status: true, availableUntil: true }
		}).catch(() => []);
		report.summary.expiredMasterSchedules = expiredMasters.length;
		for (const master of expiredMasters) {
			report.candidates.push({
				entity: 'MockExamSchedule',
				id: master.id,
				action: 'expire_master_schedule',
				title: master.title,
				currentStatus: master.status,
				availableUntil: master.availableUntil,
				targetStatus: 'EXPIRED'
			});
		}
		report.summary.totalRepairs += expiredMasters.length;
	}

	return report;
}

function masterLegacyStatus(mock) {
	if (mock.status === MOCK_STATUS.CANCELLED) return 'CANCELLED';
	if (mock.status === MOCK_STATUS.EXPIRED) return 'EXPIRED';
	if (isTerminalMockStatus(mock.status)) return 'CLOSED';
	const now = Date.now();
	if (mock.availableUntil && now >= new Date(mock.availableUntil).getTime()) return 'EXPIRED';
	if (mock.availableFrom && now < new Date(mock.availableFrom).getTime()) return 'SCHEDULED';
	return 'ACTIVE';
}

async function backfillLegacyScheduledMocks(prisma, { now = new Date(), limit = 10000 } = {}) {
	const legacy = await prisma.mockExam.findMany({
		where: { isScheduled: true, scheduledExamId: null },
		take: limit
	}).catch(() => []);
	let created = 0;
	for (const mock of legacy) {
		const didCreate = await prisma.$transaction(async tx => {
			const fresh = await tx.mockExam.findUnique({ where: { id: mock.id } });
			if (!fresh || fresh.scheduledExamId) return false;
			const schedule = await tx.mockExamSchedule.create({
				data: {
					title: fresh.title || 'Scheduled Mock Exam',
					courseId: fresh.courseId,
					scheduledById: fresh.scheduledById || fresh.userId,
					session1ExamId: fresh.session1ExamId,
					session2ExamId: fresh.session2ExamId,
					breakMinutes: fresh.breakMinutes,
					session1Minutes: fresh.session1Minutes,
					session2Minutes: fresh.session2Minutes,
					availableFrom: fresh.availableFrom,
					availableUntil: fresh.availableUntil,
					status: masterLegacyStatus(fresh),
					closedAt: isTerminalMockStatus(fresh.status) ? (fresh.completedAt || now) : null,
					cancelledAt: fresh.status === MOCK_STATUS.CANCELLED ? (fresh.cancelledAt || fresh.completedAt || now) : null
				}
			});
			await tx.mockExam.update({
				where: { id: fresh.id },
				data: { scheduledExamId: schedule.id }
			});
			return true;
		}).catch(() => false);
		if (didCreate) created += 1;
	}
	return created;
}

/**
 * Transactional repair application. It never deletes rows and never overwrites
 * a non-null score (lifecycle finalization preserves existing scorePercent).
 */
export async function applyExamLifecycleReconciliation(prisma, { now = new Date(), limit = 5000 } = {}) {
	const before = await scanExamLifecycleReconciliation(prisma, { now });
	const sweep = await sweepExamLifecycle(prisma, { now, limit });
	const backfilled = await backfillLegacyScheduledMocks(prisma, { now });
	const after = await scanExamLifecycleReconciliation(prisma, { now });
	return {
		before,
		applied: {
			sweep,
			legacyMastersBackfilled: backfilled
		},
		after,
		idempotentCheck: {
			remainingRepairs: after.summary.totalRepairs,
			ok: after.summary.totalRepairs === 0
		}
	};
}

// Exported for transaction-level tests.
export { reconcileMockStateInTx };
