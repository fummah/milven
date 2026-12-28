import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildCompletedExamEntries,
	buildPeerComparison,
	computeLevel3Analytics,
	computeMilestones,
	computeReadiness,
	isEligibleCompletedAttempt,
	summarizeAnswers
} from '../src/lib/studentAnalytics.js';

function makeAttempt({
	id,
	examId = `exam-${id}`,
	status = 'SUBMITTED',
	submissionReason = 'STUDENT_SUBMITTED',
	scorePercent = 70,
	submittedAt = '2026-12-20T10:00:00.000Z',
	answered = 5,
	allocated = 5,
	examType = 'PRACTICE',
	answers = null
} = {}) {
	const answerRows = answers || Array.from({ length: allocated }, (_, index) => (
		index < answered
			? { questionId: `${id}-q${index}`, isCorrect: true, question: { id: `${id}-q${index}`, type: 'MCQ', marks: 1 } }
			: { questionId: `${id}-q${index}`, isCorrect: null, question: { id: `${id}-q${index}`, type: 'MCQ', marks: 1 } }
	));
	return {
		id,
		examId,
		status,
		submissionReason,
		scorePercent,
		submittedAt,
		startedAt: submittedAt,
		exam: { id: examId, name: `Exam ${id}`, type: examType },
		answers: answerRows
	};
}

test('eligible examination counting excludes cancelled, empty, expired-unattempted and low-participation attempts', () => {
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'ok' })), true);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'cancelled', status: 'CANCELLED' })), false);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'abandoned', answered: 1, allocated: 10 })), false);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'expired-empty', status: 'EXPIRED', answered: 0, allocated: 10 })), false);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'expired-valid', status: 'EXPIRED', answered: 8, allocated: 10, submissionReason: 'TIME_EXPIRED' })), true);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'closed', status: 'CLOSED' })), false);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'terminated', status: 'TERMINATED' })), false);
	assert.equal(isEligibleCompletedAttempt(makeAttempt({ id: 'no-answers', answered: 0, allocated: 10 })), false);
});

test('a two-session mock is counted as one completed examination and individual sessions do not double-count', () => {
	const mock = {
		id: 'mock-1',
		title: 'Level I Mock',
		session1ExamId: 'mock-s1',
		session2ExamId: 'mock-s2',
		isScheduled: false
	};
	const attempts = [
		makeAttempt({ id: 's1', examId: 'mock-s1', scorePercent: 50, submittedAt: '2026-12-20T10:00:00.000Z', examType: 'MOCK' }),
		makeAttempt({ id: 's2', examId: 'mock-s2', scorePercent: 70, submittedAt: '2026-12-20T13:00:00.000Z', examType: 'MOCK' }),
		makeAttempt({ id: 'practice-1', examId: 'practice-1', scorePercent: 65, examType: 'PRACTICE' })
	];
	const { entries } = buildCompletedExamEntries(attempts, [mock]);
	assert.equal(entries.length, 2, 'two sessions collapse into one mock entry plus one practice exam');
	assert.equal(entries.filter(entry => entry.isMock).length, 1);
	const mockEntry = entries.find(entry => entry.isMock);
	assert.equal(mockEntry.score, 60);
	assert.equal(mockEntry.sessionScores[0], 50);
	assert.equal(mockEntry.sessionScores[1], 70);
	assert.equal(mockEntry.mockSource, 'student_generated_mock');

	const session1Only = buildCompletedExamEntries([attempts[0]], [mock]).entries;
	assert.equal(session1Only.length, 0, 'an incomplete two-session mock is not counted as a full completed mock');
	const scheduled = buildCompletedExamEntries(attempts, [{ ...mock, isScheduled: true }]).entries;
	assert.equal(scheduled.find(entry => entry.isMock).mockSource, 'milven_scheduled_mock');
	assert.equal(scheduled.find(entry => entry.isMock).sourceType, 'milven_mock');
	assert.equal(scheduled.find(entry => entry.isMock).sessionCount, 2);
	assert.equal(entries.find(entry => !entry.isMock).sourceType, 'practice');

	const courseAttempt = makeAttempt({ id: 'course-1', examId: 'course-1', examType: 'COURSE' });
	const courseEntry = buildCompletedExamEntries([courseAttempt], []).entries[0];
	assert.equal(courseEntry.sourceType, 'milven_course_exam');
});

test('readiness is documented, bounded and requires sufficient answered history', () => {
	const entries = [
		{ score: 50 },
		{ score: 70, isMock: true },
		{ score: 80, isMock: true }
	];
	const summary = summarizeAnswers(Array.from({ length: 10 }, (_, index) => ({
		isCorrect: index < 6,
		question: { type: 'MCQ', marks: 1, moduleId: 'm' }
	})));
	const readiness = computeReadiness({ entries, summary });
	assert.equal(readiness.available, true);
	assert.ok(readiness.score >= 0 && readiness.score <= 100);
	assert.match(readiness.formula, /40% mock examination average/);
	assert.match(readiness.formula, /35% question accuracy/);
	assert.match(readiness.formula, /25% recent examination average/);
	assert.match(readiness.limitations, /not a pass probability or guarantee/);

	const insufficient = computeReadiness({ entries, summary: summarizeAnswers([{ isCorrect: true, question: { type: 'MCQ', marks: 1 } }]) });
	assert.equal(insufficient.available, false);
	assert.equal(insufficient.score, null);

	const noMock = computeReadiness({ entries: [{ score: 80, isMock: false }], summary });
	assert.equal(noMock.available, true);
	assert.deepEqual(noMock.components.map(component => component.key), ['questionAccuracy', 'recentExamAverage']);
	const weightTotal = noMock.components.reduce((sum, component) => sum + component.normalizedWeight, 0);
	assert.ok(Math.abs(weightTotal - 100) < 0.2, 'remaining weights renormalise after removing missing components');
});

test('quality milestones do not praise volume when performance is low or declining', () => {
	const volume = [];
	const lowEntries = Array.from({ length: 13 }, (_, index) => ({ score: 24, isMock: false, kind: 'practice' }));
	const lowMilestones = computeMilestones({
		entries: lowEntries,
		summary: { answeredQuestions: 100 },
		volumePerformance: volume,
		targetScore: 70
	});
	assert.notEqual(lowMilestones.status, 'achieved');
	assert.equal(lowMilestones.status, 'needs_attention');
	assert.doesNotMatch(`${lowMilestones.title} ${lowMilestones.message} ${lowMilestones.encouragement.title}`, /Target exceeded|Milestone Achieved|right track/i);

	const decliningEntries = [
		{ score: 80 }, { score: 78 }, { score: 76 },
		{ score: 55 }, { score: 50 }, { score: 45 }
	];
	const declining = computeMilestones({ entries: decliningEntries, summary: { answeredQuestions: 100 }, volumePerformance: volume, targetScore: 70 });
	assert.equal(declining.declining, true);
	assert.equal(declining.status, 'needs_attention');

	const qualityMocks = [62, 68, 75].map((score, index) => ({ score, isMock: true, kind: 'mock', index }));
	const achieved = computeMilestones({ entries: qualityMocks, summary: { answeredQuestions: 100 }, volumePerformance: volume, targetScore: 70 });
	assert.equal(achieved.status, 'achieved');
	assert.match(achieved.message, /60%\+ in 3 eligible mock exams/);

	const empty = computeMilestones({ entries: [], summary: { answeredQuestions: 0 }, volumePerformance: volume, targetScore: 70 });
	assert.equal(empty.status, 'in_progress');
	assert.equal(empty.title, 'Start your performance history');
});

test('peer percentile is hidden below 30 eligible peers and handles ties correctly at exactly 30 peers', () => {
	const makePeer = (averageScore) => ({
		averageScore,
		completedExams: 2,
		answeredQuestions: 20,
		mockAverage: averageScore,
		accuracy: averageScore,
		entries: [{ date: '2026-12-20T10:00:00.000Z', score: averageScore, label: 'Exam 1' }],
		answers: []
	});
	const userEntries = [{ date: '2026-12-20T10:00:00.000Z', score: 60, label: 'Exam 1' }];
	const twentyNine = Array.from({ length: 29 }, () => makePeer(50));
	const insufficient = buildPeerComparison({
		currentUser: { level: 'LEVEL1', pathwayVolumeId: null },
		userEntries,
		activePeers: twentyNine,
		effectiveLevel: 'LEVEL1',
		totalAnswered: 20,
		windowDays: 180
	});
	assert.equal(insufficient.eligiblePeerCount, 29);
	assert.equal(insufficient.insufficientPeerData, true);
	assert.equal(insufficient.percentile, null);
	assert.equal(insufficient.percentileLabel, null);
	assert.equal(insufficient.message, 'Insufficient peer data for a reliable comparison.');

	const thirty = [
		...Array.from({ length: 15 }, () => makePeer(50)),
		...Array.from({ length: 15 }, () => makePeer(60))
	];
	const tied = buildPeerComparison({
		currentUser: { level: 'LEVEL1', pathwayVolumeId: null },
		userEntries,
		activePeers: thirty,
		effectiveLevel: 'LEVEL1',
		totalAnswered: 20,
		windowDays: 180
	});
	assert.equal(tied.eligiblePeerCount, 30);
	assert.equal(tied.insufficientPeerData, false);
	// 15 peers strictly below (50), 15 tied (60): mid-rank = (15 + 7.5) / 30 = 75th percentile.
	assert.equal(tied.percentile, 75);
	assert.equal(tied.percentileLabel, '75th percentile');
	assert.equal(tied.level.avgScore, 55);
});

test('peer comparison above average never produces a contradictory low top-percentile label', () => {
	const peers = Array.from({ length: 30 }, () => ({
		averageScore: 40,
		completedExams: 1,
		answeredQuestions: 10,
		mockAverage: 40,
		accuracy: 40,
		entries: [{ date: '2026-12-20T10:00:00.000Z', score: 40, label: 'Exam 1' }],
		answers: []
	}));
	const result = buildPeerComparison({
		currentUser: { level: 'LEVEL1', pathwayVolumeId: null },
		userEntries: [{ date: '2026-12-20T10:00:00.000Z', score: 65, label: 'Exam 1' }],
		activePeers: peers,
		effectiveLevel: 'LEVEL1',
		totalAnswered: 10,
		windowDays: 180
	});
	assert.equal(result.percentile, 100);
	assert.equal(result.percentileLabel, '100th percentile');
	assert.equal(result.insufficientPeerData, false);
});

test('a student below the peer average is never presented in a top-half percentile even with skew', () => {
	const peers = [
		...Array.from({ length: 29 }, () => ({
			averageScore: 0,
			completedExams: 1,
			answeredQuestions: 10,
			mockAverage: 0,
			accuracy: 0,
			entries: [{ date: '2026-12-20T10:00:00.000Z', score: 0, label: 'Exam 1' }],
			answers: []
		})),
		{
			averageScore: 100,
			completedExams: 1,
			answeredQuestions: 10,
			mockAverage: 100,
			accuracy: 100,
			entries: [{ date: '2026-12-20T10:00:00.000Z', score: 100, label: 'Exam 1' }],
			answers: []
		}
	];
	const result = buildPeerComparison({
		currentUser: { level: 'LEVEL1', pathwayVolumeId: null },
		userEntries: [{ date: '2026-12-20T10:00:00.000Z', score: 2, label: 'Exam 1' }],
		activePeers: peers,
		effectiveLevel: 'LEVEL1',
		totalAnswered: 10,
		windowDays: 180
	});
	assert.equal(result.level.avgScore > 2, true);
	assert.ok(result.percentile <= 49, `below-average percentile must not be top-half, got ${result.percentile}`);
});

test('Level III analytics separates item sets and constructed responses and does not count ungraded essays as zero', () => {
	const answers = [
		...Array.from({ length: 10 }, (_, index) => ({
			isCorrect: index < 7,
			question: { type: 'VIGNETTE_MCQ', marks: 3, moduleId: 'm-item' }
		})),
		{ marksAwarded: 6, textAnswer: 'Graded essay', question: { type: 'CONSTRUCTED_RESPONSE', marks: 10, moduleId: 'm-essay' } },
		{ marksAwarded: null, textAnswer: 'Ungraded essay still awaiting marking', question: { type: 'CONSTRUCTED_RESPONSE', marks: 10, moduleId: 'm-essay' } }
	];
	const volumes = [
		{ id: 'core-volume', name: 'Core Volume', isPathway: false, modules: [] },
		{ id: 'pathway-volume', name: 'Private Markets Pathway', isPathway: true, modules: [] }
	];
	const level3 = computeLevel3Analytics(
		answers,
		[{ score: 62, isMock: false }],
		{ level: 'LEVEL3', pathwayVolumeId: 'pathway-volume' },
		volumes,
		70
	);
	assert.equal(level3.itemSet.percent, 70);
	assert.equal(level3.constructedResponse.earned, 6);
	assert.equal(level3.constructedResponse.total, 10, 'pending essay is excluded rather than treated as 10 available points with zero earned');
	assert.equal(level3.constructedResponse.percent, 60);
	assert.equal(level3.constructedResponse.pendingCount, 1);
	assert.equal(level3.pathway.configured, true);
	assert.equal(level3.pathway.name, 'Private Markets Pathway');
	assert.equal(level3.coreVolumes.length, 1);
	assert.equal(level3.pathwayVolumes.length, 1);

	const noPathway = computeLevel3Analytics(
		answers,
		[{ score: 62, isMock: false }],
		{ level: 'LEVEL3', pathwayVolumeId: null },
		volumes,
		70
	);
	assert.equal(noPathway.pathway.configured, false);
	assert.equal(noPathway.pathwayVolumes.length, 0, 'unselected pathway volumes are not included');
});
