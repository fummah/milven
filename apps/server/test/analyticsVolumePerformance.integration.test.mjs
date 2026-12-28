import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { examsRouter } from '../src/routes/exams.js';

const enabled = Boolean(process.env.DATABASE_URL);

test('analytics/me returns points-weighted volume and module performance filtered to the subscribed CFA level', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	const ids = {};
	let server;
	try {
		const user = await prisma.user.create({
			data: {
				email: `analytics-volume-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: 'STUDENT',
				level: 'LEVEL1'
			}
		});
		ids.userId = user.id;

		const course1 = await prisma.course.create({ data: { name: `Analytics Level I ${stamp}`, level: 'LEVEL1' } });
		const course2 = await prisma.course.create({ data: { name: `Analytics Level II ${stamp}`, level: 'LEVEL2' } });
		ids.courseIds = [course1.id, course2.id];

		const volume1 = await prisma.volume.create({ data: { name: `Volume One ${stamp}` } });
		const volume2 = await prisma.volume.create({ data: { name: `Volume Two ${stamp}` } });
		const volumeL2 = await prisma.volume.create({ data: { name: `Level II Volume ${stamp}` } });
		ids.volumeIds = [volume1.id, volume2.id, volumeL2.id];

		await prisma.courseVolume.createMany({
			data: [
				{ courseId: course1.id, volumeId: volume1.id, order: 1 },
				{ courseId: course1.id, volumeId: volume2.id, order: 2 },
				{ courseId: course2.id, volumeId: volumeL2.id, order: 1 }
			]
		});
		await prisma.enrollment.createMany({
			data: [
				{ userId: user.id, courseId: course1.id },
				{ userId: user.id, courseId: course2.id }
			]
		});

		const module1 = await prisma.module.create({ data: { name: `Module One ${stamp}`, level: 'LEVEL1', courseId: course1.id, volumeId: volume1.id, order: 1 } });
		const module2 = await prisma.module.create({ data: { name: `Module Two ${stamp}`, level: 'LEVEL1', courseId: course1.id, volumeId: volume1.id, order: 2 } });
		const module3 = await prisma.module.create({ data: { name: `Module Three ${stamp}`, level: 'LEVEL1', courseId: course1.id, volumeId: volume1.id, order: 3 } });
		const module4 = await prisma.module.create({ data: { name: `Module Four ${stamp}`, level: 'LEVEL1', courseId: course1.id, volumeId: volume2.id, order: 1 } });
		const moduleL2 = await prisma.module.create({ data: { name: `Level II Module ${stamp}`, level: 'LEVEL2', courseId: course2.id, volumeId: volumeL2.id, order: 1 } });
		ids.moduleIds = [module1.id, module2.id, module3.id, module4.id, moduleL2.id];

		const topic1 = await prisma.topic.create({ data: { name: `Topic One ${stamp}`, level: 'LEVEL1', courseId: course1.id, moduleId: module1.id } });
		const topic2 = await prisma.topic.create({ data: { name: `Topic Two ${stamp}`, level: 'LEVEL1', courseId: course1.id, moduleId: module2.id } });
		const topicL2 = await prisma.topic.create({ data: { name: `Topic Level II ${stamp}`, level: 'LEVEL2', courseId: course2.id, moduleId: moduleL2.id } });
		ids.topicIds = [topic1.id, topic2.id, topicL2.id];

		const questions = [];
		for (let i = 0; i < 10; i += 1) {
			questions.push(await prisma.question.create({
				data: {
					stem: `Analytics module1 q${i} ${stamp}`,
					type: 'MCQ',
					level: 'LEVEL1',
					difficulty: 'EASY',
					marks: 1,
					courseId: course1.id,
					moduleId: module1.id,
					volumeId: volume1.id,
					topic: { connect: { id: topic1.id } }
				}
			}));
		}
		for (let i = 0; i < 10; i += 1) {
			questions.push(await prisma.question.create({
				data: {
					stem: `Analytics module2 q${i} ${stamp}`,
					type: 'MCQ',
					level: 'LEVEL1',
					difficulty: 'MEDIUM',
					marks: 2,
					courseId: course1.id,
					moduleId: module2.id,
					volumeId: volume1.id,
					topic: { connect: { id: topic2.id } }
				}
			}));
		}
		const l2Question = await prisma.question.create({
			data: {
				stem: `Analytics l2 q ${stamp}`,
				type: 'MCQ',
				level: 'LEVEL2',
				difficulty: 'EASY',
				marks: 10,
				courseId: course2.id,
				moduleId: moduleL2.id,
				volumeId: volumeL2.id,
				topic: { connect: { id: topicL2.id } }
			}
		});
		ids.questionIds = [...questions.map(question => question.id), l2Question.id];

		const exam = await prisma.exam.create({
			data: { name: `Analytics Exam ${stamp}`, level: 'LEVEL1', timeLimitMinutes: 60, type: 'PRACTICE', active: true, createdById: user.id }
		});
		ids.examId = exam.id;
		const attempt = await prisma.examAttempt.create({
			data: {
				examId: exam.id,
				userId: user.id,
				status: 'SUBMITTED',
				submissionReason: 'STUDENT_SUBMITTED',
				submittedAt: new Date(),
				scorePercent: 60
			}
		});
		ids.attemptId = attempt.id;
		await prisma.examAnswer.createMany({
			data: [
				...questions.slice(0, 10).map((question, index) => ({
					attemptId: attempt.id,
					questionId: question.id,
					isCorrect: index < 8
				})),
				...questions.slice(10, 20).map((question, index) => ({
					attemptId: attempt.id,
					questionId: question.id,
					isCorrect: index < 5
				})),
				{ attemptId: attempt.id, questionId: l2Question.id, isCorrect: true }
			]
		});

		const app = express();
		app.use(express.json());
		app.use('/api/exams', examsRouter(prisma));
		server = await new Promise(resolve => {
			const listening = app.listen(0, () => resolve(listening));
		});
		const token = jwt.sign({ sub: user.id, role: 'STUDENT', level: 'LEVEL1' }, process.env.JWT_SECRET ?? 'dev_secret');
		const res = await fetch(`http://127.0.0.1:${server.address().port}/api/exams/analytics/me`, {
			headers: { Authorization: `Bearer ${token}` }
		});
		const body = await res.json();
		assert.equal(res.status, 200, JSON.stringify(body));
		assert.equal(body.hasData, true, JSON.stringify(body));
		assert.equal(body.completedExams, 1);
		assert.equal(body.readinessAvailable, true);
		assert.ok(body.readinessScore >= 0 && body.readinessScore <= 100);
		assert.equal(body.peerComparison.insufficientPeerData, true);
		assert.equal(body.peerComparison.percentile, null);
		assert.equal(body.peerComparison.message, 'Insufficient peer data for a reliable comparison.');
		assert.equal(body.volumePerformance.length, 2, 'only the Level I subscribed curriculum volumes are returned');
		const [v1, v2] = body.volumePerformance;
		assert.equal(v1.name, `Volume One ${stamp}`);
		assert.equal(v1.attempted, true);
		assert.equal(v1.earned, 18);
		assert.equal(v1.total, 30);
		assert.equal(v1.percent, 60);
		assert.equal(v1.status, 'actual');
		assert.deepEqual(v1.modules.map(m => [m.name, m.percent, m.status]), [
			[`Module One ${stamp}`, 80, 'actual'],
			[`Module Two ${stamp}`, 50, 'actual'],
			[`Module Three ${stamp}`, null, 'not_attempted']
		]);
		assert.equal(v1.modules[0].availableQuestions, 10);
		assert.equal(v1.modules[1].availableQuestions, 10);
		assert.equal(v1.modules[2].availableQuestions, 0);
		assert.equal(v2.name, `Volume Two ${stamp}`);
		assert.equal(v2.attempted, false);
		assert.equal(v2.percent, null);
		assert.equal(v2.status, 'not_attempted');
		assert.equal(v2.modules[0].percent, null);
		assert.equal(body.volumePerformance.some(v => v.name.includes('Level II')), false);
	} finally {
		if (server) await new Promise(resolve => server.close(resolve));
		if (ids.attemptId) await prisma.examAnswer.deleteMany({ where: { attemptId: ids.attemptId } }).catch(() => {});
		if (ids.attemptId) await prisma.examAttempt.deleteMany({ where: { id: ids.attemptId } }).catch(() => {});
		if (ids.examId) await prisma.exam.deleteMany({ where: { id: ids.examId } }).catch(() => {});
		if (ids.questionIds?.length) await prisma.question.deleteMany({ where: { id: { in: ids.questionIds } } }).catch(() => {});
		if (ids.topicIds?.length) await prisma.topic.deleteMany({ where: { id: { in: ids.topicIds } } }).catch(() => {});
		if (ids.moduleIds?.length) await prisma.module.deleteMany({ where: { id: { in: ids.moduleIds } } }).catch(() => {});
		if (ids.courseIds?.length) await prisma.courseVolume.deleteMany({ where: { courseId: { in: ids.courseIds } } }).catch(() => {});
		if (ids.courseIds?.length) await prisma.enrollment.deleteMany({ where: { courseId: { in: ids.courseIds } } }).catch(() => {});
		if (ids.volumeIds?.length) await prisma.volume.deleteMany({ where: { id: { in: ids.volumeIds } } }).catch(() => {});
		if (ids.courseIds?.length) await prisma.course.deleteMany({ where: { id: { in: ids.courseIds } } }).catch(() => {});
		if (ids.userId) await prisma.user.deleteMany({ where: { id: ids.userId } }).catch(() => {});
		await prisma.$disconnect();
	}
});
