import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { examsRouter } from '../src/routes/exams.js';
import {
	ATTEMPT_STATUS,
	MOCK_STATUS,
	SUBMISSION_REASON,
	activeConflictResponse,
	cancelMockAssignment,
	closeOrCancelMasterSchedule,
	completeMockSession,
	findActiveExamConflict,
	findMockContextForExam,
	forceSubmitMockAssignment,
	isTerminalAttemptStatus,
	isTerminalMockStatus,
	serializeMockLifecycle,
	startExamAttempt,
	startMockSession,
	submitAttempt,
	sweepUserExamLifecycle
} from '../src/lib/examLifecycle.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const enabled = Boolean(process.env.DATABASE_URL);

async function createFixture(prisma, tag) {
	const stamp = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const course = await prisma.course.create({
		data: { name: `Lifecycle Test Course ${stamp}`, level: 'LEVEL1' }
	});
	const users = [];
	for (const suffix of ['a', 'b', 'c']) {
		users.push(await prisma.user.create({
			data: {
				email: `lifecycle-${suffix}-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: 'STUDENT',
				level: 'LEVEL1'
			}
		}));
	}
	const exams = [];
	for (const suffix of ['master-s1', 'master-s2']) {
		exams.push(await prisma.exam.create({
			data: {
				name: `Lifecycle ${suffix} ${stamp}`,
				level: 'LEVEL1',
				timeLimitMinutes: 60,
				type: 'MOCK',
				active: true,
				createdById: users[0].id
			}
		}));
	}
	return {
		createdAt: new Date(),
		course,
		users,
		exams,
		cleanup: async () => {
			const userIds = users.map(u => u.id);
			await prisma.examAttempt.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {});
			await prisma.mockExam.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { courseId: course.id }] } }).catch(() => {});
			await prisma.mockExamSchedule.deleteMany({ where: { courseId: course.id } }).catch(() => {});
			await prisma.examQuestion.deleteMany({ where: { examId: { in: exams.map(e => e.id) } } }).catch(() => {});
			await prisma.exam.deleteMany({ where: { createdById: { in: userIds } } }).catch(() => {});
			await prisma.exam.deleteMany({ where: { id: { in: exams.map(e => e.id) } } }).catch(() => {});
			await prisma.course.deleteMany({ where: { id: course.id } }).catch(() => {});
			await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {});
		}
	};
}

async function createAssignment(prisma, fixture, {
	user = fixture.users[0],
	status = MOCK_STATUS.PENDING,
	isScheduled = false,
	availableFrom = null,
	availableUntil = null,
	title = 'Lifecycle Mock',
	createMaster = false
} = {}) {
	const exam1 = await prisma.exam.create({
		data: {
			name: `${title} S1 ${Math.random().toString(36).slice(2, 7)}`,
			level: 'LEVEL1',
			timeLimitMinutes: 60,
			type: 'MOCK',
			active: true,
			createdById: user.id
		}
	});
	fixture.exams.push(exam1);
	const exam2 = await prisma.exam.create({
		data: {
			name: `${title} S2 ${Math.random().toString(36).slice(2, 7)}`,
			level: 'LEVEL1',
			timeLimitMinutes: 60,
			type: 'MOCK',
			active: true,
			createdById: user.id
		}
	});
	fixture.exams.push(exam2);
	let schedule = null;
	if (createMaster) {
		schedule = await prisma.mockExamSchedule.create({
			data: {
				title,
				courseId: fixture.course.id,
				scheduledById: fixture.users[2].id,
				session1ExamId: exam1.id,
				session2ExamId: exam2.id,
				availableFrom,
				availableUntil,
				status: availableFrom && availableFrom > new Date() ? 'SCHEDULED' : 'ACTIVE'
			}
		});
	}
	const mock = await prisma.mockExam.create({
		data: {
			userId: user.id,
			courseId: fixture.course.id,
			session1ExamId: exam1.id,
			session2ExamId: exam2.id,
			title,
			isScheduled,
			scheduledById: isScheduled ? fixture.users[2].id : null,
			scheduledExamId: schedule?.id || null,
			status,
			availableFrom,
			availableUntil,
			breakMinutes: 30,
			session1Minutes: 60,
			session2Minutes: 60
		}
	});
	return { mock, exam1, exam2, schedule };
}

test('lifecycle status helpers expose canonical statuses and released terminal states', () => {
	for (const status of ['COMPLETED', 'CANCELLED', 'EXPIRED', 'CLOSED', 'TERMINATED', 'FAILED']) {
		assert.equal(isTerminalMockStatus(status), true, status);
	}
	for (const status of ['SCHEDULED', 'PENDING', 'SESSION1', 'BREAK', 'SESSION2']) {
		assert.equal(isTerminalMockStatus(status), false, status);
	}
	for (const status of ['SUBMITTED', 'EXPIRED', 'CLOSED', 'TERMINATED', 'CANCELLED', 'FAILED']) {
		assert.equal(isTerminalAttemptStatus(status), true, status);
	}
	assert.equal(isTerminalAttemptStatus('IN_PROGRESS'), false);
	const now = new Date('2026-12-24T10:00:00Z');
	const future = serializeMockLifecycle({
		id: 'm1', status: 'SCHEDULED', availableFrom: new Date('2026-12-25T10:00:00Z'), availableUntil: null
	}, { now });
	assert.equal(future.canStart, false);
	assert.equal(future.isTerminal, false);
	const terminal = serializeMockLifecycle({ id: 'm2', status: 'CANCELLED' }, { now });
	assert.equal(terminal.canStart, false);
	assert.equal(terminal.canCancel, false);
	assert.equal(terminal.isTerminal, true);
	const pending = serializeMockLifecycle({ id: 'm3', status: 'PENDING' }, { now });
	assert.equal(pending.canStart, true);
	assert.equal(pending.canCancel, true);
	// Future/pending/unstarted mocks do not create active conflicts.
	const conflictResponse = activeConflictResponse({
		error: 'Active', code: 'ACTIVE_EXAM_CONFLICT', status: 'SESSION1', remainingSec: 60, canCancel: true
	});
	assert.equal(conflictResponse.code, 'ACTIVE_EXAM_CONFLICT');
	assert.equal(conflictResponse.conflict.canCancel, true);
});

test('lifecycle architecture, worker, admin routes and reconciliation are present', () => {
	const schema = read('../prisma/schema.prisma');
	const migration = read('../prisma/migrations/20261224_exam_lifecycle/migration.sql');
	const exams = read('../src/routes/exams.js');
	const index = read('../src/index.js');
	const worker = read('../src/lib/examLifecycleWorker.js');
	const reconciliation = read('../src/lib/examReconciliation.js');
	const script = read('../src/scripts/reconcileExamLifecycle.js');
	for (const token of [
		'model MockExamSchedule',
		'scheduledExamId',
		'submissionReason',
		'statusReason',
		'closedAt',
		'cancelledAt',
		'expiredAt',
		'terminatedAt',
		'failedAt'
	]) {
		assert.ok(schema.includes(token), `schema includes ${token}`);
	}
	for (const token of [
		'CREATE TABLE IF NOT EXISTS "MockExamSchedule"',
		'ADD COLUMN IF NOT EXISTS "submissionReason"',
		'ADD COLUMN IF NOT EXISTS "scheduledExamId"',
		'DROP TYPE IF EXISTS "AttemptStatus"'
	]) {
		assert.ok(migration.includes(token), `migration includes ${token}`);
	}
	assert.match(index, /initExamLifecycleWorker\(prisma\)/);
	assert.match(worker, /setInterval\(/);
	assert.match(worker, /runExamLifecycleSweep/);
	assert.match(exams, /router\.get\('\/mock\/scheduled\/exams'/);
	assert.match(exams, /router\.get\('\/mock\/scheduled\/exams\/:scheduleId'/);
	assert.match(exams, /router\.post\('\/mock\/scheduled\/exams\/:scheduleId\/close'/);
	assert.match(exams, /router\.post\('\/mock\/scheduled\/exams\/:scheduleId\/cancel'/);
	assert.match(exams, /router\.post\('\/mock\/scheduled\/assignments\/:id\/close'/);
	assert.match(exams, /router\.post\('\/mock\/scheduled\/assignments\/:id\/cancel'/);
	assert.match(exams, /router\.post\('\/mock\/scheduled\/assignments\/:id\/force-submit'/);
	assert.match(exams, /mockExamSchedule\.create/);
	assert.match(exams, /status: initialStatus/);
	assert.match(reconciliation, /scanExamLifecycleReconciliation/);
	assert.match(reconciliation, /applyExamLifecycleReconciliation/);
	assert.match(reconciliation, /preserveExistingScore/);
	assert.doesNotMatch(reconciliation, /\.delete(Many)?\(/);
	assert.match(script, /--apply/);
	assert.match(script, /--no-backup/);
	assert.match(script, /mode: 'dry-run'/);
	assert.match(script, /pg_dump/);
});

test('automatic server-side expiry finalizes attempts, preserves scores, releases locks and expires unstarted assignments', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	let fixture;
	try {
		fixture = await createFixture(prisma, 'expiry');
		const now = new Date();
		const startedAt = new Date(now.getTime() - 20 * 60 * 1000);
		const deadlineAt = new Date(now.getTime() - 1 * 60 * 1000);

		const unstarted = await createAssignment(prisma, fixture, {
			user: fixture.users[0],
			status: MOCK_STATUS.PENDING,
			isScheduled: true,
			availableUntil: new Date(now.getTime() - 60 * 1000)
		});
		const activeFixture = await createAssignment(prisma, fixture, {
			user: fixture.users[1],
			status: MOCK_STATUS.SESSION1
		});
		const attempt = await prisma.examAttempt.create({
			data: {
				examId: activeFixture.exam1.id,
				userId: fixture.users[1].id,
				status: ATTEMPT_STATUS.IN_PROGRESS,
				startedAt,
				deadlineAt,
				secureMode: true,
				activeSessionId: 'tab-session-1',
				activeSessionSeenAt: now,
				scorePercent: 77,
				timeRemainingSec: 120
			}
		});

		const sweepA = await sweepUserExamLifecycle(prisma, fixture.users[0].id, { now });
		assert.ok(sweepA.expiredMocks >= 1);
		const expiredMock = await prisma.mockExam.findUnique({ where: { id: unstarted.mock.id } });
		assert.equal(expiredMock.status, MOCK_STATUS.EXPIRED);
		assert.equal(expiredMock.statusReason, SUBMISSION_REASON.AVAILABILITY_EXPIRED);

		const sweepB = await sweepUserExamLifecycle(prisma, fixture.users[1].id, { now });
		assert.ok(sweepB.expiredAttempts >= 1);
		const expiredAttempt = await prisma.examAttempt.findUnique({ where: { id: attempt.id } });
		assert.equal(expiredAttempt.status, ATTEMPT_STATUS.EXPIRED);
		assert.equal(expiredAttempt.submissionReason, SUBMISSION_REASON.TIME_EXPIRED);
		assert.equal(expiredAttempt.scorePercent, 77, 'existing score must not be overwritten');
		assert.equal(expiredAttempt.secureMode, false);
		assert.equal(expiredAttempt.activeSessionId, null);
		const breakMock = await prisma.mockExam.findUnique({ where: { id: activeFixture.mock.id } });
		assert.equal(breakMock.status, MOCK_STATUS.BREAK);
		assert.equal(breakMock.session1Score, 77);
		assert.ok(breakMock.breakEndsAt);

		// Idempotent second sweep at the same time does not change terminal rows.
		const second = await sweepUserExamLifecycle(prisma, fixture.users[1].id, { now });
		assert.equal(second.expiredAttempts, 0);

		// The scheduled break expires and completes the mock with Session 2 scored 0.
		await sweepUserExamLifecycle(prisma, fixture.users[1].id, {
			now: new Date(new Date(breakMock.breakEndsAt).getTime() + 1000)
		});
		const completed = await prisma.mockExam.findUnique({ where: { id: activeFixture.mock.id } });
		assert.equal(completed.status, MOCK_STATUS.COMPLETED);
		assert.equal(completed.statusReason, SUBMISSION_REASON.BREAK_EXPIRED);
		assert.equal(completed.session2Score, 0);
	} finally {
		await fixture?.cleanup();
		await prisma.$disconnect();
	}
});

test('session submission reconciles parent mock lifecycle and completion retries are idempotent', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	let fixture;
	try {
		fixture = await createFixture(prisma, 'submit-finalize');
		const now = new Date();
		const owner = fixture.users[0];
		const assignment = await createAssignment(prisma, fixture, { user: owner, status: MOCK_STATUS.SESSION1 });
		const attempt1 = await prisma.examAttempt.create({
			data: {
				examId: assignment.exam1.id,
				userId: owner.id,
				status: ATTEMPT_STATUS.IN_PROGRESS,
				startedAt: now,
				deadlineAt: new Date(now.getTime() + 60 * 60 * 1000)
			}
		});
		const submitted1 = await submitAttempt(prisma, attempt1.id, owner.id, { now });
		assert.equal(submitted1.attempt.status, ATTEMPT_STATUS.SUBMITTED);
		const after1 = await prisma.mockExam.findUnique({ where: { id: assignment.mock.id } });
		assert.equal(after1.status, MOCK_STATUS.BREAK);
		assert.ok(after1.breakEndsAt);
		const breakEndsAt = after1.breakEndsAt.toISOString();

		const retry1 = await completeMockSession(prisma, assignment.mock.id, owner.id, 1, {
			score: 0,
			now: new Date(now.getTime() + 1000)
		});
		assert.equal(retry1.mock.status, MOCK_STATUS.BREAK);
		assert.equal(retry1.mock.breakEndsAt.toISOString(), breakEndsAt, 'retried Session 1 completion must not lengthen the break');

		await prisma.mockExam.update({
			where: { id: assignment.mock.id },
			data: { status: MOCK_STATUS.SESSION2, session1Score: 55 }
		});
		const attempt2 = await prisma.examAttempt.create({
			data: {
				examId: assignment.exam2.id,
				userId: owner.id,
				status: ATTEMPT_STATUS.IN_PROGRESS,
				startedAt: new Date(now.getTime() + 2000),
				deadlineAt: new Date(now.getTime() + 60 * 60 * 1000)
			}
		});
		const submitted2 = await submitAttempt(prisma, attempt2.id, owner.id, { now: new Date(now.getTime() + 3000) });
		assert.equal(submitted2.attempt.status, ATTEMPT_STATUS.SUBMITTED);
		const after2 = await prisma.mockExam.findUnique({ where: { id: assignment.mock.id } });
		assert.equal(after2.status, MOCK_STATUS.COMPLETED);
		assert.equal(after2.session1Score, 55, 'Session 1 score must be preserved on Session 2 finalisation');
		assert.equal(after2.session2Score, submitted2.attempt.scorePercent);
		const storedTotal = after2.totalScore;

		const retry2 = await completeMockSession(prisma, assignment.mock.id, owner.id, 2, {
			score: 99,
			now: new Date(now.getTime() + 4000)
		});
		assert.equal(retry2.alreadyCompleted, true);
		assert.equal(retry2.mock.status, MOCK_STATUS.COMPLETED);
		assert.equal(retry2.mock.totalScore, storedTotal, 'retried Session 2 completion must not overwrite final results');
	} finally {
		await fixture?.cleanup();
		await prisma.$disconnect();
	}
});

test('admin scheduling creates one master and isolated cloned assignments for every student', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	let fixture;
	let volumeId = null;
	let questionIds = [];
	let server;
	try {
		fixture = await createFixture(prisma, 'schedule-route');
		const admin = await prisma.user.update({ where: { id: fixture.users[2].id }, data: { role: 'ADMIN' } });
		const volume = await prisma.volume.create({ data: { name: `Schedule Vol ${Date.now()}` } });
		volumeId = volume.id;
		const module = await prisma.module.create({
			data: { name: 'Schedule Module', level: 'LEVEL1', courseId: fixture.course.id, volumeId: volume.id }
		});
		const topic = await prisma.topic.create({
			data: { name: 'Schedule Topic', level: 'LEVEL1', courseId: fixture.course.id, moduleId: module.id }
		});
		for (let i = 0; i < 2; i += 1) {
			const q = await prisma.question.create({
				data: {
					stem: `Schedule question ${i + 1} ${Date.now()}`,
					type: 'MCQ',
					level: 'LEVEL1',
					difficulty: 'EASY',
					courseId: fixture.course.id,
					volumeId: volume.id,
					moduleId: module.id,
					topicId: topic.id
				}
			});
			questionIds.push(q.id);
		}
		await prisma.mockExamTopicWeight.create({
			data: { courseId: fixture.course.id, volumeId: volume.id, session: 1, weightMin: 100, weightMax: 100 }
		});

		const app = express();
		app.use(express.json());
		app.use('/api/exams', examsRouter(prisma));
		server = await new Promise(resolve => {
			const listening = app.listen(0, () => resolve(listening));
		});
		const base = `http://127.0.0.1:${server.address().port}/api/exams`;
		const token = jwt.sign({ sub: admin.id, role: 'ADMIN', level: 'LEVEL1' }, process.env.JWT_SECRET ?? 'dev_secret');
		const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

		const scheduleRes = await fetch(`${base}/mock/schedule`, {
			method: 'POST',
			headers,
			body: JSON.stringify({
				courseId: fixture.course.id,
				studentIds: [fixture.users[0].id, fixture.users[1].id],
				title: `API Scheduled ${Date.now()}`
			})
		});
		const scheduleBody = await scheduleRes.json();
		assert.equal(scheduleRes.status, 201, JSON.stringify(scheduleBody));
		assert.equal(scheduleBody.created, 2);
		assert.ok(scheduleBody.schedule?.id);

		const assignments = await prisma.mockExam.findMany({
			where: { scheduledExamId: scheduleBody.schedule.id },
			include: { session1Exam: true }
		});
		assert.equal(assignments.length, 2);
		assert.equal(new Set(assignments.map(a => a.session1ExamId)).size, 2, 'each student must own a unique session exam clone');
		assert.equal(new Set(assignments.map(a => a.userId)).size, 2);
		assert.ok(assignments.every(a => a.isScheduled && a.status === 'PENDING'));

		const listRes = await fetch(`${base}/mock/scheduled/exams`, { headers });
		const listBody = await listRes.json();
		assert.equal(listRes.status, 200, JSON.stringify(listBody));
		assert.ok(listBody.schedules.some(s => s.id === scheduleBody.schedule.id));
		assert.ok(listBody.summary.total >= 1);

		const detailRes = await fetch(`${base}/mock/scheduled/exams/${scheduleBody.schedule.id}`, { headers });
		const detailBody = await detailRes.json();
		assert.equal(detailRes.status, 200, JSON.stringify(detailBody));
		assert.equal(detailBody.schedule.assignments.length, 2);
		assert.ok(detailBody.schedule.session1Exam.examQuestions.length >= 1);

		const closeRes = await fetch(`${base}/mock/scheduled/exams/${scheduleBody.schedule.id}/close`, {
			method: 'POST', headers
		});
		const closeBody = await closeRes.json();
		assert.equal(closeRes.status, 200, JSON.stringify(closeBody));
		assert.equal(closeBody.affectedAssignments, 2);
		const closed = await prisma.mockExam.findMany({ where: { scheduledExamId: scheduleBody.schedule.id } });
		assert.ok(closed.every(a => a.status === MOCK_STATUS.CLOSED));
	} finally {
		if (server) await new Promise(resolve => server.close(resolve));
		if (fixture) {
			await prisma.examAttempt.deleteMany({ where: { userId: { in: fixture.users.map(u => u.id) } } }).catch(() => {});
			await prisma.mockExam.deleteMany({ where: { courseId: fixture.course.id } }).catch(() => {});
			await prisma.mockExamSchedule.deleteMany({ where: { courseId: fixture.course.id } }).catch(() => {});
			await prisma.exam.deleteMany({ where: { createdById: { in: fixture.users.map(u => u.id) } } }).catch(() => {});
			await prisma.examQuestion.deleteMany({ where: { examId: { in: fixture.exams.map(e => e.id) } } }).catch(() => {});
			await prisma.exam.deleteMany({ where: { id: { in: fixture.exams.map(e => e.id) } } }).catch(() => {});
			if (questionIds.length) await prisma.question.deleteMany({ where: { id: { in: questionIds } } }).catch(() => {});
			await prisma.mockExamTopicWeight.deleteMany({ where: { courseId: fixture.course.id } }).catch(() => {});
			if (volumeId) {
				await prisma.topic.deleteMany({ where: { courseId: fixture.course.id } }).catch(() => {});
				await prisma.module.deleteMany({ where: { courseId: fixture.course.id } }).catch(() => {});
				await prisma.volume.deleteMany({ where: { id: volumeId } }).catch(() => {});
			}
			await prisma.course.deleteMany({ where: { id: fixture.course.id } }).catch(() => {});
			await prisma.user.deleteMany({ where: { id: { in: fixture.users.map(u => u.id) } } }).catch(() => {});
		}
		await prisma.$disconnect();
	}
});

test('multi-student scheduled assignments are isolated, transactional and release terminal locks', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	let fixture;
	try {
		fixture = await createFixture(prisma, 'isolation');
		const now = new Date();
		const master = await prisma.mockExamSchedule.create({
			data: {
				title: 'Isolated Master',
				courseId: fixture.course.id,
				scheduledById: fixture.users[2].id,
				status: 'ACTIVE'
			}
		});
		const studentA = await createAssignment(prisma, fixture, {
			user: fixture.users[0], isScheduled: true, status: MOCK_STATUS.PENDING, title: 'Isolated Master'
		});
		const studentB = await createAssignment(prisma, fixture, {
			user: fixture.users[1], isScheduled: true, status: MOCK_STATUS.PENDING, title: 'Isolated Master'
		});
		await prisma.mockExam.updateMany({
			where: { id: { in: [studentA.mock.id, studentB.mock.id] } },
			data: { scheduledExamId: master.id, scheduledById: fixture.users[2].id }
		});
		await prisma.mockExamSchedule.update({
			where: { id: master.id },
			data: { session1ExamId: studentA.exam1.id, session2ExamId: studentA.exam2.id }
		});

		// Two simultaneous tab requests serialize on the student row lock and
		// create/resume exactly one in-progress attempt.
		const [firstStart, secondStart] = await Promise.all([
			startMockSession(prisma, { mockId: studentA.mock.id, userId: fixture.users[0].id, session: 1, now }),
			startMockSession(prisma, { mockId: studentA.mock.id, userId: fixture.users[0].id, session: 1, now })
		]);
		assert.ok(firstStart.attempt && secondStart.attempt);
		assert.equal(firstStart.attempt.id, secondStart.attempt.id);
		const attemptsA = await prisma.examAttempt.findMany({ where: { userId: fixture.users[0].id, examId: studentA.exam1.id } });
		assert.equal(attemptsA.length, 1, 'simultaneous starts must not create duplicate attempts');

		const startB = await startMockSession(prisma, { mockId: studentB.mock.id, userId: fixture.users[1].id, session: 1, now });
		assert.ok(startB.attempt);
		assert.notEqual(startB.attempt.id, attemptsA[0].id);

		// Cancelling one student's assignment releases their lock but leaves the other student untouched.
		const cancelA = await cancelMockAssignment(prisma, studentA.mock.id, {
			action: 'CANCEL', reason: SUBMISSION_REASON.STUDENT_CANCELLED, now
		});
		assert.equal(cancelA.changed, true);
		const cancelledA = await prisma.mockExam.findUnique({ where: { id: studentA.mock.id } });
		const attemptAfterCancel = await prisma.examAttempt.findUnique({ where: { id: attemptsA[0].id } });
		assert.equal(cancelledA.status, MOCK_STATUS.CANCELLED);
		assert.equal(attemptAfterCancel.status, ATTEMPT_STATUS.CANCELLED);
		assert.equal(attemptAfterCancel.secureMode, false);
		assert.equal(attemptAfterCancel.activeSessionId, null);
		const untouchedB = await prisma.mockExam.findUnique({ where: { id: studentB.mock.id } });
		const attemptB = await prisma.examAttempt.findUnique({ where: { id: startB.attempt.id } });
		assert.equal(untouchedB.status, MOCK_STATUS.SESSION1);
		assert.equal(attemptB.status, ATTEMPT_STATUS.IN_PROGRESS);

		// Cancelled/terminal records never block a student from starting another exam.
		const otherExam = await prisma.exam.create({
			data: { name: 'Other Exam After Cancel', level: 'LEVEL1', timeLimitMinutes: 30, active: true, createdById: fixture.users[0].id }
		});
		fixture.exams.push(otherExam);
		const conflictAfterCancel = await findActiveExamConflict(prisma, fixture.users[0].id, { now });
		assert.equal(conflictAfterCancel, null);
		const otherStart = await startExamAttempt(prisma, { examId: otherExam.id, userId: fixture.users[0].id, now });
		assert.ok(otherStart.attempt);

		// While Student B has an active mock, another attempt returns a rich conflict.
		const conflictB = await findActiveExamConflict(prisma, fixture.users[1].id, { now });
		assert.ok(conflictB);
		assert.equal(conflictB.code, 'ACTIVE_EXAM_CONFLICT');
		assert.equal(conflictB.status, MOCK_STATUS.SESSION1);
		assert.equal(conflictB.statusLabel, 'Session 1');
		assert.equal(conflictB.mockExamId, studentB.mock.id);
		assert.equal(conflictB.canCancel, true);
		assert.equal(conflictB.canResume, true);

		// Admin force-submit finalizes only that student's attempt and score.
		const forceB = await forceSubmitMockAssignment(prisma, studentB.mock.id, { actorId: fixture.users[2].id, now });
		assert.equal(forceB.changed, true);
		const completedB = await prisma.mockExam.findUnique({ where: { id: studentB.mock.id } });
		const forcedAttempt = await prisma.examAttempt.findUnique({ where: { id: startB.attempt.id } });
		assert.equal(completedB.status, MOCK_STATUS.COMPLETED);
		assert.equal(completedB.statusReason, SUBMISSION_REASON.ADMIN_FORCE_SUBMIT);
		assert.equal(forcedAttempt.status, ATTEMPT_STATUS.SUBMITTED);
		assert.equal(forcedAttempt.submissionReason, SUBMISSION_REASON.ADMIN_FORCE_SUBMIT);
		assert.equal(forcedAttempt.secureMode, false);

		// Master close affects all non-terminal assignments in that master only.
		const master2 = await prisma.mockExamSchedule.create({
			data: { title: 'Master Close', courseId: fixture.course.id, scheduledById: fixture.users[2].id, status: 'ACTIVE' }
		});
		const closeA = await createAssignment(prisma, fixture, { user: fixture.users[0], isScheduled: true, title: 'Master Close' });
		const closeB = await createAssignment(prisma, fixture, { user: fixture.users[1], isScheduled: true, title: 'Master Close' });
		await prisma.mockExam.updateMany({
			where: { id: { in: [closeA.mock.id, closeB.mock.id] } },
			data: { scheduledExamId: master2.id, scheduledById: fixture.users[2].id }
		});
		const masterClose = await closeOrCancelMasterSchedule(prisma, master2.id, { action: 'CLOSE', actorId: fixture.users[2].id, now });
		assert.equal(masterClose.changed, true);
		assert.equal(masterClose.affectedAssignments, 2);
		const closedRows = await prisma.mockExam.findMany({ where: { id: { in: [closeA.mock.id, closeB.mock.id] } } });
		assert.ok(closedRows.every(row => row.status === MOCK_STATUS.CLOSED));
		const context = await findMockContextForExam(prisma, closeA.exam1.id, fixture.users[0].id);
		assert.equal(context?.session, 1);
	} finally {
		await fixture?.cleanup();
		await prisma.$disconnect();
	}
});
