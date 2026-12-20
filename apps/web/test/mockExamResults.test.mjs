import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	calculateMarksScorePercent,
	canShowWholeExamResults,
	combineExamMetrics,
	combinePerformanceTrees,
	deriveMockOverallScore,
	formatScoreValue,
	getMockExamCardIdentity,
	getMockSessionAttempt,
	getSubmittedAttemptId,
	getWholeExamResultsPath,
	isSingleSessionMock,
	formatCfaLevelLabel,
	resolveMockExamScores,
	summarizeExamAnswers
} from '../src/lib/mockExamResults.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

function mockWithAttempts(overrides = {}) {
	return {
		id: 'mock-1',
		status: 'COMPLETED',
		session1ExamId: 'exam-1',
		session2ExamId: 'exam-2',
		breakMinutes: 30,
		session1Score: 60,
		session2Score: 70,
		totalScore: 65,
		session1Exam: { attempts: [{ id: 'attempt-1', status: 'SUBMITTED', scorePercent: 60 }] },
		session2Exam: { attempts: [{ id: 'attempt-2', status: 'SUBMITTED', scorePercent: 70 }] },
		...overrides
	};
}

test('whole exam eligibility covers completed multi-session mocks and preserves penalties', () => {
	assert.equal(canShowWholeExamResults(mockWithAttempts()), true);
	assert.equal(canShowWholeExamResults(mockWithAttempts({
		session2Exam: { attempts: [] },
		session2ExamId: 'exam-2',
		session2Score: 0
	})), true);
	assert.equal(canShowWholeExamResults(mockWithAttempts({ status: 'SESSION1' })), false);
	assert.equal(canShowWholeExamResults(mockWithAttempts({ status: 'SESSION2' })), false);
	assert.equal(canShowWholeExamResults(mockWithAttempts({ status: 'CANCELLED' })), false);
	assert.equal(canShowWholeExamResults(mockWithAttempts({
		session2ExamId: null,
		session2Exam: null,
		breakMinutes: 0,
		session2Score: null,
		totalScore: 60
	})), false);
	assert.equal(canShowWholeExamResults({ status: 'COMPLETED', session2ExamId: 'exam-2', session1Exam: { attempts: [] }, session2Exam: { attempts: [] } }), false);
});

test('single-session and whole-results path helpers use actual mock identifiers', () => {
	assert.equal(isSingleSessionMock({ session2ExamId: null, breakMinutes: 0 }), true);
	assert.equal(isSingleSessionMock({ session2ExamId: null, breakMinutes: null }), true);
	assert.equal(isSingleSessionMock({ session2ExamId: 'exam-2', breakMinutes: 30 }), false);
	assert.equal(getWholeExamResultsPath('cmxp2rqge1lkyhzixuoz8xg6v'), '/student/mock-exams/cmxp2rqge1lkyhzixuoz8xg6v/results');
	assert.equal(getMockSessionAttempt(mockWithAttempts(), 2).id, 'attempt-2');
	assert.equal(getSubmittedAttemptId(mockWithAttempts({ session1Exam: { attempts: [{ id: 'a1', status: 'IN_PROGRESS' }] } }), 1), null);
});

test('scores use stored authoritative totals, with existing mock scoring fallback only when absent', () => {
	const authoritative = resolveMockExamScores(mockWithAttempts());
	assert.equal(authoritative.session1Score, 60);
	assert.equal(authoritative.session2Score, 70);
	assert.equal(authoritative.totalScore, 65);
	assert.equal(authoritative.hasStoredTotal, true);

	// Existing MockExam.complete-session rule: average session percentages, round to 1 decimal.
	assert.equal(deriveMockOverallScore(54.2, 65.8), 60);
	assert.equal(deriveMockOverallScore(22.5, 0), 11.3);
	assert.equal(deriveMockOverallScore(7.4, 7.3), 7.4);
	assert.equal(deriveMockOverallScore(null, 0), 0);

	const fallbackFromAttempts = resolveMockExamScores(mockWithAttempts({
		session1Score: null,
		session2Score: null,
		totalScore: null,
		session1Exam: { attempts: [{ id: 'a1', status: 'SUBMITTED', scorePercent: 54.2 }] },
		session2Exam: { attempts: [{ id: 'a2', status: 'SUBMITTED', scorePercent: 65.8 }] }
	}));
	assert.equal(fallbackFromAttempts.session1Score, 54.2);
	assert.equal(fallbackFromAttempts.session2Score, 65.8);
	assert.equal(fallbackFromAttempts.totalScore, 60);

	const missedSecond = resolveMockExamScores(mockWithAttempts({
		session1Score: 22.5,
		session2Score: 0,
		totalScore: 11.3,
		session2Exam: { attempts: [] }
	}));
	assert.equal(missedSecond.session2Score, 0);
	assert.equal(missedSecond.totalScore, 11.3);
});

test('stored mock scores stay authoritative when latest attempt marking differs', () => {
	const staleStored = resolveMockExamScores(mockWithAttempts({
		session1Score: 5,
		session2Score: 17.5,
		totalScore: 11.3,
		session1Exam: { attempts: [{ id: 'a1', status: 'SUBMITTED', scorePercent: 54.2 }] },
		session2Exam: { attempts: [{ id: 'a2', status: 'SUBMITTED', scorePercent: 65.8 }] }
	}));
	assert.deepEqual(
		{ s1: staleStored.session1Score, s2: staleStored.session2Score, total: staleStored.totalScore },
		{ s1: 5, s2: 17.5, total: 11.3 }
	);
});

test('answer metrics preserve exclusions, constructed marking and pending state', () => {
	const answers = [
		{ id: 'a1', isCorrect: true, selectedOptionId: 'o1', question: { type: 'MCQ', marks: 2 } },
		{ id: 'a2', isCorrect: false, selectedOptionId: 'o2', question: { type: 'MCQ', marks: 2 } },
		{ id: 'a3', isCorrect: false, selectedOptionId: null, question: { type: 'MCQ', marks: 1 } },
		{ id: 'a4', marksAwarded: 4, question: { type: 'CONSTRUCTED_RESPONSE', marks: 6 } },
		{ id: 'a5', marksAwarded: 6, question: { type: 'CONSTRUCTED_RESPONSE', marks: 6 } },
		{ id: 'a6', marksAwarded: null, question: { type: 'CONSTRUCTED_RESPONSE', marks: 4 } },
		{ id: 'a7', marksAwarded: null, excludedFromMarking: true, isCorrect: true, question: { type: 'MCQ', marks: 10 } }
	];
	const metrics = summarizeExamAnswers(answers);
	assert.equal(metrics.totalQuestions, 7);
	assert.equal(metrics.scoredQuestions, 6);
	assert.equal(metrics.excludedQuestions, 1);
	assert.equal(metrics.objectiveCorrect, 1);
	assert.equal(metrics.objectiveIncorrect, 2);
	assert.equal(metrics.objectiveUnanswered, 1);
	assert.equal(metrics.constructedMarked, 2);
	assert.equal(metrics.constructedFullyCorrect, 1);
	assert.equal(metrics.pendingConstructed, 1);
	assert.equal(metrics.hasPendingMarks, true);
	assert.equal(metrics.earnedMarks, 2 + 4 + 6);
	assert.equal(metrics.availableMarks, 2 + 2 + 1 + 6 + 6 + 4);
	assert.equal(calculateMarksScorePercent(metrics.earnedMarks, metrics.availableMarks), 57.1);
});

test('combined metrics sum both sessions and do not treat pending constructed marks as zero', () => {
	const combined = combineExamMetrics([
		{
			answers: [
				{ id: 'a1', isCorrect: true, selectedOptionId: 'o1', question: { type: 'MCQ', marks: 2 } },
				{ id: 'a2', marksAwarded: 5, question: { type: 'CONSTRUCTED_RESPONSE', marks: 5 } }
			]
		},
		{
			answers: [
				{ id: 'b1', isCorrect: false, selectedOptionId: 'o2', question: { type: 'MCQ', marks: 3 } },
				{ id: 'b2', marksAwarded: null, question: { type: 'CONSTRUCTED_RESPONSE', marks: 4 } }
			]
		}
	]);
	assert.equal(combined.sessionCount, 2);
	assert.equal(combined.totalQuestions, 4);
	assert.equal(combined.earnedMarks, 7);
	assert.equal(combined.availableMarks, 14);
	assert.equal(combined.pendingConstructed, 1);
	assert.equal(combined.hasPendingMarks, true);
	assert.equal(combined.objectiveCorrect, 1);
	assert.equal(combined.objectiveIncorrect, 1);
});

test('combined performance breakdown merges the same academic IDs across sessions by marks', () => {
	const tree1 = [
		{
			id: 'vol-1',
			name: 'Asset Allocation',
			correct: 10,
			total: 20,
			percent: 50,
			modules: [
				{
					id: 'mod-1',
					name: 'Capital Market Expectations',
					correct: 10,
					total: 20,
					percent: 50,
					topics: [
						{
							id: 'topic-1',
							name: 'Forecasting Returns',
							correct: 10,
							total: 20,
							percent: 50,
							concepts: [
								{ id: 'concept-1', name: 'Building Blocks', correct: 4, total: 10, percent: 40 }
							]
						}
					]
				}
			]
		},
		{
			id: 'vol-2',
			name: 'Portfolio Construction',
			correct: 5,
			total: 10,
			percent: 50,
			modules: []
		}
	];
	const tree2 = [
		{
			id: 'vol-1',
			name: 'Asset Allocation',
			correct: 15,
			total: 20,
			percent: 75,
			modules: [
				{
					id: 'mod-1',
					name: 'Capital Market Expectations',
					correct: 15,
					total: 20,
					percent: 75,
					topics: [
						{
							id: 'topic-1',
							name: 'Forecasting Returns',
							correct: 15,
							total: 20,
							percent: 75,
							concepts: [
								{ id: 'concept-1', name: 'Building Blocks', correct: 6, total: 10, percent: 60 }
							]
						}
					]
				}
			]
		},
		{
			id: 'vol-3',
			name: 'Ethics',
			correct: 6,
			total: 8,
			percent: 75,
			modules: []
		}
	];
	const combined = combinePerformanceTrees([tree1, tree2]);
	assert.equal(combined.length, 3);
	assert.deepEqual(
		{ id: combined[0].id, correct: combined[0].correct, total: combined[0].total, percent: combined[0].percent },
		{ id: 'vol-1', correct: 25, total: 40, percent: 63 }
	);
	assert.equal(combined[0].modules[0].correct, 25);
	assert.equal(combined[0].modules[0].percent, 63);
	assert.equal(combined[0].modules[0].topics[0].correct, 25);
	assert.equal(combined[0].modules[0].topics[0].percent, 63);
	assert.equal(combined[0].modules[0].topics[0].concepts[0].correct, 10);
	assert.equal(combined[0].modules[0].topics[0].concepts[0].total, 20);
	assert.equal(combined[0].modules[0].topics[0].concepts[0].percent, 50);
	assert.equal(combined[1].id, 'vol-2');
	assert.equal(combined[2].id, 'vol-3');
	assert.deepEqual(combinePerformanceTrees([]), []);
});

test('score formatting matches displayed mock card values including decimals', () => {
	assert.equal(formatScoreValue(60), '60');
	assert.equal(formatScoreValue(60.0), '60');
	assert.equal(formatScoreValue(17.5), '17.5');
	assert.equal(formatScoreValue(11.3), '11.3');
	assert.equal(formatScoreValue(null), '—');
});

test('mock cards and the combined route expose Full Exam Results consistently', () => {
	const standard = read('../src/pages/student/StudentMockExams.jsx');
	const milven = read('../src/pages/student/StudentMilvenMocks.jsx');
	const scoreGrid = read('../src/components/exam/MockExamScoreGrid.jsx');
	const mockCss = read('../src/pages/student/mock-exams.css');
	const app = read('../src/App.jsx');
	const layout = read('../src/pages/student/StudentLayout.jsx');

	for (const source of [standard, milven]) {
		assert.match(source, /MockExamScoreGrid/);
		assert.match(source, /mock-exam-card/);
	}
	for (const required of [
		/canShowWholeExamResults/,
		/resolveMockExamScores/,
		/Full Exam Results/,
		/ChartColumnIncreasing/,
		/getWholeExamResultsPath/
	]) {
		assert.match(scoreGrid, required);
	}
	assert.doesNotMatch(scoreGrid, /Whole Exam Results/);
	assert.match(mockCss, /\.mock-score-btn--whole\.ant-btn\s*\{[^}]*background:\s*#102540/s);
	assert.match(standard, /isSingleSessionMock/);
	assert.match(app, /<Route path="mock-exams\/:mockExamId\/results" element=\{<WholeExamResult \/>\} \/>/);
	assert.match(layout, /mock-exams/);
});

test('mock card identity removes redundant raw level labels', () => {
	assert.equal(formatCfaLevelLabel('LEVEL1'), 'Level I');
	assert.equal(formatCfaLevelLabel('LEVEL2'), 'Level II');
	assert.equal(formatCfaLevelLabel('LEVEL3'), 'Level III');
	assert.deepEqual(
		getMockExamCardIdentity({ title: null, course: { name: 'CFA Level III', level: 'LEVEL3' } }),
		{ title: 'CFA Level III', metaPrefix: '' }
	);
	assert.deepEqual(
		getMockExamCardIdentity({ title: 'June 2027', course: { name: 'CFA Level III', level: 'LEVEL3' } }),
		{ title: 'June 2027', metaPrefix: 'CFA Level III' }
	);
	assert.deepEqual(
		getMockExamCardIdentity({ title: 'Custom Mock', course: { name: 'Fixed Income', level: 'LEVEL3' } }),
		{ title: 'Custom Mock', metaPrefix: 'Fixed Income' }
	);
});
