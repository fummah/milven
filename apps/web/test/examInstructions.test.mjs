import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	buildConfiguredSummary,
	buildSessionQuestionDistribution,
	buildSessionSummaries,
	countAnswerItemSets,
	countItemSets,
	deriveMarkStats,
	getExamConditionBullets,
	getGeneralFormatInfo
} from '../src/components/exam/examInstructions.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const component = read('../src/components/exam/ExamInstructions.jsx');
const css = read('../src/components/exam/exam-instructions.css');
const examTake = read('../src/pages/ExamTake.jsx');

function makeExamQuestions(caseStudies, questionsPerCase = 3, marks = 4) {
	const rows = [];
	for (let group = 1; group <= caseStudies; group += 1) {
		for (let question = 1; question <= questionsPerCase; question += 1) {
			rows.push({
				questionId: `q-${group}-${question}`,
				question: {
					id: `q-${group}-${question}`,
					parentId: `case-${group}`,
					type: question === 3 && group === 1 ? 'CONSTRUCTED_RESPONSE' : 'MCQ',
					marks
				}
			});
		}
	}
	return rows;
}

function makeAnswers(caseStudies, questionsPerCase = 3, marks = 4) {
	return makeExamQuestions(caseStudies, questionsPerCase, marks).map((entry, index) => ({
		id: `answer-${index}`,
		questionId: entry.questionId,
		question: entry.question
	}));
}

test('instruction data helpers derive item-set counts and marks from real exam payloads', () => {
	const rows = [
		...makeExamQuestions(2),
		{ questionId: 'standalone-1', question: { id: 'standalone-1', parentId: null, marks: 2 } },
		// Legacy mocks can include the parent question row as well as its children.
		{ questionId: 'case-parent', question: { id: 'case-parent', parentId: null, marks: 0 } }
	];
	assert.equal(countItemSets(rows), 4);
	assert.equal(countAnswerItemSets(makeAnswers(3)), 3);
	const stats = deriveMarkStats(makeAnswers(2));
	assert.deepEqual(stats, { totalMarks: 24, itemCount: 2, pointsPerItem: 12, questionCount: 6 });
});

test('session summaries use configured counts, marks, times and statuses without hardcoded mock values', () => {
	const mock = {
		id: 'mock-1',
		status: 'SESSION1',
		session1Minutes: 132,
		session2Minutes: 132,
		breakMinutes: 30,
		course: { name: 'CFA III', level: 'LEVEL3', examConditions: 'Configured conditions.' },
		session1Exam: {
			examQuestions: makeExamQuestions(6),
			attempts: [{ id: 'attempt-1', status: 'IN_PROGRESS' }]
		},
		session2Exam: {
			examQuestions: makeExamQuestions(5),
			attempts: []
		}
	};
	const attempt = { status: 'IN_PROGRESS', answers: makeAnswers(6) };
	const sessions = buildSessionSummaries({ mock, level: 'LEVEL3', currentSession: 1, attempt });
	assert.equal(sessions.length, 2);
	assert.equal(sessions[0].count, 6);
	assert.equal(sessions[0].countLabel, 'Case studies');
	assert.equal(sessions[0].pointsPerItem, 12);
	assert.equal(sessions[0].totalMarks, 72);
	assert.equal(sessions[0].minutes, 132);
	assert.equal(sessions[0].status, 'In progress');
	assert.equal(sessions[0].isCurrent, true);
	assert.equal(sessions[1].count, 5);
	assert.equal(sessions[1].pointsPerItem, 12);
	assert.equal(sessions[1].totalMarks, 60);
	assert.equal(sessions[1].status, 'Upcoming');
	assert.equal(sessions[1].isCurrent, false);
	assert.match(buildConfiguredSummary(sessions, 'LEVEL3'), /6 case studies in Session 1.*5 case studies in Session 2/);
});

test('single-session examinations render only one session and no break warning', () => {
	const mock = {
		id: 'single-1',
		status: 'SESSION1',
		session1Minutes: 100,
		session2Minutes: 0,
		session1Exam: { examQuestions: makeExamQuestions(2, 4, 2), attempts: [{ status: 'IN_PROGRESS' }] }
	};
	const sessions = buildSessionSummaries({
		mock,
		level: 'LEVEL2',
		currentSession: 1,
		attempt: { status: 'IN_PROGRESS', answers: makeAnswers(2, 4, 2) }
	});
	assert.equal(sessions.length, 1);
	assert.equal(sessions[0].count, 2);
	assert.equal(sessions[0].countLabel, 'Item sets');
	assert.equal(sessions[0].pointsPerItem, 8);
	assert.equal(sessions[0].minutes, 100);
	assert.match(buildConfiguredSummary(sessions, 'LEVEL2'), /^This examination: 2 item sets · 100 min\.$/);
});

test('configured Level I summary preserves total questions, session counts and timing', () => {
	const build = makeExamQuestions(2, 2, 1);
	const mock = {
		status: 'SESSION1',
		session1Minutes: 135,
		session2Minutes: 135,
		session1Exam: { examQuestions: build.slice(0, 2), attempts: [{ status: 'IN_PROGRESS' }] },
		session2Exam: { examQuestions: build }
	};
	const sessions = buildSessionSummaries({
		mock,
		level: 'LEVEL1',
		currentSession: 1,
		attempt: { status: 'IN_PROGRESS', answers: makeAnswers(1, 2, 1) }
	});
	const summary = buildConfiguredSummary(sessions, 'LEVEL1');
	assert.match(summary, /6 multiple-choice questions/);
	assert.match(summary, /two sessions of 135 min and 135 min/);
	assert.match(summary, /Session 1 contains 2 questions and Session 2 contains 4 questions/);
});

test('session question distribution uses actual allocated questions and configured session weight ranges', () => {
	const breakdown = [
		{ session: 1, volumeId: 'v-quant', volumeName: 'Quantitative Methods', weightMin: 5, weightMax: 10, estimatedQuestions: 90 },
		{ session: 1, volumeId: 'v-econ', volumeName: 'Economics', weightMin: 5, weightMax: 10, estimatedQuestions: 90 },
		{ session: 1, volumeId: 'v-ethics', volumeName: 'Ethical and Professional Standards', weightMin: 10, weightMax: 15, estimatedQuestions: 90 },
		{ session: 2, volumeId: 'v-equity', volumeName: 'Equity Valuation', weightMin: 10, weightMax: 15, estimatedQuestions: 90 },
		{ session: 2, volumeId: 'v-quant', volumeName: 'Quantitative Methods', weightMin: 8, weightMax: 12, estimatedQuestions: 90 }
	];
	const makeAnswers = (volumeIds) => volumeIds.map((volumeId, index) => ({
		questionId: `q-${volumeId}-${index}`,
		question: { id: `q-${volumeId}-${index}`, volumeId, parentId: null, marks: 1 }
	}));
	const session1 = buildSessionQuestionDistribution({
		level: 'LEVEL1',
		sessionNumber: 1,
		answers: makeAnswers(['v-quant', 'v-quant', 'v-quant', 'v-quant', 'v-econ', 'v-econ', 'v-ethics', 'v-ethics']),
		breakdown
	});
	assert.equal(session1.hasActualCounts, true);
	assert.equal(session1.countLabel, 'Questions');
	assert.deepEqual(session1.rows.map(row => [row.volumeId, row.count]), [['v-quant', 4], ['v-econ', 2], ['v-ethics', 2]]);
	assert.equal(session1.rows.some(row => row.volumeId === 'v-equity'), false, 'volume only examined in Session 2 is excluded');
	assert.equal(session1.rows[0].weightMin, 5);
	assert.equal(session1.rows[0].weightMax, 10);
	assert.equal(session1.rows[0].volumeName, 'Quantitative Methods');
	assert.equal(session1.totalQuestions, 8);

	const session2 = buildSessionQuestionDistribution({
		level: 'LEVEL1',
		sessionNumber: 2,
		answers: makeAnswers(['v-equity', 'v-equity', 'v-quant']),
		breakdown
	});
	assert.deepEqual(session2.rows.map(row => [row.volumeId, row.count]), [['v-equity', 2], ['v-quant', 1]]);
	assert.equal(session2.rows.find(row => row.volumeId === 'v-quant').weightMin, 8, 'session-specific weight range is respected');
	assert.equal(session2.rows.find(row => row.volumeId === 'v-quant').weightMax, 12);
	assert.equal(session2.totalQuestions, 3);
});

test('vignette item sets are counted once consistently with existing examination scoring logic', () => {
	const breakdown = [
		{ session: 1, volumeId: 'v-a', volumeName: 'Volume A', weightMin: 20, weightMax: 25, estimatedQuestions: 22 },
		{ session: 1, volumeId: 'v-b', volumeName: 'Volume B', weightMin: 10, weightMax: 15, estimatedQuestions: 22 },
		{ session: 2, volumeId: 'v-c', volumeName: 'Volume C', weightMin: 25, weightMax: 30, estimatedQuestions: 22 }
	];
	const makeSet = (parentId, volumeId, count = 4) => Array.from({ length: count }, (_, index) => ({
		questionId: `${parentId}-${index}`,
		question: { id: `${parentId}-${index}`, parentId, volumeId, type: 'MCQ', marks: 3 }
	}));
	const answers = [
		...makeSet('parent-a1', 'v-a'),
		...makeSet('parent-b1', 'v-b'),
		...makeSet('parent-a2', 'v-a'),
		{ questionId: 'parent-a1', question: { id: 'parent-a1', parentId: null, volumeId: 'v-a', type: 'VIGNETTE_MCQ', marks: 0 } }
	];
	const distribution = buildSessionQuestionDistribution({ level: 'LEVEL2', sessionNumber: 1, answers, breakdown });
	assert.equal(distribution.totalQuestions, countItemSets(answers));
	assert.equal(distribution.totalQuestions, 3);
	assert.deepEqual(distribution.rows.map(row => [row.volumeId, row.count]), [['v-a', 2], ['v-b', 1]]);
	assert.equal(distribution.countLabel, 'Questions');
	// Combined per-session actual counts match the configured 2-session examination total.
	const session2Breakdown = [{ session: 2, volumeId: 'v-c', volumeName: 'Volume C', weightMin: 25, weightMax: 30, estimatedQuestions: 22 }];
	const session2Answers = makeSet('parent-c1', 'v-c');
	const session2 = buildSessionQuestionDistribution({ level: 'LEVEL2', sessionNumber: 2, answers: session2Answers, breakdown: session2Breakdown });
	assert.equal(distribution.totalQuestions + session2.totalQuestions, 4);
	assert.equal(countItemSets([...answers, ...session2Answers]), 4);
});

test('session distribution falls back to configured estimates when no actual questions are allocated yet', () => {
	const breakdown = [
		{ session: 1, volumeId: 'v1', volumeName: 'Volume 1', weightMin: 10, weightMax: 15, estimatedQuestions: 2 },
		{ session: 2, volumeId: 'v2', volumeName: 'Volume 2', weightMin: 5, weightMax: 10, estimatedQuestions: 1 }
	];
	const fallback = buildSessionQuestionDistribution({ level: 'LEVEL1', sessionNumber: 2, answers: [], breakdown });
	assert.equal(fallback.hasActualCounts, false);
	assert.equal(fallback.countLabel, 'Est. Questions');
	assert.deepEqual(fallback.rows.map(row => [row.volumeId, row.count]), [['v2', 1]]);
	assert.equal(fallback.totalQuestions, 1);
	const level3Fallback = buildSessionQuestionDistribution({ level: 'LEVEL3', sessionNumber: 1, answers: [], breakdown: [] });
	assert.equal(level3Fallback.countLabel, 'Est. Case Studies');
});

test('session distribution resolves actual volume names from nested academic data when breakdown is unavailable', () => {
	const distribution = buildSessionQuestionDistribution({
		level: 'LEVEL1',
		sessionNumber: 1,
		answers: [{
			questionId: 'q-1',
			question: {
				id: 'q-1',
				parentId: null,
				volumeId: 'v-nested',
				topic: { name: 'Topic', module: { volume: { id: 'v-nested', name: 'Nested Volume' } } }
			}
		}],
		breakdown: []
	});
	assert.deepEqual(distribution.rows.map(row => [row.volumeName, row.count, row.weightMin]), [['Nested Volume', 1, null]]);
	assert.equal(distribution.totalQuestions, 1);

	const hierarchyDistribution = buildSessionQuestionDistribution({
		level: 'LEVEL1',
		sessionNumber: 1,
		answers: [{
			questionId: 'q-2',
			question: { id: 'q-2', parentId: null, volumeId: null, topicId: 'topic-1' }
		}],
		breakdown: [],
		hierarchy: {
			volumes: [{ id: 'volume-1', name: 'Hierarchy Volume' }],
			modules: [{ id: 'module-1', name: 'Module', volumeId: 'volume-1' }],
			topics: [{ id: 'topic-1', name: 'Topic', moduleId: 'module-1' }]
		}
	});
	assert.deepEqual(hierarchyDistribution.rows.map(row => [row.volumeId, row.volumeName, row.count]), [['volume-1', 'Hierarchy Volume', 1]]);
});

test('general CFA format text is separated and labelled as general', () => {
	const level3 = getGeneralFormatInfo('LEVEL3', { breakMinutes: 30 });
	assert.equal(level3.title, 'CFA Level III Exam Format (General)');
	assert.match(level3.paragraphs.join(' '), /11 case studies \(22 total across both sessions\)/);
	assert.match(level3.paragraphs.join(' '), /answered in English/);
	assert.deepEqual(level3.stats, [
		{ label: 'Sessions', value: '2' },
		{ label: 'Total case studies', value: '22' },
		{ label: 'Points per case study', value: '12' }
	]);
	assert.match(level3.bullets.join(' '), /Each session has 11 case studies/);
	assert.match(level3.bullets.join(' '), /not scored/);
	assert.match(level3.bullets.join(' '), /curriculum topic areas are randomly placed/i);
	assert.match(level3.requirements.join(' '), /English answers based on the vignette/);

	const level2 = getGeneralFormatInfo('LEVEL2');
	assert.match(level2.paragraphs.join(' '), /11 item sets for each session/);
	assert.deepEqual(level2.stats.map(stat => stat.value), ['2', '11', '4']);
	assert.match(level2.bullets.join(' '), /Total of 22 item sets/);
	assert.match(level2.bullets.join(' '), /based on a vignette/);

	const level1 = getGeneralFormatInfo('LEVEL1', { breakMinutes: 45 });
	assert.match(level1.paragraphs.join(' '), /90 seconds per question/);
	assert.match(level1.paragraphs.join(' '), /45 minutes/);
	assert.deepEqual(level1.stats.map(stat => stat.value), ['2', '90', '135']);
	assert.match(level1.bullets.join(' '), /90 seconds per question/);
	assert.match(level1.bullets.join(' '), /45 minutes/);
});

test('exam conditions convert existing instructions into concise bullet points without inventing rules', () => {
	const level3Format = getGeneralFormatInfo('LEVEL3', { breakMinutes: 30 });
	const level3 = getExamConditionBullets(
		'Level III : The exam consists of item sets and constructed response (essay) sets. Both question types combine vignettes with accompanying multiple-choice items for item sets and constructed response items for essay sets',
		'LEVEL3',
		level3Format
	);
	assert.equal(level3.length, 4);
	assert.match(level3[0], /Vignette-based multiple-choice item sets/);
	assert.match(level3[1], /Constructed response \(essay\) sets/);
	assert.match(level3[2], /case studies/);
	assert.match(level3[3], /English answers based on the vignette/);

	const level1 = getExamConditionBullets(
		'Two timed sessions of 135 minutes each with an optional break of up to 30 minutes. Each session contains 90 multiple-choice questions.',
		'LEVEL1',
		getGeneralFormatInfo('LEVEL1', { breakMinutes: 30 })
	);
	assert.deepEqual(level1, [
		'Two timed sessions of 135 minutes each.',
		'Optional break of up to 30 minutes.',
		'Each session contains 90 multiple-choice questions.'
	]);

	const custom = getExamConditionBullets(
		'Level III : The exam consists of item sets and constructed response (essay) sets. Candidates must present photo identification.',
		'LEVEL3',
		level3Format
	);
	assert.match(custom.join(' '), /photo identification/);
	assert.match(custom.join(' '), /English answers based on the vignette/);
});

test('shared briefing component implements the compact header, consolidated cards and sticky action footer', () => {
	assert.match(component, /examinationBriefing|Examination Briefing/);
	assert.match(component, /<h1 className="exam-briefing-title">Exam Instructions<\/h1>/);
	assert.match(component, /exam-briefing-chip-gold/);
	assert.match(component, /Examination Conditions &amp; Format/);
	assert.match(component, /General CFA format for reference/);
	assert.match(component, /Your Configured Examination/);
	assert.match(component, /exam-session-grid/);
	assert.match(component, /exam-session-panel/);
	assert.match(component, /Session 2 break:/);
	assert.match(component, /Examination Guidance/);
	assert.match(component, /exam-briefing-bullets/);
	assert.match(component, /exam-briefing-stats/);
	assert.match(component, /exam-briefing-stat/);
	assert.match(component, /Answering questions/);
	assert.match(component, /Calculator usage/);
	assert.match(component, /Submission instructions/);
	assert.match(component, /exam-briefing-support-card/);
	assert.match(component, /Session \{currentSessionNum\} \u2013 Question Distribution by Volume/);
	assert.match(component, /buildSessionQuestionDistribution/);
	assert.match(component, /attempt\?\.answers \|\| \[\]/);
	assert.match(component, /QuestionDistributionTable/);
	assert.match(component, /Total questions/);
	assert.match(component, /distribution\.rows\.length > 0/);
	assert.match(component, /className="exam-briefing-footer"/);
	assert.match(component, /Begin Exam/);
	assert.match(component, /onClick=\{onBegin\}/);
	assert.doesNotMatch(component, /const countItemSets\s*=/);

	const headerRule = css.match(/\.exam-briefing-header\s*\{[^}]+\}/s)?.[0] || '';
	assert.match(headerRule, /min-height:\s*75px/);
	assert.match(headerRule, /padding:\s*16px/);
	assert.match(headerRule, /linear-gradient\(135deg, #102540 0%, #1b3a5b 55%, #234567 100%\)/);
	assert.match(css, /\.exam-briefing-header-main\s*\{[^}]*align-items:\s*center/s);
	assert.match(css, /\.exam-briefing-header-icon\s*\{[^}]*align-items:\s*center;[^}]*justify-content:\s*center/s);
	assert.match(css, /\.exam-briefing-title\s*\{[^}]*margin:\s*4px 0 6px !important;[^}]*font-size:\s*23px;[^}]*line-height:\s*1\.1/s);
	assert.match(css, /\.exam-briefing-subtitle\s*\{[^}]*line-height:\s*1\.35/s);
	assert.match(css, /\.exam-briefing-header-meta\s*\{[^}]*align-items:\s*center;[^}]*justify-content:\s*flex-end/s);
	assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*\.exam-briefing-header\s*\{[^}]*min-height:\s*80px;[^}]*padding:\s*16px 11px/s);
	assert.match(css, /\.exam-briefing\s*\{[^}]*max-width:\s*1380px/s);
	assert.match(css, /\.exam-briefing-page\s*\{[^}]*min-height:\s*calc\(100vh - var\(--milven-global-header-height,\s*64px\) - 8px\)/s);
	assert.match(css, /\.exam-briefing-stack\s*\{[^}]*gap:\s*16px/s);
	assert.match(css, /\.exam-briefing-card\s*\{[^}]*padding:\s*16px;/s);
	assert.match(css, /@media \(min-width: 640px\)\s*\{[\s\S]*\.exam-briefing-card\s*\{[^}]*padding:\s*16px 18px/s);
	assert.match(css, /\.exam-briefing-card-head\s*\{[^}]*margin-bottom:\s*12px/s);
	assert.match(css, /\.exam-briefing-info-block h3\s*\{[^}]*margin:\s*0 0 10px !important;[^}]*font-size:\s*15px/s);
	assert.match(css, /\.exam-briefing-bullets\s*\{[^}]*gap:\s*6px/s);
	assert.match(css, /\.exam-briefing-bullets li\s*\{[^}]*padding-left:\s*14px;[^}]*font-size:\s*14px;[^}]*line-height:\s*1\.6/s);
	assert.match(css, /\.exam-briefing-bullets li::before\s*\{[^}]*width:\s*4\.5px;[^}]*height:\s*4\.5px;[^}]*background:\s*#c59a20/s);
	assert.match(css, /\.exam-briefing-info-grid:not\(\.is-single\) \.exam-briefing-info-block \+ \.exam-briefing-info-block\s*\{[^}]*padding-left:\s*16px;[^}]*border-left:\s*1px solid #e2e8f0/s);
	assert.match(css, /\.exam-briefing-info-block \+ \.exam-briefing-info-block\s*\{[^}]*border-top:\s*1px solid #e2e8f0/s);
	assert.match(css, /\.exam-briefing-stats\s*\{[^}]*margin:\s*0 0 12px/s);
	assert.match(css, /\.exam-briefing-stat\s*\{[^}]*gap:\s*2px;[^}]*padding:\s*10px 12px/s);
	assert.match(css, /\.exam-briefing-stat dd\s*\{[^}]*font-size:\s*21px/s);
	assert.match(css, /\.exam-briefing-stat dt\s*\{[^}]*font-size:\s*11\.5px/s);
	assert.match(css, /\.exam-briefing-stat \+ \.exam-briefing-stat\s*\{[^}]*border-left:/s);
	assert.match(css, /\.exam-session-grid\s*\{[^}]*gap:\s*12px/s);
	assert.match(css, /\.exam-session-panel\s*\{[^}]*padding:\s*12px 14px/s);
	assert.match(css, /\.exam-session-panel-head\s*\{[^}]*margin-bottom:\s*10px/s);
	assert.match(css, /\.exam-session-facts > div\s*\{[^}]*min-height:\s*34px;[^}]*padding:\s*6px 0/s);
	assert.match(css, /\.exam-session-panel\.is-current\s*\{[^}]*border-color:\s*#d4af37/s);
	assert.match(css, /\.exam-session-facts\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
	assert.match(css, /@media \(min-width: 768px\)\s*\{[\s\S]*\.exam-session-grid:not\(\.is-single\)\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
	assert.match(css, /\.exam-briefing-warning\s*\{[^}]*margin-top:\s*12px;[^}]*padding:\s*10px 12px/s);
	assert.match(css, /\.exam-briefing-support-grid\s*\{[^}]*gap:\s*16px/s);
	assert.match(css, /\.exam-briefing-support-section\[aria-labelledby="exam-breakdown-heading"\] \.exam-briefing-card-head\s*\{[^}]*margin-bottom:\s*10px/s);
	assert.match(css, /\.exam-guidance-grid\s*\{[^}]*gap:\s*12px 14px/s);
	assert.match(css, /\.exam-guidance-item\s*\{[^}]*gap:\s*8px/s);
	assert.match(css, /\.exam-guidance-item h3\s*\{[^}]*margin:\s*0 0 4px !important;[^}]*font-size:\s*15px/s);
	assert.match(css, /\.exam-guidance-item p\s*\{[^}]*line-height:\s*1\.5/s);
	assert.match(css, /@media \(min-width: 1024px\)\s*\{[\s\S]*\.exam-briefing-support-card:not\(\.is-single\) \.exam-briefing-support-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 0\.86fr\) minmax\(0, 1\.14fr\)/s);
	assert.match(css, /\.exam-briefing-table\s*\{[^}]*width:\s*100%;[^}]*border-collapse:\s*collapse;/s);
	assert.doesNotMatch(css, /\.exam-briefing-table\s*\{[^}]*min-width:\s*520px/s);
	assert.match(css, /\.exam-briefing-table td\s*\{[^}]*height:\s*30px;[^}]*padding:\s*5px 8px/s);
	assert.match(css, /\.exam-briefing-table tbody tr\.exam-briefing-table-total td\s*\{[^}]*border-top:\s*2px solid #d4af37;[^}]*font-weight:\s*700;/s);
	assert.match(css, /\.exam-briefing-estimate-pill-total\s*\{[^}]*background:\s*#102540;[^}]*color:\s*#f5d37a;/s);
	assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*\.exam-briefing-table\s*\{[^}]*font-size:\s*12\.5px/s);
	assert.match(css, /\.exam-briefing-table-weight,\s*\.exam-briefing-table-estimate\s*\{[^}]*text-align:\s*right !important/s);
	assert.doesNotMatch(css, /\.exam-briefing-table th:first-child,\s*\.exam-briefing-table td:first-child\s*\{[^}]*white-space:\s*nowrap/s);
	assert.match(css, /\.exam-briefing-footer\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*8px;[^}]*padding:\s*8px 14px/s);
	assert.match(css, /\.exam-briefing-footer\s*\{[^}]*border-top-color:\s*#cbd5e1/s);
	assert.match(css, /\.exam-briefing-start-btn\.ant-btn\s*\{[^}]*height:\s*36px/s);
	assert.match(css, /@media \(max-width: 899px\)\s*\{[\s\S]*\.exam-briefing-break-chip\s*\{[^}]*display:\s*none/s);
	assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*\.exam-briefing-start-btn\.ant-btn\s*\{[^}]*height:\s*40px/s);
});

test('exam take uses the shared briefing without changing the existing start gate', () => {
	assert.match(examTake, /import \{ ExamInstructions \} from '\.\.\/components\/exam\/ExamInstructions\.jsx';/);
	assert.match(examTake, /if \(showInstructions && examModeRoute && attempt\.status === 'IN_PROGRESS'\) \{\s*return \(\s*<SecureExamLayout[\s\S]*?<ExamInstructions[\s\S]*?attempt=\{attempt\}[\s\S]*?mock=\{mockExamData\}[\s\S]*?currentSession=\{mockSession \|\| attempt\?\.currentSession \|\| 1\}/s);
	assert.match(component, /hierarchy = null/);
	assert.match(component, /hierarchy\s*\}\);/);
	assert.match(examTake, /api\.get\('\/api\/learning\/volumes\/public', \{ params: \{ courseId \} \}\)/);
	assert.match(examTake, /api\.get\('\/api\/learning\/modules\/public', \{ params: \{ courseId \} \}\)/);
	assert.match(examTake, /api\.get\('\/api\/learning\/topics\/public', \{ params: \{ courseId \} \}\)/);
	assert.match(examTake, /hierarchy=\{instructionsHierarchy\}/);
	assert.match(examTake, /onBegin=\{handleBeginExam\}/);
	assert.match(examTake, /const handleBeginExam = async \(\) => \{[\s\S]*?integrity\.startSecureSession/);
	assert.doesNotMatch(examTake, /max-w-3xl mx-auto px-4 py-8 sm:py-12/);
	assert.doesNotMatch(examTake, /gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-lg/);
});
