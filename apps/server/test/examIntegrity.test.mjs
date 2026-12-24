import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import {
	DEFAULT_EXAM_SECURITY_POLICY,
	mergeExamSecurityConfig,
	sanitizeExamPolicy
} from '../src/lib/examSecurityPolicy.js';
import {
	determineIntegrityAction,
	hasActiveSecureExamAttempt,
	sanitizeSecureAttemptForStudent,
	summarizeIntegrity
} from '../src/lib/examIntegrity.js';
import { blockDuringActiveSecureExam } from '../src/middleware/examLockdown.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('default policies cover formal, mock and practice exams with recommended settings', () => {
	for (const category of ['formal', 'mock', 'practice']) {
		const policy = DEFAULT_EXAM_SECURITY_POLICY[category];
		assert.equal(policy.secureExamMode, true);
		assert.equal(policy.requireFullscreen, true);
		assert.equal(policy.detectTabSwitch, true);
		assert.equal(policy.detectFocusLoss, true);
		assert.equal(policy.restrictCopy, true);
		assert.equal(policy.restrictPaste, true);
		assert.equal(policy.restrictLearningMaterials, true);
		assert.equal(policy.restrictSimultaneousAttempts, true);
		assert.equal(policy.maxWarnings, 3);
		assert.equal(policy.autoSubmitOnViolations, false);
		assert.equal(policy.flagRepeatedViolations, true);
		assert.equal(policy.webcamMonitoring, false);
		assert.equal(policy.screenRecording, false);
	}
	assert.equal(DEFAULT_EXAM_SECURITY_POLICY.mock.monitorSessionBreaks, true);
	assert.equal(DEFAULT_EXAM_SECURITY_POLICY.formal.monitorSessionBreaks, true);
	assert.equal(DEFAULT_EXAM_SECURITY_POLICY.practice.monitorSessionBreaks, false);
});

test('policy sanitizer clamps warnings, validates actions and never enables webcam or screen recording', () => {
	const policy = sanitizeExamPolicy({
		maxWarnings: 99,
		actionOnMaxWarnings: 'TERMINATE',
		webcamMonitoring: true,
		screenRecording: true,
		requireFullscreen: false
	});
	assert.equal(policy.maxWarnings, 10);
	assert.equal(policy.actionOnMaxWarnings, 'TERMINATE');
	assert.equal(policy.requireFullscreen, false);
	assert.equal(policy.webcamMonitoring, false);
	assert.equal(policy.screenRecording, false);
	const merged = mergeExamSecurityConfig({ practice: { maxWarnings: 2, secureExamMode: false } });
	assert.equal(merged.practice.maxWarnings, 2);
	assert.equal(merged.practice.secureExamMode, false);
	assert.equal(merged.formal.maxWarnings, 3);
});

test('integrity actions implement warning, final warning, flag, auto-submit and termination policies', () => {
	const warn = { maxWarnings: 3, flagRepeatedViolations: true, actionOnMaxWarnings: 'FLAG_REVIEW' };
	assert.equal(determineIntegrityAction({ warningNumber: 1, policy: warn }), 'WARNING_ONLY');
	assert.equal(determineIntegrityAction({ warningNumber: 2, policy: warn }), 'FINAL_WARNING');
	assert.equal(determineIntegrityAction({ warningNumber: 3, policy: warn }), 'FLAG_FOR_REVIEW');
	assert.equal(determineIntegrityAction({ warningNumber: 3, policy: { ...warn, autoSubmitOnViolations: true } }), 'AUTO_SUBMIT');
	assert.equal(determineIntegrityAction({ warningNumber: 3, policy: { ...warn, actionOnMaxWarnings: 'TERMINATE' } }), 'TERMINATION');
	assert.equal(determineIntegrityAction({ warningNumber: 3, policy: { ...warn, actionOnMaxWarnings: 'WARN_ONLY', flagRepeatedViolations: false } }), 'FINAL_WARNING');
});

test('integrity summary computes counts, away time, technical interruptions and review status', () => {
	const events = [
		{ eventType: 'TAB_SWITCH', classification: 'CONFIRMED_VISIBILITY', durationSec: 12, warningNumber: 1, actionTaken: 'WARNING_ONLY', reviewStatus: 'NOT_REQUIRED' },
		{ eventType: 'FULLSCREEN_EXIT', classification: 'CONFIRMED_VISIBILITY', durationSec: 3, warningNumber: 2, actionTaken: 'FINAL_WARNING', reviewStatus: 'NOT_REQUIRED' },
		{ eventType: 'WINDOW_BLUR', classification: 'POSSIBLE_FOCUS', durationSec: 5, warningNumber: 3, actionTaken: 'FLAG_FOR_REVIEW', reviewStatus: 'PENDING_REVIEW' },
		{ eventType: 'CONNECTIVITY_OFFLINE', classification: 'TECHNICAL', durationSec: 20, warningNumber: null, actionTaken: 'LOGGED', reviewStatus: 'NOT_REQUIRED' }
	];
	const summary = summarizeIntegrity({ integrityWarningCount: 3, integrityFlagged: true }, events, { maxWarnings: 3 });
	assert.equal(summary.warningCount, 3);
	assert.equal(summary.maxWarnings, 3);
	assert.equal(summary.remainingWarnings, 0);
	assert.equal(summary.tabVisibilityChanges, 1);
	assert.equal(summary.fullscreenExits, 1);
	assert.equal(summary.focusLossEvents, 1);
	assert.equal(summary.technicalInterruptions, 1);
	assert.equal(summary.totalTimeAwaySec, 40);
	assert.equal(summary.status, 'FLAGGED');
	assert.equal(summary.statusLabel, 'Flagged for review');
	const reviewed = summarizeIntegrity({ integrityWarningCount: 3, integrityFlagged: true, integrityReviewedAt: new Date() }, events, { maxWarnings: 3 });
	assert.equal(reviewed.status, 'REVIEWED');
	assert.equal(reviewed.flagged, false);
	const clean = summarizeIntegrity({}, [], { maxWarnings: 3 });
	assert.equal(clean.status, 'CLEAN');
	assert.equal(clean.statusLabel, 'No violations detected');
});

test('secure student attempt payload strips correct answers and explanations while preserving question content', () => {
	const attempt = {
		id: 'a1',
		answers: [{
			id: 'ans1',
			isCorrect: true,
			selectedOptionId: 'o1',
			selectedOption: { id: 'o1', text: 'Option A', isCorrect: true },
			question: {
				id: 'q1',
				stem: 'Question stem',
				marks: 2,
				options: [
					{ id: 'o1', text: 'Option A', isCorrect: true },
					{ id: 'o2', text: 'Option B', isCorrect: false }
				],
				workedSolution: 'Solution',
				correctAnswerExplanation: 'Explanation',
				incorrectOptionsExplanation: 'Why not',
				commonMistake: 'Mistake',
				questionGuidelines: 'Guidelines',
				output: 'Output',
				conceptsTested: 'Concepts'
			}
		}]
	};
	const safe = sanitizeSecureAttemptForStudent(attempt);
	assert.equal('isCorrect' in safe.answers[0], false);
	assert.equal('isCorrect' in safe.answers[0].selectedOption, false);
	assert.equal(safe.answers[0].selectedOption.text, 'Option A');
	assert.equal(safe.answers[0].question.stem, 'Question stem');
	assert.equal(safe.answers[0].question.options[0].text, 'Option A');
	assert.equal('isCorrect' in safe.answers[0].question.options[0], false);
	assert.equal(safe.answers[0].question.workedSolution, null);
	assert.equal(safe.answers[0].question.correctAnswerExplanation, null);
	assert.equal(safe.answers[0].question.questionGuidelines, null);
	assert.equal(safe.answers[0].question.output, null);
	// Original is not mutated.
	assert.equal(attempt.answers[0].isCorrect, true);
});

test('server lockdown middleware blocks protected resources during active secure exams and breaks', async () => {
	let mode = 'active';
	const prisma = {
		examAttempt: {
			findFirst: async ({ where }) => {
				if (where.userId === 'student' && where.secureMode === true && mode === 'active') return { id: 'a1', examId: 'e1' };
				return null;
			}
		},
		mockExam: {
			findFirst: async ({ where }) => {
				if (where.userId === 'student' && mode === 'break') return { id: 'm1', breakEndsAt: new Date(Date.now() + 60000) };
				return null;
			}
		}
	};
	const app = express();
	app.get('/protected', (req, _res, next) => { req.user = req.headers['x-role'] ? { id: req.headers['x-user'], role: req.headers['x-role'] } : undefined; next(); }, blockDuringActiveSecureExam(prisma), (_req, res) => res.json({ ok: true }));
	const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
	const base = `http://127.0.0.1:${server.address().port}`;
	try {
		const student = await fetch(`${base}/protected`, { headers: { 'x-user': 'student', 'x-role': 'STUDENT' } });
		assert.equal(student.status, 423);
		assert.equal((await student.json()).code, 'EXAM_LOCKDOWN');
		const admin = await fetch(`${base}/protected`, { headers: { 'x-user': 'admin', 'x-role': 'ADMIN' } });
		assert.equal(admin.status, 200);
		mode = 'break';
		const breakBlocked = await fetch(`${base}/protected`, { headers: { 'x-user': 'student', 'x-role': 'STUDENT' } });
		assert.equal(breakBlocked.status, 423);
		mode = 'none';
		const allowed = await fetch(`${base}/protected`, { headers: { 'x-user': 'student', 'x-role': 'STUDENT' } });
		assert.equal(allowed.status, 200);
	} finally {
		await new Promise(resolve => server.close(resolve));
	}
	assert.equal(await hasActiveSecureExamAttempt(prisma, 'admin'), null);
});

test('backend integrity endpoints, timing fields, migration and resource lockdowns are present', () => {
	const schema = read('../prisma/schema.prisma');
	const migration = read('../prisma/migrations/20261221_exam_integrity/migration.sql');
	const exams = read('../src/routes/exams.js');
	const lifecycle = read('../src/lib/examLifecycle.js');
	const settings = read('../src/routes/settings.js');
	const learning = read('../src/routes/learning.js');
	const formulas = read('../src/routes/formulas.js');
	for (const token of [
		'model ExamIntegrityEvent', 'integrityWarningCount', 'integrityStatus', 'integrityFlagged',
		'integrityReviewedAt', 'integrityReviewedById', 'integrityReviewNotes', 'deadlineAt', 'secureMode',
		'activeSessionId', 'activeSessionSeenAt', 'breakStartedAt', 'breakEndsAt'
	]) {
		assert.ok(schema.includes(token), `schema includes ${token}`);
	}
	for (const token of [
		'ALTER TABLE "ExamAttempt"', 'ADD COLUMN IF NOT EXISTS "deadlineAt"',
		'ADD COLUMN IF NOT EXISTS "secureMode"', 'ADD COLUMN IF NOT EXISTS "breakEndsAt"',
		'CREATE TABLE IF NOT EXISTS "ExamIntegrityEvent"',
		'ExamIntegrityEvent_attemptId_clientEventId_key'
	]) {
		assert.ok(migration.includes(token), `migration includes ${token}`);
	}
	assert.match(exams, /const integrityLimiter = rateLimit\(/);
	assert.match(exams, /router\.post\('\/attempts\/:attemptId\/integrity\/start', requireAuth\(\), integrityLimiter/);
	assert.match(exams, /router\.post\('\/attempts\/:attemptId\/integrity\/heartbeat', requireAuth\(\), integrityLimiter/);
	assert.match(exams, /router\.post\('\/attempts\/:attemptId\/integrity\/events', requireAuth\(\), integrityLimiter/);
	assert.match(exams, /router\.get\('\/attempts\/:attemptId\/integrity', requireAuth\(\), integrityLimiter/);
	assert.match(exams, /router\.patch\('\/attempts\/:attemptId\/integrity\/review', requireAuth\(\), requireRole\('ADMIN'\)/);
	assert.match(exams, /const integrityEventSchema = z\.object\(/);
	assert.match(exams, /const integrityEventsSchema = z\.object\(/);
	assert.match(exams, /clientEventId: z\.string\(\)\.min\(4\)\.max\(180\)/);
	assert.match(exams, /const duplicate = await recordIntegrityEvents\(/);
	assert.match(exams, /finalizeExpiredAttempt/);
	assert.match(lifecycle, /new Date\(now\.getTime\(\) \+ Number\(exam\.timeLimitMinutes \|\| 0\) \* 60 \* 1000\)/);
	assert.match(exams, /const result = await startMockSession\(prisma, \{/);
	assert.match(lifecycle, /sessionMinutes \* 60 \* 1000/);
	assert.match(lifecycle, /breakStartedAt = now/);
	assert.match(lifecycle, /breakEndsAt: new Date\(breakStartedAt\.getTime\(\) \+ breakMinutes \* 60 \* 1000\)/);
	assert.match(exams, /if \(!attempt \|\| attempt\.userId !== req\.user\.id\) return res\.status\(404\)[\s\S]*?if \(attempt\.status !== 'IN_PROGRESS'\)[\s\S]*?ATTEMPT_EXPIRED/);
	assert.match(exams, /sanitizeSecureAttemptForStudent/);
	assert.match(exams, /if \(attempt\.secureMode\) \{[\s\S]*?isCorrect: _hiddenCorrect/);
	assert.match(exams, /integrityReviewNotes/);
	assert.doesNotMatch(exams, /scorePercent[\s\S]{0,80}integrity\/review/);
	assert.match(settings, /EXAM_SECURITY_SETTING_KEY/);
	assert.match(settings, /mergeExamSecurityConfig/);
	for (const resource of [learning, formulas]) {
		assert.match(resource, /blockDuringActiveSecureExam\(prisma\)/);
	}
});
