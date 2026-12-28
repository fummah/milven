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

		const q1 = await prisma.question.create({
			data: { stem: `Analytics q1 ${stamp}`, type: 'MCQ', level: 'LEVEL1', difficulty: 'EASY', marks: 1, courseId: course1.id, moduleId: module1.id, volumeId: volume1.id, topic: { connect: { id: topic1.id } } }
		});
		const q2 = await prisma.question.create({
			data: { stem: `Analytics q2 ${stamp}`, type: 'VIGNETTE_MCQ', level: 'LEVEL1', difficulty: 'MEDIUM', marks: 3, courseId: course1.id, moduleId: module1.id, volumeId: volume1.id, topic: { connect: { id: topic1.id } } }
		});
		const q3 = await prisma.question.create({
			data: { stem: `Analytics q3 ${stamp}`, type: 'CONSTRUCTED_RESPONSE', level: 'LEVEL1', difficulty: 'HARD', marks: 8, courseId: course1.id, moduleId: module2.id, volumeId: volume1.id, topic: { connect: { id: topic2.id } } }
		});
		const q4 = await prisma.question.create({
			data: { stem: `Analytics q4 ${stamp}`, type: 'MCQ', level: 'LEVEL2', difficulty: 'EASY', marks: 10, courseId: course2.id, moduleId: moduleL2.id, volumeId: volumeL2.id, topic: { connect: { id: topicL2.id } } }
		});
		ids.questionIds = [q1.id, q2.id, q3.id, q4.id];

		const exam = await prisma.exam.create({
			data: { name: `Analytics Exam ${stamp}`, level: 'LEVEL1', timeLimitMinutes: 60, type: 'PRACTICE', active: true, createdById: user.id }
		});
		ids.examId = exam.id;
		const attempt = await prisma.examAttempt.create({
			data: {
				examId: exam.id,
				userId: user.id,
				status: 'SUBMITTED',
				submittedAt: new Date(),
				scorePercent: 58.3
			}
		});
		ids.attemptId = attempt.id;
		await prisma.examAnswer.createMany({
			data: [
				{ attemptId: attempt.id, questionId: q1.id, isCorrect: true },
				{ attemptId: attempt.id, questionId: q2.id, isCorrect: false },
				{ attemptId: attempt.id, questionId: q3.id, marksAwarded: 6, isCorrect: false },
				{ attemptId: attempt.id, questionId: q4.id, isCorrect: true }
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
		assert.equal(body.hasData, true);
		assert.equal(body.volumePerformance.length, 2, 'only the Level I subscribed curriculum volumes are returned');
		const [v1, v2] = body.volumePerformance;
		assert.equal(v1.name, `Volume One ${stamp}`);
		assert.equal(v1.attempted, true);
		assert.equal(v1.earned, 7);
		assert.equal(v1.total, 12);
		assert.equal(v1.percent, 58);
		assert.deepEqual(v1.modules.map(m => [m.name, m.percent, m.attempted]), [
			[`Module One ${stamp}`, 25, true],
			[`Module Two ${stamp}`, 75, true],
			[`Module Three ${stamp}`, null, false]
		]);
		assert.equal(v2.name, `Volume Two ${stamp}`);
		assert.equal(v2.attempted, false);
		assert.equal(v2.percent, null);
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
