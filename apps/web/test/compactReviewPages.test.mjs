import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	getReviewParentId,
	getTotalReviewQuestions,
	groupReviewEntries,
	paginateReviewGroups
} from '../src/lib/reviewGroups.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const mistakes = read('../src/pages/student/StudentMistakes.jsx');
const revision = read('../src/pages/student/StudentRevision.jsx');
const layout = read('../src/components/exam/CompactReviewLayout.jsx');
const css = read('../src/components/exam/compact-review.css');
const app = read('../src/App.jsx');
const studentLayout = read('../src/pages/student/StudentLayout.jsx');
const indexCss = read('../src/index.css');

const questionEntry = (id, parentId, vignette = '', extra = {}) => ({
	id,
	questionId: id,
	...extra,
	question: {
		id: `q-${id}`,
		parentId,
		parent: parentId ? { id: parentId, vignetteText: vignette } : null,
		stem: `Stem ${id}`,
		difficulty: 'HARD',
		options: []
	}
});

test('review entries group by real parent case study ID without merging unrelated questions', () => {
	const entries = [
		questionEntry('single-a', null),
		questionEntry('v1-a', 'parent-1', 'Case study one'),
		questionEntry('v1-b', 'parent-1', 'Case study one'),
		questionEntry('v2-a', 'parent-2', 'Case study two'),
		questionEntry('v1-c', 'parent-1', 'Case study one'),
		questionEntry('single-b', null)
	];
	assert.equal(getReviewParentId(entries[1]), 'parent-1');
	const groups = groupReviewEntries(entries);
	assert.equal(groups.length, 4);
	assert.deepEqual(groups.map(group => group.parentId), [null, 'parent-1', 'parent-2', null]);
	assert.equal(groups[0].type, 'single');
	assert.equal(groups[1].type, 'vignette');
	assert.equal(groups[1].vignetteText, 'Case study one');
	assert.deepEqual(groups[1].entries.map(entry => entry.id), ['v1-a', 'v1-b', 'v1-c']);
	assert.equal(groups[2].entries.length, 1);
	assert.equal(groups[3].entries.length, 1);
	assert.equal(getTotalReviewQuestions(groups), 6);
});

test('parent IDs without a nested parent object still group safely; missing parent IDs never merge', () => {
	const entries = [
		{ ...questionEntry('orphan-a', 'parent-x'), question: { ...questionEntry('orphan-a', 'parent-x').question, parent: null } },
		{ ...questionEntry('orphan-b', 'parent-x'), question: { ...questionEntry('orphan-b', 'parent-x').question, parent: null } },
		questionEntry('single-1', null),
		questionEntry('single-2', null)
	];
	const groups = groupReviewEntries(entries);
	assert.equal(groups.length, 3);
	assert.equal(groups[0].parentId, 'parent-x');
	assert.deepEqual(groups[0].entries.map(entry => entry.id), ['orphan-a', 'orphan-b']);
	assert.equal(groups[0].vignetteText, '');
	assert.equal(groups[1].entries.length, 1);
	assert.equal(groups[2].entries.length, 1);
});

test('group-aware pagination keeps case studies intact while targeting the page question count', () => {
	const entries = [];
	let index = 0;
	for (const [parentId, count] of [[null, 1], ['p1', 4], ['p2', 4], ['p3', 2], ['p4', 4], ['p5', 2]]) {
		for (let i = 0; i < count; i += 1) {
			index += 1;
			entries.push(questionEntry(`e${index}`, parentId, parentId ? `Vignette ${parentId}` : ''));
		}
	}
	const groups = groupReviewEntries(entries);
	assert.equal(groups.length, 6);
	assert.equal(getTotalReviewQuestions(groups), 17);
	const pages = paginateReviewGroups(groups, 8);
	assert.equal(pages.length, 3);
	assert.deepEqual(pages.map(page => getTotalReviewQuestions(page)), [5, 6, 6]);
	for (const page of pages) {
		for (const group of page) {
			if (group.parentId) {
				assert.equal(page.filter(other => other.parentId === group.parentId).length, 1, 'a vignette group is never split across a page');
			}
		}
	}
	assert.equal(paginateReviewGroups([], 8).length, 0);
	assert.equal(paginateReviewGroups(groups, 1).length, groups.length);
});

test('both review pages use the shared compact header, statistics strip, tabs and grouped cards', () => {
	for (const source of [mistakes, revision]) {
		assert.match(source, /compact-review-page/);
		assert.match(source, /CompactReviewHeader/);
		assert.match(source, /CompactReviewStats/);
		assert.match(source, /CompactReviewTabs/);
		assert.match(source, /CompactReviewEmpty/);
		assert.match(source, /CompactReviewLoading/);
		assert.match(source, /CompactReviewQuestionHeader/);
		assert.match(source, /CompactReviewCaseStudy/);
		assert.match(source, /groupReviewEntries/);
		assert.match(source, /paginateReviewGroups/);
		assert.match(source, /compact-review-group/);
		assert.match(source, /compact-review-question-block/);
		assert.doesNotMatch(source, /w-12 h-12/);
		assert.doesNotMatch(source, /borderRadius:\s*16/);
		assert.doesNotMatch(source, /<div className="space-y-6">/);
		assert.doesNotMatch(source, /shadow-md/);
	}
	assert.match(layout, /compact-review-header/);
	assert.match(layout, /compact-review-stats/);
	assert.match(layout, /compact-review-tabs/);
	assert.match(layout, /compact-review-case-study/);
	assert.match(layout, /exam-question-card-header compact-question-header/);
	assert.match(layout, /compact-review-case-label/);
});

test('My Mistakes keeps actual stats, filters, retest, delete, practice and academic feedback controls', () => {
	assert.match(mistakes, /value: stats\.total/);
	assert.match(mistakes, /value: stats\.unreviewedCount/);
	assert.match(mistakes, /value: stats\.total - stats\.unreviewedCount/);
	assert.match(mistakes, /label: 'Total Mistakes'/);
	assert.match(mistakes, /label: 'Pending Review'/);
	assert.match(mistakes, /label: 'Reviewed'/);
	assert.match(mistakes, /label: `All \(\$\{mistakes\.length\}\)`/);
	assert.match(mistakes, /label: `Pending \(\$\{stats\.unreviewedCount\}\)`/);
	assert.match(mistakes, /label: `Reviewed \(\$\{stats\.total - stats\.unreviewedCount\}\)`/);
	assert.match(mistakes, /api\.get\('\/api\/exams\/mistakes\/me'\)/);
	assert.match(mistakes, /api\.delete\(`\/api\/exams\/mistakes\/\$\{questionId\}`\)/);
	assert.match(mistakes, /api\.post\('\/api\/exams\/mistakes\/retest', retestConfig\)/);
	assert.match(mistakes, /api\.post\(`\/api\/exams\/\$\{res\.data\.examId\}\/attempts`\)/);
	assert.match(mistakes, /api\.put\(`\/api\/exams\/mistakes\/\$\{practiceQuestion\.id\}\/retest`, \{ correct: isCorrect \}\)/);
	assert.match(mistakes, /startQuickPractice/);
	assert.match(mistakes, /Quick Practice/);
	assert.match(mistakes, /Start Retest \(\{stats\.unreviewedCount\}\)/);
	assert.match(mistakes, /Remove from mistakes/);
	assert.match(mistakes, /<CompactAnswerGroup/);
	assert.match(mistakes, /<CompactAnswerReview/);
	assert.match(mistakes, /<AIHelpPanel/);
	assert.match(mistakes, /<MilvenNotesButton[\s\S]*question=\{q\}/);
	assert.match(mistakes, /hasMilvenNotesAcademicContext\(q\)/);
});

test('Revision List keeps its own filters, priority, notes, review state and academic feedback', () => {
	assert.match(revision, /api\.get\('\/api\/exams\/revision\/me'\)/);
	assert.match(revision, /api\.delete\(`\/api\/exams\/revision\/\$\{questionId\}`\)/);
	assert.match(revision, /api\.put\(`\/api\/exams\/revision\/\$\{questionId\}`, \{ reviewed: true \}\)/);
	assert.match(revision, /handleUpdatePriority/);
	assert.match(revision, /handleSaveNote/);
	assert.match(revision, /label: 'Total Items'/);
	assert.match(revision, /label: 'Pending Review'/);
	assert.match(revision, /label: 'High Priority'/);
	assert.match(revision, /label: 'Reviewed'/);
	assert.match(revision, /label: `All \(\$\{entries\.length\}\)`/);
	assert.match(revision, /label: `Pending \(\$\{stats\.unreviewedCount\}\)`/);
	assert.match(revision, /label: `High Priority \(\$\{highPriorityCount\}\)`/);
	assert.match(revision, /label: `Reviewed \(\$\{stats\.total - stats\.unreviewedCount\}\)`/);
	assert.match(revision, /priorityConfig/);
	assert.match(revision, /compact-review-priority-select/);
	assert.match(revision, /Mark as Reviewed/);
	assert.match(revision, /Add Note/);
	assert.match(revision, /<CompactAnswerReview/);
	assert.match(revision, /<AIHelpPanel/);
	assert.match(revision, /<MilvenNotesButton[\s\S]*question=\{q\}/);
	assert.match(revision, /View Details & Answer/);
	assert.match(revision, /Worked Solution/);
	assert.match(revision, /Why the Correct Answer Is Correct/);
	assert.match(revision, /Common Mistake/);
	assert.match(revision, /LOS Reference/);
	assert.match(revision, /Key Formulas/);
	assert.doesNotMatch(revision, /p-3 bg-amber-50 rounded-xl/);
	assert.doesNotMatch(revision, /p-3 bg-emerald-50 rounded-xl/);
});

test('compact review styling enforces measured header, stats, tab, card and content targets', () => {
	assert.match(indexCss, /\.student-portal-content\.student-portal-content-review\s*\{[^}]*padding:\s*14px 16px 24px !important;/s);
	assert.match(indexCss, /@media \(min-width: 992px\)\s*\{\s*\.student-portal-content\.student-portal-content-review\s*\{[^}]*padding:\s*14px 24px 24px !important;/s);
	assert.ok(app.includes("const isCompactReviewPage = /^\\/student\\/(?:mistakes|revision)$/.test(location.pathname);"));
	assert.match(app, /isCompactReviewPage \? \{ padding: 0, maxWidth: '100%', width: '100%' \}/);
	assert.match(studentLayout, /isCompactReviewPath/);
	assert.match(studentLayout, /student-portal-content-review/);
	assert.match(css, /\.compact-review-page\s*\{[^}]*gap:\s*12px;/s);
	assert.match(css, /\.compact-review-header-icon\s*\{[^}]*width:\s*38px;[^}]*height:\s*38px;/s);
	assert.match(css, /\.compact-review-description\s*\{[^}]*margin:\s*6px 0 0;/s);
	assert.match(css, /\.compact-review-header-actions \.ant-btn\s*\{[^}]*height:\s*36px;/s);
	assert.match(css, /\.compact-review-stats\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);[^}]*min-height:\s*66px;[^}]*border-radius:\s*10px;/s);
	assert.match(css, /\.compact-review-stats\[data-count="4"\]\s*\{[^}]*repeat\(4, minmax\(0, 1fr\)\);/s);
	assert.match(css, /\.compact-review-stat\s*\{[^}]*gap:\s*10px;[^}]*padding:\s*10px 12px;/s);
	assert.match(css, /\.compact-review-stat \+ \.compact-review-stat\s*\{[^}]*border-left:\s*1px solid #e2e8f0;/s);
	assert.match(css, /\.compact-review-stat-icon\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;/s);
	assert.match(css, /\.compact-review-stat-label\s*\{[^}]*font-size:\s*12\.5px;/s);
	assert.match(css, /\.compact-review-stat-value\s*\{[^}]*font-size:\s*23px;/s);
	assert.match(css, /\.compact-review-tabs \.ant-tabs-nav\s*\{[^}]*min-height:\s*36px;[^}]*margin:\s*0 !important;/s);
	assert.match(css, /\.compact-review-tabs \.ant-tabs-tab\s*\{[^}]*padding:\s*8px 0 !important;[^}]*font-size:\s*13\.5px !important;/s);
	assert.match(css, /\.compact-review-tabs \.ant-tabs-content-holder\s*\{\s*display:\s*none;/s);
	assert.match(css, /\.compact-review-groups\s*\{[^}]*gap:\s*12px;/s);
	assert.match(css, /\.compact-review-group\s*\{[^}]*border-radius:\s*10px;[^}]*box-shadow:\s*0 1px 2px rgba\(16, 37, 64, 0\.04\);/s);
	assert.match(css, /\.compact-review-case-study\s*\{[^}]*padding:\s*12px 14px;[^}]*border-bottom:\s*1px solid #e2e8f0;/s);
	assert.match(css, /\.compact-review-case-label\s*\{[^}]*margin:\s*0 0 6px;/s);
	assert.match(css, /\.compact-review-case-content\.exam-rich-text > p:first-child\s*\{[^}]*margin-bottom:\s*6px;/s);
	assert.match(css, /\.compact-review-case-content\.exam-rich-text > p:nth-child\(2\)\s*\{[^}]*margin-bottom:\s*8px;/s);
	assert.match(css, /\.compact-question-header\.exam-question-card-header\s*\{[^}]*min-height:\s*40px;[^}]*padding:\s*8px 13px !important;/s);
	assert.match(css, /\.compact-question-header \.compact-question-tag\.ant-tag\s*\{[^}]*font-size:\s*11px;/s);
	assert.match(css, /\.compact-question-academic\s*\{[^}]*font-size:\s*13\.5px;/s);
	assert.match(css, /\.compact-review-group \.compact-review-delete\.ant-btn\s*\{[^}]*width:\s*26px;[^}]*height:\s*26px;/s);
	assert.match(css, /\.compact-question-body\s*\{[^}]*padding:\s*12px 14px 13px;/s);
	assert.match(css, /\.compact-question-stem\.exam-rich-text\s*\{[^}]*margin:\s*0 0 8px;[^}]*font-size:\s*15px;[^}]*line-height:\s*1\.55;/s);
	assert.match(css, /\.compact-review-question-actions\s*\{[^}]*gap:\s*8px;/s);
	assert.match(css, /\.compact-review-info-block\s*\{[^}]*padding:\s*8px 10px;[^}]*border-radius:\s*8px;/s);
	assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*\.compact-review-stats\[data-count="4"\]\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\);/s);
});
