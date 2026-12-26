import { applyL3MarkingExclusions, computeAttemptScorePercent } from './examScoring.js';
import { getExamPolicyByCategory } from './examSecurityPolicy.js';

export const MOCK_STATUS = Object.freeze({
	SCHEDULED: 'SCHEDULED',
	PENDING: 'PENDING',
	SESSION1: 'SESSION1',
	BREAK: 'BREAK',
	SESSION2: 'SESSION2',
	COMPLETED: 'COMPLETED',
	CANCELLED: 'CANCELLED',
	EXPIRED: 'EXPIRED',
	CLOSED: 'CLOSED',
	TERMINATED: 'TERMINATED',
	FAILED: 'FAILED'
});

export const ATTEMPT_STATUS = Object.freeze({
	IN_PROGRESS: 'IN_PROGRESS',
	SUBMITTED: 'SUBMITTED',
	EXPIRED: 'EXPIRED',
	CLOSED: 'CLOSED',
	TERMINATED: 'TERMINATED',
	CANCELLED: 'CANCELLED',
	FAILED: 'FAILED'
});

export const SUBMISSION_REASON = Object.freeze({
	STUDENT_SUBMITTED: 'STUDENT_SUBMITTED',
	TIME_EXPIRED: 'TIME_EXPIRED',
	ADMIN_FORCE_SUBMIT: 'ADMIN_FORCE_SUBMIT',
	ADMIN_CLOSED: 'ADMIN_CLOSED',
	ADMIN_CANCELLED: 'ADMIN_CANCELLED',
	MOCK_CANCELLED: 'MOCK_CANCELLED',
	MASTER_CLOSED: 'MASTER_CLOSED',
	MASTER_CANCELLED: 'MASTER_CANCELLED',
	TERMINATED: 'TERMINATED',
	FAILED: 'FAILED',
	AVAILABILITY_EXPIRED: 'AVAILABILITY_EXPIRED',
	BREAK_EXPIRED: 'BREAK_EXPIRED',
	STUDENT_CANCELLED: 'STUDENT_CANCELLED'
});

export const TERMINAL_MOCK_STATUSES = new Set([
	MOCK_STATUS.COMPLETED,
	MOCK_STATUS.CANCELLED,
	MOCK_STATUS.EXPIRED,
	MOCK_STATUS.CLOSED,
	MOCK_STATUS.TERMINATED,
	MOCK_STATUS.FAILED
]);

export const TERMINAL_ATTEMPT_STATUSES = new Set([
	ATTEMPT_STATUS.SUBMITTED,
	ATTEMPT_STATUS.EXPIRED,
	ATTEMPT_STATUS.CLOSED,
	ATTEMPT_STATUS.TERMINATED,
	ATTEMPT_STATUS.CANCELLED,
	ATTEMPT_STATUS.FAILED
]);

export const MOCK_STATUS_LABELS = Object.freeze({
	SCHEDULED: 'Scheduled',
	PENDING: 'Pending',
	SESSION1: 'Session 1',
	BREAK: 'On Break',
	SESSION2: 'Session 2',
	IN_PROGRESS: 'In Progress',
	COMPLETED: 'Completed',
	CANCELLED: 'Cancelled',
	EXPIRED: 'Expired',
	CLOSED: 'Closed',
	TERMINATED: 'Terminated',
	FAILED: 'Failed'
});

export function isTerminalMockStatus(status) {
	return TERMINAL_MOCK_STATUSES.has(String(status || '').toUpperCase());
}

export function isTerminalAttemptStatus(status) {
	return TERMINAL_ATTEMPT_STATUSES.has(String(status || '').toUpperCase());
}

export function statusLabel(status) {
	const key = String(status || '').toUpperCase();
	return MOCK_STATUS_LABELS[key] || key || 'Unknown';
}

export function attemptDeadlineDate(attempt, parentMock = null) {
	if (!attempt) return null;
	let deadline = attempt.deadlineAt ? new Date(attempt.deadlineAt) : null;
	if (!deadline && attempt.exam?.timeLimitMinutes && attempt.startedAt) {
		deadline = new Date(new Date(attempt.startedAt).getTime() + Number(attempt.exam.timeLimitMinutes) * 60 * 1000);
	}
	if (!deadline) return null;
	if (parentMock?.isScheduled && parentMock.availableUntil) {
		const availabilityEnd = new Date(parentMock.availableUntil);
		if (availabilityEnd.getTime() < deadline.getTime()) deadline = availabilityEnd;
	}
	return Number.isFinite(deadline.getTime()) ? deadline : null;
}

export function remainingSecondsUntil(date, now = new Date()) {
	if (!date) return null;
	const ms = new Date(date).getTime() - new Date(now).getTime();
	if (!Number.isFinite(ms)) return null;
	return Math.max(0, Math.floor(ms / 1000));
}

async function runInTransaction(prisma, fn, { timeout = 25000 } = {}) {
	if (typeof prisma?.$transaction !== 'function') return fn(prisma);
	return prisma.$transaction(tx => fn(tx), { timeout });
}

export async function withUserExamLock(prisma, userId, fn) {
	if (!userId) return runInTransaction(prisma, fn);
	if (typeof prisma?.$transaction !== 'function') return fn(prisma);
	return prisma.$transaction(async tx => {
		try {
			if (typeof tx.$queryRaw === 'function') {
				await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${String(userId)} FOR UPDATE`;
			}
		} catch {
			// The row lock is best-effort on older databases/test doubles. The
			// transaction still provides consistency for the lifecycle mutation.
		}
		return fn(tx);
	}, { timeout: 60000 });
}

async function lockUsersInTx(tx, userIds) {
	if (typeof tx.$queryRaw !== 'function') return;
	for (const userId of [...new Set(userIds.filter(Boolean))].sort()) {
		try {
			await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${String(userId)} FOR UPDATE`;
		} catch {
			// Ignore lock failures for non-PostgreSQL test doubles.
		}
	}
}

export async function findMockContextForExam(prisma, examId, userId = null) {
	if (!prisma?.mockExam || !examId) return null;
	const ownerWhere = userId ? { userId } : {};
	for (const [field, session] of [['session1ExamId', 1], ['session2ExamId', 2]]) {
		const mock = await prisma.mockExam.findFirst({
			where: { ...ownerWhere, [field]: examId },
			include: { course: { select: { id: true, name: true, level: true } } }
		}).catch(() => null);
		if (!mock) continue;
		return {
			mock,
			session,
			currentSession: session,
			examId,
			mockExamId: mock.id,
			ownerMatches: userId ? mock.userId === userId : null,
			availability: {
				isScheduled: Boolean(mock.isScheduled),
				availableFrom: mock.availableFrom || null,
				availableUntil: mock.availableUntil || null
			},
			lifecycleStatus: mock.status || null,
			terminal: isTerminalMockStatus(mock.status)
		};
	}
	return null;
}

export async function findMockForExam(prisma, examId, userId = null) {
	return (await findMockContextForExam(prisma, examId, userId))?.mock || null;
}

async function mockPolicy(prisma) {
	try {
		return (await getExamPolicyByCategory(prisma, 'mock')).policy;
	} catch {
		return null;
	}
}

async function finalizeAttemptInTx(tx, attemptOrId, {
	status = ATTEMPT_STATUS.SUBMITTED,
	reason = SUBMISSION_REASON.STUDENT_SUBMITTED,
	now = new Date(),
	submittedAt = null,
	preserveScore = false
} = {}) {
	const id = typeof attemptOrId === 'string' ? attemptOrId : attemptOrId?.id;
	if (!id) return attemptOrId;
	const attempt = await tx.examAttempt.findUnique({ where: { id } });
	if (!attempt || attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) return attempt;
	await applyL3MarkingExclusions(tx, id);
	const computedScore = await computeAttemptScorePercent(tx, id);
	const scorePercent = preserveScore && attempt.scorePercent != null ? attempt.scorePercent : computedScore;
	const timestamp = submittedAt ? new Date(submittedAt) : now;
	const data = {
		status,
		submissionReason: reason,
		submittedAt: attempt.submittedAt || timestamp,
		scorePercent,
		timeRemainingSec: 0,
		secureMode: false,
		activeSessionId: null,
		activeSessionSeenAt: null
	};
	if (status === ATTEMPT_STATUS.TERMINATED) {
		data.terminatedAt = timestamp;
		data.integrityStatus = 'TERMINATED';
		data.integrityFlagged = true;
	}
	if ([ATTEMPT_STATUS.CLOSED, ATTEMPT_STATUS.CANCELLED, ATTEMPT_STATUS.FAILED].includes(status)) {
		data.closedAt = timestamp;
	}
	return tx.examAttempt.update({ where: { id }, data });
}

async function latestAttemptForExam(tx, examId, userId) {
	if (!examId || !userId) return null;
	return tx.examAttempt.findFirst({
		where: { examId, userId },
		orderBy: [{ startedAt: 'desc' }, { submittedAt: 'desc' }]
	}).catch(() => null);
}

/**
 * Bring a single MockExam assignment in line with authoritative time/deadline
 * state. Safe to call repeatedly; never touches other students.
 */
export async function reconcileMockStateInTx(tx, mockId, { now = new Date(), policy = null } = {}) {
	if (!mockId) return null;
	let mock = await tx.mockExam.findUnique({ where: { id: mockId } });
	if (!mock || isTerminalMockStatus(mock.status)) return mock;
	const effectivePolicy = policy || (mock.status === MOCK_STATUS.BREAK ? await mockPolicy(tx) : null);

	// Published scheduled assignments move Scheduled -> Pending -> Expired.
	if (mock.status === MOCK_STATUS.SCHEDULED || mock.status === MOCK_STATUS.PENDING) {
		const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
		const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
		if (mock.isScheduled && until && now.getTime() >= until.getTime()) {
			return tx.mockExam.update({
				where: { id: mock.id },
				data: {
					status: MOCK_STATUS.EXPIRED,
					statusReason: SUBMISSION_REASON.AVAILABILITY_EXPIRED,
					expiredAt: now,
					completedAt: mock.completedAt || now
				}
			});
		}
		const desired = mock.isScheduled && from && now.getTime() < from.getTime()
			? MOCK_STATUS.SCHEDULED
			: MOCK_STATUS.PENDING;
		if (mock.status !== desired) {
			mock = await tx.mockExam.update({ where: { id: mock.id }, data: { status: desired } });
		}
		return mock;
	}

	// Once a scheduled availability window closes, any still-active assigned
	// examination must terminate even if an attempt deadline was longer.
	if (mock.isScheduled && mock.availableUntil && now.getTime() >= new Date(mock.availableUntil).getTime()) {
		return tx.mockExam.update({
			where: { id: mock.id },
			data: {
				status: MOCK_STATUS.EXPIRED,
				statusReason: SUBMISSION_REASON.AVAILABILITY_EXPIRED,
				expiredAt: now,
				completedAt: mock.completedAt || now
			}
		});
	}

	if (mock.status === MOCK_STATUS.BREAK) {
		if (!mock.breakEndsAt) return mock;
		const graceMs = effectivePolicy?.allowEarlySession2 === false ? 2 * 60 * 1000 : 0;
		if (now.getTime() < new Date(mock.breakEndsAt).getTime() + graceMs) return mock;
		const session1Score = mock.session1Score ?? 0;
		const session2Score = mock.session2Score ?? 0;
		return tx.mockExam.update({
			where: { id: mock.id },
			data: {
				status: MOCK_STATUS.COMPLETED,
				statusReason: SUBMISSION_REASON.BREAK_EXPIRED,
				session2Score,
				totalScore: Math.round(((session1Score + session2Score) / 2) * 10) / 10,
				completedAt: now
			}
		});
	}

	if (mock.status === MOCK_STATUS.SESSION1) {
		const latest = await latestAttemptForExam(tx, mock.session1ExamId, mock.userId);
		if (!latest || !isTerminalAttemptStatus(latest.status)) return mock;
		const session1Score = mock.session1Score ?? latest.scorePercent ?? 0;
		if (mock.session2ExamId) {
			const breakStartedAt = mock.breakStartedAt || latest.submittedAt || now;
			const breakEndsAt = mock.breakEndsAt || new Date(new Date(breakStartedAt).getTime() + Math.max(0, Number(mock.breakMinutes) || 0) * 60 * 1000);
			if (now.getTime() >= new Date(breakEndsAt).getTime()) {
				const session2Score = mock.session2Score ?? 0;
				return tx.mockExam.update({
					where: { id: mock.id },
					data: {
						status: MOCK_STATUS.COMPLETED,
						statusReason: SUBMISSION_REASON.BREAK_EXPIRED,
						session1Score,
						session2Score,
						totalScore: Math.round(((session1Score + session2Score) / 2) * 10) / 10,
						completedAt: now
					}
				});
			}
			return tx.mockExam.update({
				where: { id: mock.id },
				data: {
					status: MOCK_STATUS.BREAK,
					statusReason: null,
					session1Score,
					breakStartedAt,
					breakEndsAt
				}
			});
		}
		return tx.mockExam.update({
			where: { id: mock.id },
			data: {
				status: MOCK_STATUS.COMPLETED,
				session1Score,
				totalScore: session1Score,
				completedAt: latest.submittedAt || now
			}
		});
	}

	if (mock.status === MOCK_STATUS.SESSION2) {
		const latest = await latestAttemptForExam(tx, mock.session2ExamId, mock.userId);
		if (!latest || !isTerminalAttemptStatus(latest.status)) return mock;
		const session1Score = mock.session1Score ?? 0;
		const session2Score = latest.scorePercent ?? mock.session2Score ?? 0;
		return tx.mockExam.update({
			where: { id: mock.id },
			data: {
				status: MOCK_STATUS.COMPLETED,
				session2Score,
				totalScore: Math.round(((session1Score + session2Score) / 2) * 10) / 10,
				completedAt: latest.submittedAt || now
			}
		});
	}

	return mock;
}

export async function reconcileMockState(prisma, mockId, { now = new Date(), policy = null } = {}) {
	return runInTransaction(prisma, tx => reconcileMockStateInTx(tx, mockId, { now, policy }));
}

async function sweepUserLifecycleInTx(tx, userId, { now = new Date(), policy = null } = {}) {
	const result = { expiredAttempts: 0, terminalAttempts: 0, expiredMocks: 0, reconciledMocks: 0, failed: 0 };
	if (!userId) return result;
	const mocks = await tx.mockExam.findMany({ where: { userId } }).catch(() => []);
	const mockByExamId = new Map();
	for (const mock of mocks) {
		if (mock.session1ExamId) mockByExamId.set(mock.session1ExamId, { mock, session: 1 });
		if (mock.session2ExamId) mockByExamId.set(mock.session2ExamId, { mock, session: 2 });
	}
	const activeAttempts = await tx.examAttempt.findMany({
		where: { userId, status: ATTEMPT_STATUS.IN_PROGRESS },
		include: { exam: { select: { timeLimitMinutes: true } } }
	}).catch(() => []);
	const effectivePolicy = policy || await mockPolicy(tx);

	for (const attempt of activeAttempts) {
		const context = mockByExamId.get(attempt.examId) || await findMockContextForExam(tx, attempt.examId, userId);
		const parentMock = context?.mock || null;
		if (parentMock && isTerminalMockStatus(parentMock.status)) {
			const terminalStatus = parentMock.status === MOCK_STATUS.CANCELLED
				? ATTEMPT_STATUS.CANCELLED
				: parentMock.status === MOCK_STATUS.TERMINATED
					? ATTEMPT_STATUS.TERMINATED
					: parentMock.status === MOCK_STATUS.FAILED
						? ATTEMPT_STATUS.FAILED
						: ATTEMPT_STATUS.CLOSED;
			const reason = parentMock.statusReason || (
				parentMock.status === MOCK_STATUS.CANCELLED ? SUBMISSION_REASON.MOCK_CANCELLED : SUBMISSION_REASON.ADMIN_CLOSED
			);
			await finalizeAttemptInTx(tx, attempt, {
				status: terminalStatus,
				reason,
				now,
				preserveScore: true
			});
			result.terminalAttempts += 1;
			continue;
		}
		const deadline = attemptDeadlineDate(attempt, parentMock);
		if (deadline && now.getTime() >= deadline.getTime()) {
			await finalizeAttemptInTx(tx, attempt, {
				status: ATTEMPT_STATUS.EXPIRED,
				reason: SUBMISSION_REASON.TIME_EXPIRED,
				now,
				submittedAt: deadline,
				preserveScore: true
			});
			result.expiredAttempts += 1;
		}
	}

	for (const mock of mocks) {
		const beforeStatus = mock.status;
		const updated = await reconcileMockStateInTx(tx, mock.id, { now, policy: effectivePolicy });
		if (updated && updated.status !== beforeStatus) {
			result.reconciledMocks += 1;
			if (updated.status === MOCK_STATUS.EXPIRED) result.expiredMocks += 1;
		}
	}
	// A break transition may itself have expired while the sweep was running.
	for (const mock of await tx.mockExam.findMany({ where: { userId, status: { in: [MOCK_STATUS.BREAK, MOCK_STATUS.SESSION1, MOCK_STATUS.SESSION2] } } }).catch(() => [])) {
		const updated = await reconcileMockStateInTx(tx, mock.id, { now, policy: effectivePolicy });
		if (updated?.status === MOCK_STATUS.COMPLETED) result.reconciledMocks += 1;
	}
	return result;
}

/**
 * Immediate exception-safe reconciliation for one student. Called by APIs before
 * reading/mutating lifecycle state and by the background worker for all users.
 */
export async function sweepUserExamLifecycle(prisma, userId, { now = new Date(), policy = null } = {}) {
	if (!userId) return { expiredAttempts: 0, terminalAttempts: 0, expiredMocks: 0, reconciledMocks: 0, failed: 0 };
	return withUserExamLock(prisma, userId, tx => sweepUserLifecycleInTx(tx, userId, { now, policy }));
}

export async function sweepExamLifecycle(prisma, { now = new Date(), userIds = null, limit = 250 } = {}) {
	const summary = { users: 0, expiredAttempts: 0, terminalAttempts: 0, expiredMocks: 0, reconciledMocks: 0, masterSchedulesClosed: 0 };
	let ids = Array.isArray(userIds) ? [...new Set(userIds.filter(Boolean))] : null;
	if (!ids) {
		const [attempts, mocks, masters] = await Promise.all([
			prisma.examAttempt.findMany({
				where: { status: ATTEMPT_STATUS.IN_PROGRESS },
				select: { userId: true },
				distinct: ['userId'],
				take: limit
			}).catch(() => []),
			prisma.mockExam.findMany({
				where: { status: { notIn: [...TERMINAL_MOCK_STATUSES] } },
				select: { userId: true },
				distinct: ['userId'],
				take: limit
			}).catch(() => []),
			prisma.mockExamSchedule.findMany({
				where: { status: { in: ['SCHEDULED', 'ACTIVE'] }, availableUntil: { lte: now } },
				include: { assignments: { select: { userId: true } } },
				take: limit
			}).catch(() => [])
		]);
		ids = [...new Set([
			...attempts.map(row => row.userId),
			...mocks.map(row => row.userId),
			...masters.flatMap(master => (master.assignments || []).map(a => a.userId))
		])];
	}
	for (const userId of ids) {
		const result = await sweepUserExamLifecycle(prisma, userId, { now });
		summary.users += 1;
		for (const key of ['expiredAttempts', 'terminalAttempts', 'expiredMocks', 'reconciledMocks']) {
			summary[key] += result[key] || 0;
		}
	}
	summary.masterSchedulesClosed += await closeExpiredMasterSchedules(prisma, { now });
	return summary;
}

async function closeExpiredMasterSchedules(prisma, { now = new Date() } = {}) {
	if (!prisma?.mockExamSchedule?.findMany) return 0;
	const due = await prisma.mockExamSchedule.findMany({
		where: { status: { in: ['SCHEDULED', 'ACTIVE'] }, availableUntil: { lte: now } },
		select: { id: true }
	}).catch(() => []);
	let closed = 0;
	for (const schedule of due) {
		const result = await closeOrCancelMasterSchedule(prisma, schedule.id, {
			action: 'EXPIRE',
			now,
			reason: SUBMISSION_REASON.AVAILABILITY_EXPIRED
		}).catch(() => null);
		if (result?.changed) closed += 1;
	}
	return closed;
}

function conflictMessage(conflict) {
	if (!conflict) return 'You already have an active examination.';
	if (conflict.type === 'break') return 'You are currently on a scheduled break for an active mock examination.';
	return `You already have an active examination (${statusLabel(conflict.status)}).`;
}

/**
 * Return a rich active-examination conflict for a student. Terminal, future,
 * unstarted published and expired assignments are deliberately ignored.
 */
export async function findActiveExamConflict(prisma, userId, {
	now = new Date(),
	excludeExamId = null,
	excludeMockId = null
} = {}) {
	if (!userId) return null;
	const attempts = await prisma.examAttempt.findMany({
		where: {
			userId,
			status: ATTEMPT_STATUS.IN_PROGRESS,
			OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }]
		},
		include: { exam: { select: { id: true, name: true, timeLimitMinutes: true, courseId: true } } },
		orderBy: { startedAt: 'desc' },
		take: 5
	}).catch(() => []);

	for (const attempt of attempts) {
		if (excludeExamId && attempt.examId === excludeExamId) continue;
		const context = await findMockContextForExam(prisma, attempt.examId, userId);
		const mock = context?.mock || null;
		if (mock && isTerminalMockStatus(mock.status)) continue;
		if (mock && excludeMockId && mock.id === excludeMockId) continue;
		const deadline = attemptDeadlineDate(attempt, mock);
		if (deadline && now.getTime() >= deadline.getTime()) continue;
		const remainingSec = deadline ? remainingSecondsUntil(deadline, now) : null;
		const displayStatus = mock?.status === MOCK_STATUS.SESSION1 || mock?.status === MOCK_STATUS.SESSION2
			? mock.status
			: ATTEMPT_STATUS.IN_PROGRESS;
		const courseName = mock?.course?.name || null;
		let title = mock?.title || null;
		if (!title && attempt.exam?.name) title = attempt.exam.name;
		if (!title && courseName) title = `${courseName} Mock Exam`;
		const conflict = {
			code: 'ACTIVE_EXAM_CONFLICT',
			type: 'attempt',
			status: displayStatus,
			statusLabel: statusLabel(displayStatus),
			remainingSec,
			attemptId: attempt.id,
			examId: attempt.examId,
			mockExamId: mock?.id || null,
			session: context?.session || null,
			title: title || 'Active examination',
			courseName,
			isScheduled: Boolean(mock?.isScheduled),
			canResume: true,
			canCancel: true,
			resumePath: mock
				? `/student/exam/${attempt.id}?mode=mock&mockExamId=${mock.id}&session=${context?.session || 1}`
				: `/student/exam/${attempt.id}`
		};
		return { ...conflict, error: conflictMessage(conflict) };
	}

	const breakMock = await prisma.mockExam.findFirst({
		where: {
			userId,
			status: MOCK_STATUS.BREAK,
			breakEndsAt: { gt: now },
			...(excludeMockId ? { id: { not: excludeMockId } } : {})
		},
		include: { course: { select: { id: true, name: true, level: true } } },
		orderBy: { breakEndsAt: 'desc' }
	}).catch(() => null);
	if (breakMock) {
		const conflict = {
			code: 'ACTIVE_EXAM_CONFLICT',
			type: 'break',
			status: MOCK_STATUS.BREAK,
			statusLabel: statusLabel(MOCK_STATUS.BREAK),
			remainingSec: remainingSecondsUntil(breakMock.breakEndsAt, now),
			attemptId: null,
			examId: breakMock.session2ExamId || null,
			mockExamId: breakMock.id,
			session: 2,
			title: breakMock.title || `${breakMock.course?.name || 'Mock'} Mock Exam`,
			courseName: breakMock.course?.name || null,
			isScheduled: Boolean(breakMock.isScheduled),
			canResume: true,
			canCancel: true,
			resumePath: breakMock.isScheduled ? '/student/milven-mocks' : '/student/mock-exams'
		};
		return { ...conflict, error: conflictMessage(conflict) };
	}
	return null;
}

export function activeConflictResponse(conflict) {
	return {
		error: conflict?.error || 'You already have an active examination.',
		code: 'ACTIVE_EXAM_CONFLICT',
		conflict
	};
}

export async function cancelMockAssignmentInTx(tx, mockId, {
	action = 'CANCEL',
	actorId = null,
	reason = null,
	now = new Date()
} = {}) {
	const mock = await tx.mockExam.findUnique({ where: { id: mockId } });
	if (!mock) return { notFound: true };
	if (isTerminalMockStatus(mock.status)) return { mock, changed: false, affectedAttempts: 0 };
	const normalizedAction = String(action || 'CANCEL').toUpperCase();
	const mapping = {
		CANCEL: {
			mockStatus: MOCK_STATUS.CANCELLED,
			attemptStatus: ATTEMPT_STATUS.CANCELLED,
			reason: reason || SUBMISSION_REASON.ADMIN_CANCELLED,
			timeField: 'cancelledAt'
		},
		CLOSE: {
			mockStatus: MOCK_STATUS.CLOSED,
			attemptStatus: ATTEMPT_STATUS.CLOSED,
			reason: reason || SUBMISSION_REASON.ADMIN_CLOSED,
			timeField: 'closedAt'
		},
		EXPIRE: {
			mockStatus: MOCK_STATUS.EXPIRED,
			attemptStatus: ATTEMPT_STATUS.CLOSED,
			reason: reason || SUBMISSION_REASON.AVAILABILITY_EXPIRED,
			timeField: 'expiredAt'
		},
		TERMINATE: {
			mockStatus: MOCK_STATUS.TERMINATED,
			attemptStatus: ATTEMPT_STATUS.TERMINATED,
			reason: reason || SUBMISSION_REASON.TERMINATED,
			timeField: 'terminatedAt'
		},
		FAIL: {
			mockStatus: MOCK_STATUS.FAILED,
			attemptStatus: ATTEMPT_STATUS.FAILED,
			reason: reason || SUBMISSION_REASON.FAILED,
			timeField: 'failedAt'
		}
	};
	const target = mapping[normalizedAction] || mapping.CANCEL;
	const examIds = [mock.session1ExamId, mock.session2ExamId].filter(Boolean);
	const activeAttempts = examIds.length
		? await tx.examAttempt.findMany({
			where: { userId: mock.userId, examId: { in: examIds }, status: ATTEMPT_STATUS.IN_PROGRESS }
		}).catch(() => [])
		: [];
	for (const attempt of activeAttempts) {
		await finalizeAttemptInTx(tx, attempt, {
			status: target.attemptStatus,
			reason: target.reason,
			now,
			preserveScore: true
		});
	}
	const updated = await tx.mockExam.update({
		where: { id: mock.id },
		data: {
			status: target.mockStatus,
			statusReason: target.reason,
			completedAt: mock.completedAt || now,
			[target.timeField]: now,
			...(actorId ? { closedById: actorId } : {})
		}
	});
	return { mock: updated, changed: true, affectedAttempts: activeAttempts.length };
}

export async function cancelMockAssignment(prisma, mockId, options = {}) {
	const mock = await prisma.mockExam.findUnique({ where: { id: mockId } });
	if (!mock) return { notFound: true };
	return withUserExamLock(prisma, mock.userId, tx => cancelMockAssignmentInTx(tx, mockId, options));
}

export async function forceSubmitMockAssignmentInTx(tx, mockId, {
	actorId = null,
	now = new Date()
} = {}) {
	const mock = await tx.mockExam.findUnique({ where: { id: mockId } });
	if (!mock) return { notFound: true };
	const examIds = [mock.session1ExamId, mock.session2ExamId].filter(Boolean);
	const activeAttempts = examIds.length
		? await tx.examAttempt.findMany({
			where: { userId: mock.userId, examId: { in: examIds }, status: ATTEMPT_STATUS.IN_PROGRESS }
		}).catch(() => [])
		: [];
	for (const attempt of activeAttempts) {
		await finalizeAttemptInTx(tx, attempt, {
			status: ATTEMPT_STATUS.SUBMITTED,
			reason: SUBMISSION_REASON.ADMIN_FORCE_SUBMIT,
			now,
			preserveScore: false
		});
	}
	const latest1 = await latestAttemptForExam(tx, mock.session1ExamId, mock.userId);
	const latest2 = await latestAttemptForExam(tx, mock.session2ExamId, mock.userId);
	const s1 = mock.session1Score ?? latest1?.scorePercent ?? null;
	const s2 = mock.session2Score ?? latest2?.scorePercent ?? null;
	const total = mock.session2ExamId
		? Math.round((((s1 ?? 0) + (s2 ?? 0)) / 2) * 10) / 10
		: (s1 ?? 0);
	const updated = await tx.mockExam.update({
		where: { id: mock.id },
		data: {
			status: MOCK_STATUS.COMPLETED,
			statusReason: SUBMISSION_REASON.ADMIN_FORCE_SUBMIT,
			session1Score: s1 ?? mock.session1Score,
			session2Score: s2 ?? mock.session2Score,
			totalScore: total,
			completedAt: mock.completedAt || now,
			...(actorId ? { closedById: actorId } : {})
		}
	});
	return { mock: updated, changed: !isTerminalMockStatus(mock.status), forcedAttempts: activeAttempts.length };
}

export async function forceSubmitMockAssignment(prisma, mockId, options = {}) {
	const mock = await prisma.mockExam.findUnique({ where: { id: mockId } });
	if (!mock) return { notFound: true };
	return withUserExamLock(prisma, mock.userId, tx => forceSubmitMockAssignmentInTx(tx, mockId, options));
}

export async function completeMockSessionInTx(tx, mockId, userId, session, {
	score = null,
	now = new Date()
} = {}) {
	const mock = await tx.mockExam.findUnique({ where: { id: mockId } });
	if (!mock || mock.userId !== userId) return { notFound: true };
	if (isTerminalMockStatus(mock.status)) {
		// Retried session completion after an already-finalised mock is idempotent
		// and must not create a second result or overwrite stored scores.
		if (mock.status === MOCK_STATUS.COMPLETED) return { mock, alreadyCompleted: true };
		return { error: 'This mock examination is already finished.', code: 'MOCK_TERMINAL', mock };
	}
	if (session === 1 && [MOCK_STATUS.BREAK, MOCK_STATUS.SESSION2].includes(mock.status)) {
		return { mock, alreadyAdvanced: true };
	}
	const examId = session === 1 ? mock.session1ExamId : mock.session2ExamId;
	if (!examId) return { error: `Session ${session} not available`, code: 'SESSION_UNAVAILABLE' };
	const latest = await latestAttemptForExam(tx, examId, userId);
	if (latest?.status === ATTEMPT_STATUS.IN_PROGRESS) {
		await finalizeAttemptInTx(tx, latest, {
			status: ATTEMPT_STATUS.SUBMITTED,
			reason: SUBMISSION_REASON.STUDENT_SUBMITTED,
			now
		});
	}
	const refreshedAttempt = await latestAttemptForExam(tx, examId, userId);
	const sessionScore = Number.isFinite(Number(score))
		? Number(score)
		: (refreshedAttempt?.scorePercent ?? null);
	let updateData = {};
	if (session === 1) {
		if (mock.session2ExamId) {
			const breakStartedAt = now;
			const breakMinutes = Number.isFinite(Number(mock.breakMinutes)) ? Number(mock.breakMinutes) : 30;
			updateData = {
				status: MOCK_STATUS.BREAK,
				statusReason: null,
				session1Score: mock.session1Score ?? sessionScore,
				breakStartedAt,
				breakEndsAt: new Date(breakStartedAt.getTime() + breakMinutes * 60 * 1000)
			};
		} else {
			const s1 = mock.session1Score ?? sessionScore;
			updateData = {
				status: MOCK_STATUS.COMPLETED,
				session1Score: s1,
				totalScore: s1,
				completedAt: now
			};
		}
	} else {
		const s1 = mock.session1Score ?? 0;
		const s2 = mock.session2Score ?? sessionScore ?? 0;
		updateData = {
			status: MOCK_STATUS.COMPLETED,
			session2Score: s2,
			totalScore: Math.round(((s1 + s2) / 2) * 10) / 10,
			completedAt: now
		};
	}
	const updated = await tx.mockExam.update({ where: { id: mock.id }, data: updateData });
	return { mock: updated };
}

export async function completeMockSession(prisma, mockId, userId, session, options = {}) {
	return withUserExamLock(prisma, userId, tx => completeMockSessionInTx(tx, mockId, userId, session, options));
}

/**
 * Transactionally start or resume a mock session. A PostgreSQL row lock on the
 * student serialises simultaneous tab requests before checking conflicts or
 * creating an attempt.
 */
export async function startMockSession(prisma, {
	mockId,
	userId,
	session,
	now = new Date()
} = {}) {
	return withUserExamLock(prisma, userId, async tx => {
		await sweepUserLifecycleInTx(tx, userId, { now });
		let mock = await tx.mockExam.findUnique({ where: { id: mockId } });
		if (!mock || mock.userId !== userId) return { notFound: true };
		mock = await reconcileMockStateInTx(tx, mock.id, { now }) || mock;

		if (mock.isScheduled) {
			if (mock.availableFrom && now.getTime() < new Date(mock.availableFrom).getTime()) {
				return { error: 'This mock exam is not available yet.', code: 'MOCK_NOT_AVAILABLE_YET', status: 403, availableFrom: mock.availableFrom };
			}
			if (mock.availableUntil && now.getTime() >= new Date(mock.availableUntil).getTime()) {
				mock = await reconcileMockStateInTx(tx, mock.id, { now }) || mock;
				return { error: 'This mock exam has expired.', code: 'MOCK_EXPIRED', status: 403, availableUntil: mock.availableUntil, mock };
			}
		}
		if (isTerminalMockStatus(mock.status)) {
			return { error: 'This mock examination is no longer active.', code: 'MOCK_TERMINAL', status: 409, mock, statusLabel: statusLabel(mock.status) };
		}
		if (mock.status === MOCK_STATUS.SCHEDULED) {
			mock = await reconcileMockStateInTx(tx, mock.id, { now }) || mock;
		}
		if (session === 1 && ![MOCK_STATUS.PENDING, MOCK_STATUS.SESSION1].includes(mock.status)) {
			return { error: mock.status === MOCK_STATUS.COMPLETED ? 'Session 1 already completed' : 'Session 1 is not available', code: 'INVALID_SESSION_STATE', status: 400, mock };
		}
		if (session === 2 && ![MOCK_STATUS.BREAK, MOCK_STATUS.SESSION2].includes(mock.status)) {
			return { error: 'Complete Session 1 and break first', code: 'INVALID_SESSION_STATE', status: 400, mock };
		}
		const examId = session === 1 ? mock.session1ExamId : mock.session2ExamId;
		if (!examId) return { error: `Session ${session} not available`, code: 'SESSION_UNAVAILABLE', status: 400, mock };

		const { policy } = await getExamPolicyByCategory(tx, 'mock');
		const existingActive = await tx.examAttempt.findFirst({
			where: { examId, userId, status: ATTEMPT_STATUS.IN_PROGRESS },
			orderBy: { startedAt: 'desc' },
			include: { exam: { select: { timeLimitMinutes: true } } }
		}).catch(() => null);
		if (existingActive) {
			const deadline = attemptDeadlineDate(existingActive, mock);
			if (!deadline || now.getTime() < deadline.getTime()) {
				return { attempt: existingActive, examId, resumed: true, policy, mock };
			}
			await finalizeAttemptInTx(tx, existingActive, {
				status: ATTEMPT_STATUS.EXPIRED,
				reason: SUBMISSION_REASON.TIME_EXPIRED,
				now,
				submittedAt: deadline,
				preserveScore: true
			});
			mock = await reconcileMockStateInTx(tx, mock.id, { now }) || mock;
			if (isTerminalMockStatus(mock.status)) {
				return { error: 'This mock examination has expired.', code: 'MOCK_EXPIRED', status: 409, mock };
			}
			if (session === 1 && ![MOCK_STATUS.PENDING, MOCK_STATUS.SESSION1].includes(mock.status)) {
				return { error: 'Session 1 is no longer available.', code: 'INVALID_SESSION_STATE', status: 400, mock };
			}
			if (session === 2 && ![MOCK_STATUS.BREAK, MOCK_STATUS.SESSION2].includes(mock.status)) {
				return { error: 'Complete Session 1 and break first', code: 'INVALID_SESSION_STATE', status: 400, mock };
			}
		}

		const conflict = await findActiveExamConflict(tx, userId, {
			now,
			excludeExamId: examId,
			excludeMockId: mock.id
		});
		if (conflict) return { conflict, status: 409 };

		const sessionMinutes = Number(session === 1 ? mock.session1Minutes : mock.session2Minutes) || 0;
		let deadline = new Date(now.getTime() + sessionMinutes * 60 * 1000);
		if (mock.isScheduled && mock.availableUntil) {
			const availableEnd = new Date(mock.availableUntil);
			if (availableEnd.getTime() < deadline.getTime()) deadline = availableEnd;
		}
		const attempt = await tx.examAttempt.create({
			data: {
				examId,
				userId,
				status: ATTEMPT_STATUS.IN_PROGRESS,
				startedAt: now,
				deadlineAt: deadline,
				secureMode: Boolean(policy?.secureExamMode),
				timeRemainingSec: Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000))
			}
		});
		const links = await tx.examQuestion.findMany({
			where: { examId },
			orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
			select: { questionId: true }
		});
		if (links.length) {
			await tx.examAnswer.createMany({
				data: links.map(link => ({
					attemptId: attempt.id,
					questionId: link.questionId,
					flagged: false,
					timeSpentSec: 0
				}))
			});
		}
		mock = await tx.mockExam.update({
			where: { id: mock.id },
			data: {
				status: session === 1 ? MOCK_STATUS.SESSION1 : MOCK_STATUS.SESSION2,
				statusReason: null,
				...(session === 1 && !mock.startedAt ? { startedAt: now } : {})
			}
		});
		return { attempt, examId, policy, mock };
	});
}

/**
 * Generic exam attempt start/resume for practice, quiz and course exams.
 * Applies the same row lock, expiry reconciliation and active-conflict rules.
 */
export async function startExamAttempt(prisma, {
	examId,
	userId,
	now = new Date(),
	allowStudentReschedule = false
} = {}) {
	return withUserExamLock(prisma, userId, async tx => {
		await sweepUserLifecycleInTx(tx, userId, { now });
		const exam = await tx.exam.findUnique({
			where: { id: examId },
			select: {
				id: true, active: true, timeLimitMinutes: true, startAt: true, endAt: true,
				type: true, courseId: true, createdById: true
			}
		});
		if (!exam) return { notFound: true };
		if (!exam.active) return { error: 'Exam is not active', code: 'EXAM_INACTIVE', status: 403 };
		if (allowStudentReschedule && exam.startAt && now.getTime() < new Date(exam.startAt).getTime() && exam.createdById === userId) {
			const newEndAt = new Date(now.getTime() + (exam.timeLimitMinutes || 60) * 60 * 1000);
			await tx.exam.update({ where: { id: examId }, data: { startAt: now, endAt: newEndAt } });
			exam.startAt = now;
			exam.endAt = newEndAt;
		}
		if (exam.startAt && now.getTime() < new Date(exam.startAt).getTime()) {
			return { error: 'Exam has not started yet', code: 'EXAM_NOT_STARTED', status: 403, startAt: exam.startAt };
		}
		if (exam.endAt && now.getTime() > new Date(exam.endAt).getTime()) {
			return { error: 'Exam has ended', code: 'EXAM_ENDED', status: 403, endAt: exam.endAt };
		}
		const existingActive = await tx.examAttempt.findFirst({
			where: { examId, userId, status: ATTEMPT_STATUS.IN_PROGRESS },
			orderBy: { startedAt: 'desc' },
			include: { exam: { select: { timeLimitMinutes: true } } }
		}).catch(() => null);
		if (existingActive) {
			const deadline = attemptDeadlineDate(existingActive);
			if (!deadline || now.getTime() < deadline.getTime()) return { attempt: existingActive, resumed: true };
			await finalizeAttemptInTx(tx, existingActive, {
				status: ATTEMPT_STATUS.EXPIRED,
				reason: SUBMISSION_REASON.TIME_EXPIRED,
				now,
				submittedAt: deadline,
				preserveScore: true
			});
		}
		const conflict = await findActiveExamConflict(tx, userId, { now, excludeExamId: exam.id });
		if (conflict) return { conflict, status: 409 };
		const deadline = new Date(now.getTime() + Number(exam.timeLimitMinutes || 0) * 60 * 1000);
		const attempt = await tx.examAttempt.create({
			data: {
				examId: exam.id,
				userId,
				status: ATTEMPT_STATUS.IN_PROGRESS,
				startedAt: now,
				deadlineAt: deadline,
				timeRemainingSec: Math.max(0, Number(exam.timeLimitMinutes || 0) * 60)
			}
		});
		const links = await tx.examQuestion.findMany({
			where: { examId: exam.id },
			orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
			select: { questionId: true }
		});
		if (links.length) {
			await tx.examAnswer.createMany({
				data: links.map(link => ({
					attemptId: attempt.id,
					questionId: link.questionId,
					flagged: false,
					timeSpentSec: 0
				}))
			});
		}
		return { attempt };
	});
}

export async function finalizeExpiredAttempt(prisma, attemptOrId, { now = new Date() } = {}) {
	const id = typeof attemptOrId === 'string' ? attemptOrId : attemptOrId?.id;
	if (!id) return attemptOrId;
	const initial = typeof attemptOrId === 'string'
		? await prisma.examAttempt.findUnique({ where: { id }, select: { userId: true } }).catch(() => null)
		: { userId: attemptOrId.userId };
	if (!initial?.userId) return typeof attemptOrId === 'string' ? null : attemptOrId;
	return withUserExamLock(prisma, initial.userId, async tx => {
		const attempt = await tx.examAttempt.findUnique({
			where: { id },
			include: { exam: { select: { timeLimitMinutes: true } } }
		});
		if (!attempt || attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) return attempt;
		const parentMock = await findMockForExam(tx, attempt.examId, attempt.userId);
		const deadline = attemptDeadlineDate(attempt, parentMock);
		if (!deadline || now.getTime() < deadline.getTime()) return attempt;
		const updated = await finalizeAttemptInTx(tx, attempt, {
			status: ATTEMPT_STATUS.EXPIRED,
			reason: SUBMISSION_REASON.TIME_EXPIRED,
			now,
			submittedAt: deadline,
			preserveScore: true
		});
		if (parentMock) await reconcileMockStateInTx(tx, parentMock.id, { now });
		return updated;
	});
}

export async function submitAttempt(prisma, attemptId, userId, { now = new Date(), reason = SUBMISSION_REASON.STUDENT_SUBMITTED } = {}) {
	return withUserExamLock(prisma, userId, async tx => {
		const attempt = await tx.examAttempt.findUnique({
			where: { id: attemptId },
			include: { exam: { select: { timeLimitMinutes: true } } }
		});
		if (!attempt || attempt.userId !== userId) return { notFound: true };
		const parentMock = await findMockForExam(tx, attempt.examId, userId);
		if (attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) {
			if (parentMock) await reconcileMockStateInTx(tx, parentMock.id, { now });
			return { attempt };
		}
		const deadline = attemptDeadlineDate(attempt, parentMock);
		if (deadline && now.getTime() >= deadline.getTime()) {
			const expired = await finalizeAttemptInTx(tx, attempt, {
				status: ATTEMPT_STATUS.EXPIRED,
				reason: SUBMISSION_REASON.TIME_EXPIRED,
				now,
				submittedAt: deadline,
				preserveScore: true
			});
			if (parentMock) await reconcileMockStateInTx(tx, parentMock.id, { now });
			return { attempt: expired, expired: true };
		}
		const updated = await finalizeAttemptInTx(tx, attempt, {
			status: ATTEMPT_STATUS.SUBMITTED,
			reason,
			now
		});
		if (parentMock) await reconcileMockStateInTx(tx, parentMock.id, { now });
		return { attempt: updated };
	});
}

export async function terminateAttempt(prisma, attemptId, { reason = SUBMISSION_REASON.TERMINATED } = {}) {
	const attempt = await prisma.examAttempt.findUnique({ where: { id: attemptId }, select: { userId: true } });
	if (!attempt) return null;
	return withUserExamLock(prisma, attempt.userId, tx => finalizeAttemptInTx(tx, attemptId, {
		status: ATTEMPT_STATUS.TERMINATED,
		reason,
		now: new Date(),
		preserveScore: true
	}));
}

export async function closeOrCancelMasterSchedule(prisma, scheduleId, {
	action = 'CLOSE',
	actorId = null,
	now = new Date(),
	reason = null
} = {}) {
	return runInTransaction(prisma, async tx => {
		if (!tx?.mockExamSchedule?.findUnique) return { notFound: true };
		const schedule = await tx.mockExamSchedule.findUnique({
			where: { id: scheduleId },
			include: { assignments: true }
		});
		if (!schedule) return { notFound: true };
		const terminalMasterStatuses = new Set(['CLOSED', 'CANCELLED', 'EXPIRED']);
		if (terminalMasterStatuses.has(schedule.status)) {
			return { schedule, changed: false, affectedAssignments: 0, affectedAttempts: 0 };
		}
		const userIds = [...new Set((schedule.assignments || []).map(a => a.userId))];
		await lockUsersInTx(tx, userIds);
		const normalizedAction = String(action || 'CLOSE').toUpperCase();
		const isCancel = normalizedAction === 'CANCEL';
		const isExpire = normalizedAction === 'EXPIRE';
		const masterStatus = isCancel ? 'CANCELLED' : (isExpire ? 'EXPIRED' : 'CLOSED');
		const assignmentAction = isCancel ? 'CANCEL' : (isExpire ? 'EXPIRE' : 'CLOSE');
		const assignmentReason = reason || (isCancel
			? SUBMISSION_REASON.MASTER_CANCELLED
			: (isExpire ? SUBMISSION_REASON.AVAILABILITY_EXPIRED : SUBMISSION_REASON.MASTER_CLOSED));
		let affectedAssignments = 0;
		let affectedAttempts = 0;
		for (const assignment of schedule.assignments || []) {
			if (isTerminalMockStatus(assignment.status)) continue;
			const result = await cancelMockAssignmentInTx(tx, assignment.id, {
				action: assignmentAction,
				actorId,
				reason: assignmentReason,
				now
			});
			if (result?.changed) {
				affectedAssignments += 1;
				affectedAttempts += result.affectedAttempts || 0;
			}
		}
		const updated = await tx.mockExamSchedule.update({
			where: { id: schedule.id },
			data: {
				status: masterStatus,
				statusReason: assignmentReason,
				...(isCancel ? { cancelledAt: now } : { closedAt: now }),
				...(actorId ? { closedById: actorId } : {})
			}
		});
		return { schedule: updated, changed: true, affectedAssignments, affectedAttempts };
	});
}

/**
 * Provide authoritative status/lifecycle metadata for API responses without
 * changing the legacy fields the frontend already consumes.
 */
export function serializeMockLifecycle(mock, { now = new Date(), activeAttempt = null } = {}) {
	if (!mock) return mock;
	const status = String(mock.status || MOCK_STATUS.PENDING).toUpperCase();
	const terminal = isTerminalMockStatus(status);
	let remainingSec = null;
	if (status === MOCK_STATUS.BREAK && mock.breakEndsAt) {
		remainingSec = remainingSecondsUntil(mock.breakEndsAt, now);
	} else if ([MOCK_STATUS.SESSION1, MOCK_STATUS.SESSION2].includes(status) && activeAttempt) {
		remainingSec = remainingSecondsUntil(attemptDeadlineDate(activeAttempt, mock), now);
	} else if (status === MOCK_STATUS.PENDING && mock.isScheduled && mock.availableFrom && now < new Date(mock.availableFrom)) {
		remainingSec = remainingSecondsUntil(mock.availableFrom, now);
	}
	const canStart = status === MOCK_STATUS.PENDING
		&& (!mock.availableFrom || now >= new Date(mock.availableFrom))
		&& (!mock.availableUntil || now < new Date(mock.availableUntil));
	const canResume = Boolean(
		(activeAttempt && activeAttempt.status === ATTEMPT_STATUS.IN_PROGRESS)
		|| status === MOCK_STATUS.BREAK
	);
	return {
		...mock,
		status,
		statusLabel: statusLabel(status),
		lifecycleStatus: status,
		isTerminal: terminal,
		remainingSec,
		canStart,
		canResume,
		canCancel: !terminal && status !== MOCK_STATUS.COMPLETED
	};
}

export function masterLifecycleStatus(schedule, assignments = [], now = new Date()) {
	const status = String(schedule?.status || 'ACTIVE').toUpperCase();
	if (['CLOSED', 'CANCELLED', 'EXPIRED'].includes(status)) return status;
	if (schedule?.availableUntil && now >= new Date(schedule.availableUntil)) return 'CLOSED';
	if (schedule?.availableFrom && now < new Date(schedule.availableFrom)) return 'SCHEDULED';
	const activeStatuses = new Set([MOCK_STATUS.SESSION1, MOCK_STATUS.BREAK, MOCK_STATUS.SESSION2]);
	if (assignments.some(a => activeStatuses.has(a.status))) return 'IN_PROGRESS';
	if (assignments.length > 0 && assignments.every(a => a.status === MOCK_STATUS.COMPLETED)) return 'COMPLETED';
	if (assignments.length > 0 && assignments.every(a => isTerminalMockStatus(a.status))) return 'CLOSED';
	if (assignments.some(a => a.status === MOCK_STATUS.SCHEDULED)) return 'SCHEDULED';
	return 'PENDING';
}

export function masterStatusLabel(status) {
	return {
		SCHEDULED: 'Scheduled',
		PENDING: 'Pending',
		IN_PROGRESS: 'In Progress',
		COMPLETED: 'Completed',
		CLOSED: 'Closed',
		CANCELLED: 'Cancelled',
		EXPIRED: 'Expired'
	}[String(status || '').toUpperCase()] || status;
}
