import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { examsRouter } from '../src/routes/exams.js';

const enabled = Boolean(process.env.DATABASE_URL);

function signToken(user) {
	return jwt.sign({ sub: user.id, role: user.role, level: user.level }, process.env.JWT_SECRET ?? 'dev_secret');
}

test('answer save and submit work for an exam attempt without an active subscription', { skip: !enabled }, async () => {
	const prisma = new PrismaClient();
	let server;
	let examId;
	let attemptId;
	let ownerId;
	let otherId;
	try {
		const question = await prisma.question.findFirst({
			where: { type: 'MCQ', options: { some: {} } },
			include: { options: { orderBy: { position: 'asc' } } }
		});
		if (!question?.options?.length) return;

		const stamp = Date.now();
		const owner = await prisma.user.create({
			data: {
				email: `exam-answer-owner-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: 'STUDENT',
				level: question.level
			}
		});
		ownerId = owner.id;
		const other = await prisma.user.create({
			data: {
				email: `exam-answer-other-${stamp}@example.test`,
				passwordHash: 'not-a-real-password',
				role: 'STUDENT',
				level: question.level
			}
		});
		otherId = other.id;

		assert.equal(await prisma.subscription.count({ where: { userId: owner.id } }), 0);

		const exam = await prisma.exam.create({
			data: {
				name: `Exam Answer Save ${stamp}`,
				level: question.level,
				timeLimitMinutes: 30,
				active: true,
				createdById: owner.id
			}
		});
		examId = exam.id;

		const attempt = await prisma.examAttempt.create({
			data: {
				examId: exam.id,
				userId: owner.id,
				status: 'IN_PROGRESS',
				timeRemainingSec: 1800
			}
		});
		attemptId = attempt.id;

		const app = express();
		app.use(express.json());
		app.use('/api/exams', examsRouter(prisma));
		server = await new Promise((resolve) => {
			const listening = app.listen(0, () => resolve(listening));
		});
		const base = `http://127.0.0.1:${server.address().port}/api/exams`;

		const saveRes = await fetch(`${base}/attempts/${attempt.id}/answers`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${signToken(owner)}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				questionId: question.id,
				selectedOptionId: question.options[0].id
			})
		});
		const saveBody = await saveRes.text();
		assert.equal(saveRes.status, 200, saveBody);

		const saved = await prisma.examAnswer.findUnique({
			where: { attemptId_questionId: { attemptId: attempt.id, questionId: question.id } }
		});
		assert.equal(saved?.selectedOptionId, question.options[0].id);

		const foreignRes = await fetch(`${base}/attempts/${attempt.id}/answers`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${signToken(other)}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				questionId: question.id,
				selectedOptionId: question.options[0].id
			})
		});
		assert.equal(foreignRes.status, 404);

		const submitRes = await fetch(`${base}/attempts/${attempt.id}/submit`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${signToken(owner)}` }
		});
		const submitBody = await submitRes.text();
		assert.equal(submitRes.status, 200, submitBody);
	} finally {
		if (server) await new Promise((resolve) => server.close(resolve));
		if (attemptId) await prisma.examAnswer.deleteMany({ where: { attemptId } }).catch(() => {});
		if (attemptId) await prisma.examAttempt.deleteMany({ where: { id: attemptId } }).catch(() => {});
		if (examId) await prisma.examQuestion.deleteMany({ where: { examId } }).catch(() => {});
		if (examId) await prisma.exam.deleteMany({ where: { id: examId } }).catch(() => {});
		if (ownerId) await prisma.user.deleteMany({ where: { id: ownerId } }).catch(() => {});
		if (otherId) await prisma.user.deleteMany({ where: { id: otherId } }).catch(() => {});
		await prisma.$disconnect();
	}
});
