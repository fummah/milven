import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	buildConfiguredSummary,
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
	assert.match(component, /Question Distribution by Volume/);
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
	assert.match(css, /\.exam-briefing-table\s*\{[^}]*min-width:\s*520px/s);
	assert.match(css, /\.exam-briefing-table td\s*\{[^}]*height:\s*34px;[^}]*padding:\s*6px 8px/s);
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
	assert.match(examTake, /if \(showInstructions && isMockExam\) \{\s*return \(\s*<ExamInstructions[\s\S]*?attempt=\{attempt\}[\s\S]*?mock=\{mockExamData\}[\s\S]*?currentSession=\{mockSession \|\| attempt\?\.currentSession \|\| 1\}/s);
	assert.match(examTake, /onBegin=\{\(\) => \{\s*setShowInstructions\(false\);\s*window\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\);/s);
	assert.doesNotMatch(examTake, /max-w-3xl mx-auto px-4 py-8 sm:py-12/);
	assert.doesNotMatch(examTake, /gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-lg/);
});
