import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const answerGroup = read('../src/components/exam/CompactAnswerGroup.jsx');
const examTake = read('../src/pages/ExamTake.jsx');
const examResult = read('../src/pages/ExamResult.jsx');
const mistakes = read('../src/pages/student/StudentMistakes.jsx');
const revision = read('../src/pages/student/StudentRevision.jsx');
const mockExams = read('../src/pages/student/StudentMockExams.jsx');
const milvenMocks = read('../src/pages/student/StudentMilvenMocks.jsx');
const dashboard = read('../src/pages/student/StudentDashboard.jsx');
const courses = read('../src/pages/student/StudentCourses.jsx');
const layout = read('../src/pages/student/StudentLayout.jsx');
const indexCss = read('../src/index.css');
const learningCenterCss = read('../src/components/learning-center/learning-center.css');
const learningExplorerCss = read('../src/components/learning-explorer/learning-explorer.css');
const practiceCss = read('../src/pages/student/premium-practice-questions.css');

test('compact answer control groups rows with radio semantics and 44px minimum targets', () => {
	assert.match(answerGroup, /export function CompactAnswerGroup/);
	assert.match(answerGroup, /<fieldset/);
	assert.match(answerGroup, /<legend className="sr-only">/);
	assert.match(answerGroup, /<label/);
	assert.match(answerGroup, /type="radio"/);
	assert.match(answerGroup, /min-h-\[44px\]/);
	assert.match(answerGroup, /border-b border-slate-200/);
	assert.match(answerGroup, /onChange=\{\(\) => onChange\?\.\(option\.id\)\}/);
	assert.match(answerGroup, /value=\{option\.id\}/);
	assert.match(answerGroup, /focus-within:ring-2/);
	assert.doesNotMatch(answerGroup, /(?:h|max-h)-\[\d+px\].*truncate/);
});

test('exam taking uses the compact grouped answer control without changing option IDs', () => {
	assert.match(examTake, /import \{ CompactAnswerGroup \} from '\.\.\/components\/exam\/CompactAnswerGroup\.jsx'/);
	assert.equal((examTake.match(/<CompactAnswerGroup/g) || []).length, 2);
	assert.match(examTake, /onChange=\{\(optionId\) => onSelectOption\(q\.id, optionId\)\}/);
	assert.match(examTake, /onChange=\{\(optionId\) => onSelectOption\(subQ\.id, optionId\)\}/);
	assert.doesNotMatch(examTake, /<Radio\.Group/);
	assert.doesNotMatch(examTake, /p-4 rounded-xl border border-slate-200 hover:bg-slate-50/);
});

test('review pages reuse the compact answer presentation', () => {
	assert.match(mistakes, /<CompactAnswerGroup/);
	assert.match(mistakes, /<CompactAnswerReview/);
	assert.match(revision, /<CompactAnswerReview/);
	assert.match(answerGroup, /min-h-\[44px\]/);
});

test('exam results lead with a compact summary and compact performance breakdown', () => {
	assert.match(examResult, /exam-result-summary/);
	assert.match(examResult, /rounded-2xl mb-5/);
	assert.match(examResult, /<PerformanceBreakdown tree=\{analyticsTree\} \/>/);
	assert.doesNotMatch(examResult, /Performance breakdown/);
	assert.doesNotMatch(examResult, /Correct \/ total/);
	assert.doesNotMatch(examResult, /exam-result-banner/);
	assert.doesNotMatch(examResult, /text-5xl sm:text-6xl/);
	assert.match(indexCss, /\.exam-result-summary/);
});

test('student exam listings use compact cards, timelines and shared result columns', () => {
	for (const page of [mockExams, milvenMocks]) {
		assert.match(page, /CompactSessionTimeline/);
		assert.match(page, /MockExamScoreGrid/);
		assert.match(page, /mock-exam-list/);
		assert.match(page, /mock-exam-card/);
		assert.match(page, /import '\.\/mock-exams\.css'/);
		assert.doesNotMatch(page, /CompactScoreStrip/);
		assert.doesNotMatch(page, /<Steps/);
		assert.doesNotMatch(page, /style=\{\{ borderRadius: 20 \}\}/);
	}
});

test('student dashboard, courses and navigation reduce spacing without scaling or shrinking text controls', () => {
	assert.match(dashboard, /<Space direction="vertical" size=\{14\}/);
	assert.match(dashboard, /<Row gutter=\{\[12, 12\]\}>/);
	assert.match(courses, /className="student-courses-page"/);
	assert.match(layout, /padding: secureExamActive \? 0 : \(isMobile \? 12 : 18\)/);
	assert.match(indexCss, /\.student-portal-content\s*\{[^}]*padding:\s*12px !important;/s);
	assert.match(indexCss, /\.student-portal-content\.student-portal-content-courses\s*\{[^}]*padding:\s*14px 16px 24px !important;/s);
	assert.match(indexCss, /@media \(min-width: 992px\)\s*\{\s*\.student-portal-content\.student-portal-content-courses\s*\{[^}]*padding:\s*14px 24px 28px !important;/s);
	assert.match(read('../src/lib/theme.js'), /itemHeight: 36/);
});

test('student portal surfaces use compact structural overrides rather than global font scaling', () => {
	assert.match(practiceCss, /\.premium-practice-page \{ gap: 16px; \}/);
	assert.match(practiceCss, /\.premium-exam-card \{ padding: 14px;/);
	assert.match(learningCenterCss, /\.learning-center-hero \{\s*min-height: 132px;/s);
	assert.match(learningCenterCss, /\.learning-category-visual \{\s*height: 108px;/s);
	assert.match(learningExplorerCss, /\.learning-resource-card-body \{\s*padding: 10px 12px 12px;/s);
	assert.match(learningExplorerCss, /\.learning-resource-grid \{\s*gap: 12px;/s);
	assert.doesNotMatch(indexCss + learningCenterCss + learningExplorerCss + practiceCss, /transform:\s*scale\(0\./);
});
