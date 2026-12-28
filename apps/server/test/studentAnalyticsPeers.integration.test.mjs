import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { examsRouter } from '../src/routes/exams.js';

const enabled = Boolean(process.env.DATABASE_URL);
const DAY = 86400000;

test('peer cohort uses 30 eligible active same-level same-pathway peers, ignores non-subscribed content and reports percentile/ties', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
	const ids = { peerUserIds: [], questionIds: [], moduleIds: [], volumeIds: [], courseIds: [] };
	let server;
	let mainUser;
	try {
		const course = await prisma.course.create({ data: { name: `Peer Analytics L3 ${stamp}`, level: 'LEVEL3' } });
		const otherCourse = await prisma.course.create({ data: { name: `Unsubscribed L3 ${stamp}`, level: 'LEVEL3' } });
		ids.courseIds.push(course.id, otherCourse.id);

		const coreVolume = await prisma.volume.create({ data: { name: `Core Volume ${stamp}`, isPathway: false } });
		const pathA = await prisma.volume.create({ data: { name: `Pathway A ${stamp}`, isPathway: true } });
		const pathB = await prisma.volume.create({ data: { name: `Pathway B ${stamp}`, isPathway: true } });
		const otherVolume = await prisma.volume.create({ data: { name: `Unsubscribed Volume ${stamp}`, isPathway: false } });
		ids.volumeIds.push(coreVolume.id, pathA.id, pathB.id, otherVolume.id);

		await prisma.courseVolume.createMany({
			data: [
				{ courseId: course.id, volumeId: coreVolume.id, order: 1 },
				{ courseId: course.id, volumeId: pathA.id, order: 2 },
				{ courseId: course.id, volumeId: pathB.id, order: 3 },
				{ courseId: otherCourse.id, volumeId: otherVolume.id, order: 1 }
			]
		});

		const coreModule = await prisma.module.create({ data: { name: `Core Module ${stamp}`, level: 'LEVEL3', courseId: course.id, volumeId: coreVolume.id, order: 1 } });
		const pathAModule = await prisma.module.create({ data: { name: `Pathway A Module ${stamp}`, level: 'LEVEL3', courseId: course.id, volumeId: pathA.id, order: 1 } });
		const pathBModule = await prisma.module.create({ data: { name: `Pathway B Module ${stamp}`, level: 'LEVEL3', courseId: course.id, volumeId: pathB.id, order: 1 } });
		const otherModule = await prisma.module.create({ data: { name: `Unsubscribed Module ${stamp}`, level: 'LEVEL3', courseId: otherCourse.id, volumeId: otherVolume.id, order: 1 } });
		ids.moduleIds.push(coreModule.id, pathAModule.id, pathBModule.id, otherModule.id);

		const coreQuestion = await prisma.question.create({
			data: {
				stem: `Peer analytics core question ${stamp}`,
				type: 'MCQ',
				level: 'LEVEL3',
				difficulty: 'EASY',
				marks: 1,
				courseId: course.id,
				volumeId: coreVolume.id,
				moduleId: coreModule.id
			}
		});
		const pathAQuestion = await prisma.question.create({
			data: {
				stem: `Peer analytics path A question ${stamp}`,
				type: 'VIGNETTE_MCQ',
				level: 'LEVEL3',
				difficulty: 'MEDIUM',
				marks: 2,
				courseId: course.id,
				volumeId: pathA.id,
				moduleId: pathAModule.id
			}
		});
		const pathBQuestion = await prisma.question.create({
			data: {
				stem: `Peer analytics path B question ${stamp}`,
				type: 'VIGNETTE_MCQ',
				level: 'LEVEL3',
				difficulty: 'MEDIUM',
				marks: 2,
				courseId: course.id,
				volumeId: pathB.id,
				moduleId: pathBModule.id
			}
		});
		const otherQuestion = await prisma.question.create({
			data: {
				stem: `Peer analytics unsubscribed question ${stamp}`,
				type: 'MCQ',
				level: 'LEVEL3',
				difficulty: 'EASY',
				marks: 1,
				courseId: otherCourse.id,
				volumeId: otherVolume.id,
				moduleId: otherModule.id
			}
		});
		ids.questionIds.push(coreQuestion.id, pathAQuestion.id, pathBQuestion.id, otherQuestion.id);

		const main = await prisma.user.create({
			data: {
				email: `peer-main-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: 'STUDENT',
				level: 'LEVEL3',
				pathwayVolumeId: pathA.id
			}
		});
		mainUser = main;
		await prisma.enrollment.create({ data: { userId: main.id, courseId: course.id } });

		const exam = await prisma.exam.create({
			data: { name: `Peer Analytics Exam ${stamp}`, level: 'LEVEL3', timeLimitMinutes: 60, type: 'PRACTICE', active: true, createdById: main.id }
		});
		ids.examId = exam.id;

		const recent = new Date(Date.now() - DAY);
		const old = new Date(Date.now() - 200 * DAY);

		const mainAttempt = await prisma.examAttempt.create({
			data: {
				examId: exam.id,
				userId: main.id,
				status: 'SUBMITTED',
				submissionReason: 'STUDENT_SUBMITTED',
				submittedAt: recent,
				startedAt: recent,
				scorePercent: 60
			}
		});
		await prisma.examAnswer.createMany({
			data: [
				{ attemptId: mainAttempt.id, questionId: coreQuestion.id, isCorrect: false },
				{ attemptId: mainAttempt.id, questionId: pathAQuestion.id, isCorrect: true },
				{ attemptId: mainAttempt.id, questionId: pathBQuestion.id, isCorrect: true },
				{ attemptId: mainAttempt.id, questionId: otherQuestion.id, isCorrect: true }
			]
		});

		const createPeerAttempt = async ({ level = 'LEVEL3', pathwayVolumeId = pathA.id, score = 50, submittedAt = recent, status = 'SUBMITTED', submissionReason = 'STUDENT_SUBMITTED', isCorrect = false }) => {
			const peer = await prisma.user.create({
				data: {
					email: `peer-${ids.peerUserIds.length}-${stamp}@example.test`,
					passwordHash: 'not-a-real-password',
					role: 'STUDENT',
					level,
					pathwayVolumeId
				}
			});
			ids.peerUserIds.push(peer.id);
			const attempt = await prisma.examAttempt.create({
				data: {
					examId: exam.id,
					userId: peer.id,
					status,
					submissionReason,
					submittedAt,
					startedAt: submittedAt,
					scorePercent: score
				}
			});
			await prisma.examAnswer.create({
				data: { attemptId: attempt.id, questionId: coreQuestion.id, isCorrect }
			});
			return peer;
		};

		for (let i = 0; i < 15; i += 1) {
			await createPeerAttempt({ score: 50, isCorrect: false });
		}
		for (let i = 0; i < 15; i += 1) {
			await createPeerAttempt({ score: 60, isCorrect: true });
		}
		// Excluded from the 30-peer cohort: wrong pathway, wrong level, cancelled, outside active window.
		await createPeerAttempt({ pathwayVolumeId: pathB.id, score: 100, isCorrect: true });
		await createPeerAttempt({ level: 'LEVEL2', pathwayVolumeId: pathA.id, score: 100, isCorrect: true });
		await createPeerAttempt({ score: 100, isCorrect: true, status: 'CANCELLED', submissionReason: 'STUDENT_CANCELLED' });
		await createPeerAttempt({ score: 100, isCorrect: true, submittedAt: old });

		const app = express();
		app.use(express.json());
		app.use('/api/exams', examsRouter(prisma));
		server = await new Promise(resolve => {
			const listening = app.listen(0, () => resolve(listening));
		});
		const token = jwt.sign({ sub: main.id, role: 'STUDENT', level: 'LEVEL3' }, process.env.JWT_SECRET ?? 'dev_secret');
		const res = await fetch(`http://127.0.0.1:${server.address().port}/api/exams/analytics/me`, {
			headers: { Authorization: `Bearer ${token}` }
		});
		const body = await res.json();
		assert.equal(res.status, 200, JSON.stringify(body));
		assert.equal(body.hasData, true, JSON.stringify(body));
		assert.equal(body.completedExams, 1);
		assert.equal(body.peerComparison.insufficientPeerData, false, JSON.stringify(body.peerComparison));
		assert.equal(body.peerComparison.eligiblePeerCount, 30);
		assert.equal(body.peerComparison.level.avgScore, 55);
		assert.equal(body.peerComparison.percentile, 75);
		assert.equal(body.peerComparison.percentileLabel, '75th percentile');
		assert.equal(body.peerComparison.level.eligiblePeerCount, 30);
		assert.equal(body.peerTrend.length, 1);
		assert.equal(body.peerTrend[0].score, 55);

		assert.deepEqual(
			body.volumePerformance.map(volume => [volume.name, volume.isPathway]),
			[[`Core Volume ${stamp}`, false], [`Pathway A ${stamp}`, true]]
		);
		assert.equal(body.volumePerformance.length, 2, 'only subscribed Level III core and selected pathway volumes are returned');
		const coreResult = body.volumePerformance.find(volume => volume.id === coreVolume.id);
		assert.equal(coreResult.answerCount, 1);
		assert.equal(coreResult.status, 'insufficient_data');
		assert.equal(coreResult.percent, null);
		assert.equal(coreResult.peerAnswerCount, 30);
		assert.equal(coreResult.peerPercent, 50);
		assert.equal(coreResult.peerStatus, 'actual');
		const coreModuleResult = coreResult.modules.find(module => module.id === coreModule.id);
		assert.equal(coreModuleResult.status, 'insufficient_data');
		assert.equal(coreModuleResult.percent, null);
		assert.equal(coreModuleResult.availableQuestions, 1);
		assert.equal(coreModuleResult.peerPercent, 50);
		const pathAResult = body.volumePerformance.find(volume => volume.id === pathA.id);
		assert.equal(pathAResult.answerCount, 1);
		assert.equal(pathAResult.status, 'insufficient_data');
		assert.equal(body.level3.pathway.configured, true);
		assert.equal(body.level3.pathway.name, `Pathway A ${stamp}`);
		assert.equal(body.level3.coreVolumes.length, 1);
		assert.equal(body.level3.pathwayVolumes.length, 1);
		assert.equal(body.level3.pathwayVolumes[0].id, pathA.id);
		assert.equal(body.volumePerformance.some(volume => volume.name.includes('Pathway B') || volume.name.includes('Unsubscribed')), false);
	} finally {
		if (server) await new Promise(resolve => server.close(resolve));
		if (ids.examId) await prisma.examAttempt.deleteMany({ where: { examId: ids.examId } }).catch(() => {});
		if (ids.examId) await prisma.exam.deleteMany({ where: { id: ids.examId } }).catch(() => {});
		if (ids.questionIds.length) await prisma.question.deleteMany({ where: { id: { in: ids.questionIds } } }).catch(() => {});
		if (mainUser?.id && ids.courseIds.length) await prisma.enrollment.deleteMany({ where: { userId: mainUser.id } }).catch(() => {});
		if (ids.moduleIds.length) await prisma.module.deleteMany({ where: { id: { in: ids.moduleIds } } }).catch(() => {});
		if (ids.courseIds.length) await prisma.courseVolume.deleteMany({ where: { courseId: { in: ids.courseIds } } }).catch(() => {});
		if (ids.volumeIds.length) await prisma.volume.deleteMany({ where: { id: { in: ids.volumeIds } } }).catch(() => {});
		if (ids.courseIds.length) await prisma.course.deleteMany({ where: { id: { in: ids.courseIds } } }).catch(() => {});
		if (ids.peerUserIds.length) await prisma.user.deleteMany({ where: { id: { in: ids.peerUserIds } } }).catch(() => {});
		if (mainUser?.id) await prisma.user.deleteMany({ where: { id: mainUser.id } }).catch(() => {});
		await prisma.$disconnect();
	}
});

