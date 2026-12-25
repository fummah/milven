import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { examsRouter } from '../src/routes/exams.js';
import * as examLifecycle from '../src/lib/examLifecycle.js';

const enabled = Boolean(process.env.DATABASE_URL);
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

function tokenFor(user) {
	return jwt.sign({ sub: user.id, role: user.role, level: user.level }, process.env.JWT_SECRET ?? 'dev_secret');
}

function auth(user) {
	return { Authorization: `Bearer ${tokenFor(user)}` };
}

function makeClient(prisma) {
	const app = express();
	app.use(express.json());
	app.use('/api/exams', examsRouter(prisma));
	return app;
}

async function startServer(app) {
	const server = await new Promise(resolve => {
		const listening = app.listen(0, () => resolve(listening));
	});
	return { server, base: `http://127.0.0.1:${server.address().port}/api/exams` };
}

async function createRetrievalFixture(prisma, tag) {
	const stamp = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const course = await prisma.course.create({
		data: { name: `Retrieval Course ${stamp}`, level: 'LEVEL1' }
	});
	const users = [];
	for (const suffix of ['owner', 'other', 'second', 'admin']) {
		users.push(await prisma.user.create({
			data: {
				email: `retrieval-${suffix}-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: suffix === 'admin' ? 'ADMIN' : 'STUDENT',
				level: 'LEVEL1'
			}
		}));
	}
	const [owner, other, second, admin] = users;
	const question = await prisma.question.create({
		data: {
			stem: `Secure retrieval question ${stamp}`,
			type: 'MCQ',
			level: 'LEVEL1',
			difficulty: 'EASY'
		}
	});
	const correctOption = await prisma.mcqOption.create({
		data: { questionId: question.id, text: 'Correct option', isCorrect: true, position: 0 }
	});
	await prisma.mcqOption.create({
		data: { questionId: question.id, text: 'Incorrect option', isCorrect: false, position: 1 }
	});

	const examIds = [];
	const mockIds = [];
	const scheduleIds = [];
	const attemptIds = [];

	async function createExam({
		name = `Retrieval Exam ${stamp}`,
		userId = owner.id,
		type = 'MOCK',
		startAt = null,
		endAt = null
	} = {}) {
		const exam = await prisma.exam.create({
			data: {
				name: `${name} ${Math.random().toString(36).slice(2, 7)}`,
				level: 'LEVEL1',
				timeLimitMinutes: 60,
				type,
				active: true,
				createdById: userId,
				startAt,
				endAt
			}
		});
		examIds.push(exam.id);
		await prisma.examQuestion.create({
			data: { examId: exam.id, questionId: question.id, order: 1 }
		});
		return exam;
	}

	async function createMock({
		user = owner,
		session1Exam = null,
		session2Exam = null,
		status = 'PENDING',
		title = 'Retrieval Mock',
		isScheduled = false,
		scheduledExamId = null,
		availableFrom = null,
		availableUntil = null
	} = {}) {
		const exam1 = session1Exam || await createExam({ userId: user.id });
		const exam2 = session2Exam === null ? await createExam({ userId: user.id }) : session2Exam;
		const mock = await prisma.mockExam.create({
			data: {
				userId: user.id,
				courseId: course.id,
				session1ExamId: exam1.id,
				session2ExamId: exam2?.id || null,
				status,
				title,
				isScheduled,
				scheduledExamId,
				scheduledById: isScheduled ? admin.id : null,
				availableFrom,
				availableUntil,
				breakMinutes: 30,
				session1Minutes: 60,
				session2Minutes: 60
			}
		});
		mockIds.push(mock.id);
		return { mock, exam1, exam2 };
	}

	async function createAttempt({
		exam,
		user = owner,
		status = 'IN_PROGRESS',
		secureMode = true,
		startedAt = new Date(),
		deadlineAt = new Date(Date.now() + 60 * 60 * 1000),
		activeSessionId = null,
		scorePercent = null,
		withAnswer = false
	}) {
		const attempt = await prisma.examAttempt.create({
			data: {
				examId: exam.id,
				userId: user.id,
				status,
				startedAt,
				deadlineAt,
				secureMode,
				activeSessionId,
				scorePercent,
				timeRemainingSec: 3600,
				submittedAt: status === 'SUBMITTED' ? new Date() : null
			}
		});
		attemptIds.push(attempt.id);
		if (withAnswer) {
			await prisma.examAnswer.create({
				data: {
					attemptId: attempt.id,
					questionId: question.id,
					selectedOptionId: correctOption.id,
					isCorrect: true,
					flagged: false,
					timeSpentSec: 12
				}
			});
		}
		return attempt;
	}

	async function cleanup() {
		if (attemptIds.length) await prisma.examAnswer.deleteMany({ where: { attemptId: { in: attemptIds } } }).catch(() => {});
		if (attemptIds.length) await prisma.examAttempt.deleteMany({ where: { id: { in: attemptIds } } }).catch(() => {});
		if (mockIds.length) await prisma.mockExam.deleteMany({ where: { id: { in: mockIds } } }).catch(() => {});
		if (scheduleIds.length) await prisma.mockExamSchedule.deleteMany({ where: { id: { in: scheduleIds } } }).catch(() => {});
		if (examIds.length) await prisma.examQuestion.deleteMany({ where: { examId: { in: examIds } } }).catch(() => {});
		if (examIds.length) await prisma.exam.deleteMany({ where: { id: { in: examIds } } }).catch(() => {});
		await prisma.mcqOption.deleteMany({ where: { questionId: question.id } }).catch(() => {});
		await prisma.question.deleteMany({ where: { id: question.id } }).catch(() => {});
		await prisma.course.deleteMany({ where: { id: course.id } }).catch(() => {});
		await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } }).catch(() => {});
	}

	return {
		course, users, owner, other, second, admin, question, correctOption,
		examIds, mockIds, scheduleIds, attemptIds,
		createExam, createMock, createAttempt, cleanup
	};
}

async function withFixture(tag, fn) {
	const prisma = new PrismaClient();
	let fixture;
	try {
		fixture = await createRetrievalFixture(prisma, tag);
		await fn({ prisma, fixture });
	} finally {
		await fixture?.cleanup();
		await prisma.$disconnect();
	}
}

test('exam attempt retrieval imports and exports every lifecycle helper', () => {
	const examsSource = read('../src/routes/exams.js');
	const lifecycleSource = read('../src/lib/examLifecycle.js');
	assert.match(examsSource, /import \{[\s\S]*?\bfindMockContextForExam\b[\s\S]*?\} from '\.\.\/lib\/examLifecycle\.js';/);
	assert.match(lifecycleSource, /export async function findMockContextForExam\(prisma, examId, userId = null\)/);
	for (const name of [
		'findMockContextForExam',
		'findActiveExamConflict',
		'attemptDeadlineDate',
		'reconcileMockState',
		'serializeMockLifecycle',
		'startMockSession',
		'completeMockSession',
		'cancelMockAssignment',
		'forceSubmitMockAssignment',
		'closeOrCancelMasterSchedule',
		'isTerminalAttemptStatus',
		'isTerminalMockStatus',
		'activeConflictResponse',
		'sweepExamLifecycle',
		'sweepUserExamLifecycle'
	]) {
		assert.equal(typeof examLifecycle[name], 'function', `registered ${name}`);
	}
	assert.match(examsSource, /asyncRoute\(async \(req, res\) =>/);
	assert.match(examsSource, /Failed to load examination attempt/);
});

test('Mock Session 1 retrieval, secure sanitization, ownership and resume stay coherent', { skip: !enabled }, async () => {
	await withFixture('s1', async ({ prisma, fixture }) => {
		const { owner, other } = fixture;
		const { mock, exam1 } = await fixture.createMock({ user: owner, status: 'SESSION1' });
		const attempt = await fixture.createAttempt({
			exam: exam1,
			user: owner,
			status: 'IN_PROGRESS',
			secureMode: true,
			activeSessionId: 'tab-session-1',
			withAnswer: true
		});
		const { server, base } = await startServer(makeClient(prisma));
		try {
			// Resuming an existing attempt returns the same attempt rather than creating a duplicate.
			const resumeRes = await fetch(`${base}/mock/${mock.id}/start-session`, {
				method: 'POST',
				headers: { ...auth(owner), 'Content-Type': 'application/json' },
				body: JSON.stringify({ session: 1 })
			});
			const resumeBody = await resumeRes.json();
			assert.equal(resumeRes.status, 200, JSON.stringify(resumeBody));
			assert.equal(resumeBody.resumed, true);
			assert.equal(resumeBody.attempt.id, attempt.id);

			const res = await fetch(`${base}/attempts/${attempt.id}?secure=1`, { headers: auth(owner) });
			const body = await res.json();
			assert.equal(res.status, 200, JSON.stringify(body));
			assert.equal(body.attempt.id, attempt.id);
			assert.equal(body.attempt.mockExamId, mock.id);
			assert.equal(body.attempt.currentSession, 1);
			assert.equal(body.attempt.mockExamStatus, 'SESSION1');
			assert.equal(body.attempt.deadlineAt, attempt.deadlineAt.toISOString());
			assert.ok(body.attempt.answers.length === 1);
			assert.equal('isCorrect' in body.attempt.answers[0], false, 'secure payload hides answer correctness');
			assert.equal('isCorrect' in body.attempt.answers[0].selectedOption, false);
			assert.equal('isCorrect' in body.attempt.answers[0].question.options[0], false);

			const foreignRes = await fetch(`${base}/attempts/${attempt.id}?secure=1`, { headers: auth(other) });
			assert.equal(foreignRes.status, 404);
			assert.equal((await foreignRes.json()).error, 'Attempt not found');
		} finally {
			await new Promise(resolve => server.close(resolve));
		}
	});
});

test('Mock Session 2, practice exams, cancelled and expired attempts return authoritative states', { skip: !enabled }, async () => {
	await withFixture('states', async ({ prisma, fixture }) => {
		const { owner } = fixture;
		const { server, base } = await startServer(makeClient(prisma));
		try {
			// Session 2 resolves its own session and includes the submitted sibling.
			const s2Mock = await fixture.createMock({ user: owner, status: 'SESSION2' });
			await fixture.createAttempt({
				exam: s2Mock.exam1,
				user: owner,
				status: 'SUBMITTED',
				secureMode: true,
				scorePercent: 55
			});
			const s2Attempt = await fixture.createAttempt({
				exam: s2Mock.exam2,
				user: owner,
				status: 'IN_PROGRESS',
				secureMode: true,
				activeSessionId: 'tab-session-2'
			});
			const s2Res = await fetch(`${base}/attempts/${s2Attempt.id}?secure=1`, { headers: auth(owner) });
			const s2Body = await s2Res.json();
			assert.equal(s2Res.status, 200, JSON.stringify(s2Body));
			assert.equal(s2Body.attempt.mockExamId, s2Mock.mock.id);
			assert.equal(s2Body.attempt.currentSession, 2);
			assert.equal(s2Body.attempt.mockExamStatus, 'SESSION2');
			assert.equal(s2Body.attempt.siblingAttempt?.session, 1);
			assert.equal(s2Body.attempt.siblingAttempt?.scorePercent, 55);

			// Practice attempts without a mock relation resolve normally.
			const practiceExam = await fixture.createExam({ userId: owner.id, type: 'PRACTICE' });
			const practiceAttempt = await fixture.createAttempt({
				exam: practiceExam,
				user: owner,
				status: 'IN_PROGRESS',
				secureMode: false,
				activeSessionId: null
			});
			const practiceRes = await fetch(`${base}/attempts/${practiceAttempt.id}`, { headers: auth(owner) });
			const practiceBody = await practiceRes.json();
			assert.equal(practiceRes.status, 200, JSON.stringify(practiceBody));
			assert.equal(practiceBody.attempt.mockExamId, null);
			assert.equal(practiceBody.attempt.currentSession, null);
			assert.equal(practiceBody.attempt.mockExamStatus, null);

			// Cancelled assignments remain retrievable without reviving secure locks.
			const cancelledMock = await fixture.createMock({ user: owner, status: 'CANCELLED' });
			const cancelledAttempt = await fixture.createAttempt({
				exam: cancelledMock.exam1,
				user: owner,
				status: 'CANCELLED',
				secureMode: false
			});
			const cancelledRes = await fetch(`${base}/attempts/${cancelledAttempt.id}?secure=1`, { headers: auth(owner) });
			const cancelledBody = await cancelledRes.json();
			assert.equal(cancelledRes.status, 200, JSON.stringify(cancelledBody));
			assert.equal(cancelledBody.attempt.status, 'CANCELLED');
			assert.equal(cancelledBody.attempt.mockExamStatus, 'CANCELLED');

			// Expired in-progress attempt is finalized on retrieval, preserving its score and releasing locks.
			const expiredMock = await fixture.createMock({ user: owner, status: 'SESSION1' });
			await prisma.mockExam.update({
				where: { id: expiredMock.mock.id },
				data: { session2ExamId: null, session2Minutes: 0 }
			});
			const expiredAttempt = await fixture.createAttempt({
				exam: expiredMock.exam1,
				user: owner,
				status: 'IN_PROGRESS',
				secureMode: true,
				startedAt: new Date(Date.now() - 90 * 60 * 1000),
				deadlineAt: new Date(Date.now() - 5 * 60 * 1000),
				activeSessionId: 'expired-tab',
				scorePercent: 42
			});
			const expiredRes = await fetch(`${base}/attempts/${expiredAttempt.id}?secure=1`, { headers: auth(owner) });
			const expiredBody = await expiredRes.json();
			assert.equal(expiredRes.status, 200, JSON.stringify(expiredBody));
			assert.equal(expiredBody.attempt.status, 'EXPIRED');
			assert.equal(expiredBody.attempt.submissionReason, 'TIME_EXPIRED');
			assert.equal(expiredBody.attempt.secureMode, false);
			assert.equal(expiredBody.attempt.activeSessionId, null);
			assert.equal(expiredBody.attempt.scorePercent, 42, 'existing score must be preserved');
			assert.equal(expiredBody.attempt.mockExamStatus, 'COMPLETED');
		} finally {
			await new Promise(resolve => server.close(resolve));
		}
	});
});

test('multiple Milven students resolve only their own assignment for the same master', { skip: !enabled }, async () => {
	await withFixture('milven', async ({ prisma, fixture }) => {
		const { owner, second, admin } = fixture;
		const master = await prisma.mockExamSchedule.create({
			data: {
				title: 'Multi-student Retrieval Milven',
				courseId: fixture.course.id,
				scheduledById: admin.id,
				status: 'ACTIVE',
				availableUntil: new Date(Date.now() + 24 * 60 * 60 * 1000)
			}
		});
		fixture.scheduleIds.push(master.id);
		const assignmentA = await fixture.createMock({
			user: owner,
			status: 'SESSION1',
			title: master.title,
			isScheduled: true,
			scheduledExamId: master.id
		});
		const assignmentB = await fixture.createMock({
			user: second,
			status: 'SESSION1',
			title: master.title,
			isScheduled: true,
			scheduledExamId: master.id
		});
		assert.notEqual(assignmentA.exam1.id, assignmentB.exam1.id);
		const attemptA = await fixture.createAttempt({
			exam: assignmentA.exam1,
			user: owner,
			status: 'IN_PROGRESS',
			secureMode: true,
			withAnswer: true
		});
		const attemptB = await fixture.createAttempt({
			exam: assignmentB.exam1,
			user: second,
			status: 'IN_PROGRESS',
			secureMode: true
		});
		const { server, base } = await startServer(makeClient(prisma));
		try {
			const resA = await fetch(`${base}/attempts/${attemptA.id}?secure=1`, { headers: auth(owner) });
			const bodyA = await resA.json();
			assert.equal(resA.status, 200, JSON.stringify(bodyA));
			assert.equal(bodyA.attempt.mockExamId, assignmentA.mock.id);
			assert.equal(bodyA.attempt.currentSession, 1);

			const resB = await fetch(`${base}/attempts/${attemptB.id}?secure=1`, { headers: auth(second) });
			const bodyB = await resB.json();
			assert.equal(resB.status, 200, JSON.stringify(bodyB));
			assert.equal(bodyB.attempt.mockExamId, assignmentB.mock.id);
			assert.notEqual(bodyA.attempt.mockExamId, bodyB.attempt.mockExamId);

			const crossRes = await fetch(`${base}/attempts/${attemptA.id}?secure=1`, { headers: auth(second) });
			assert.equal(crossRes.status, 404);

			const context = await examLifecycle.findMockContextForExam(prisma, assignmentB.exam1.id, second.id);
			assert.equal(context.mock.id, assignmentB.mock.id);
			assert.equal(context.session, 1);
			assert.equal(context.currentSession, 1);
			assert.equal(context.mockExamId, assignmentB.mock.id);
			assert.equal(context.ownerMatches, true);
			assert.equal(context.availability.isScheduled, true);
			assert.equal(context.lifecycleStatus, 'SESSION1');
			assert.equal(context.terminal, false);
		} finally {
			await new Promise(resolve => server.close(resolve));
		}
	});
});

test('background exceptions in attempt retrieval return a 500 JSON response instead of hanging', async () => {
	const prisma = {
		examAttempt: {
			findUnique: async () => {
				throw new Error('simulated database failure');
			}
		}
	};
	const { server, base } = await startServer(makeClient(prisma));
	const originalError = console.error;
	console.error = () => {};
	try {
		const user = { id: 'student-stub', role: 'STUDENT', level: 'LEVEL1' };
		const res = await fetch(`${base}/attempts/attempt-stub?secure=1`, { headers: auth(user) });
		const body = await res.json();
		assert.equal(res.status, 500);
		assert.equal(body.error, 'Failed to load examination attempt');
		assert.equal(body.code, 'EXAM_REQUEST_FAILED');
	} finally {
		console.error = originalError;
		await new Promise(resolve => server.close(resolve));
	}
});

test('frontend clears loading and displays a retryable error when attempt retrieval fails', () => {
	const examTake = read('../../web/src/pages/ExamTake.jsx');
	assert.match(examTake, /const \[loadError, setLoadError\] = useState\(''\)/);
	assert.match(examTake, /setAttempt\(null\)/);
	assert.match(examTake, /setLoadError\(errorMessage\)/);
	assert.match(examTake, /Unable to load examination:/);
	assert.match(examTake, /if \(!attempt && loadError\)/);
	assert.match(examTake, /Unable to load examination/);
	assert.match(examTake, /Retry/);
	assert.match(examTake, /setLoadRetryKey\(key => key \+ 1\)/);
	assert.match(examTake, /Back to Exams/);
});
