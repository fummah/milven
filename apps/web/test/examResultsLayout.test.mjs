import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const examResult = readFileSync(new URL('../src/pages/ExamResult.jsx', import.meta.url), 'utf8');
const studentLayout = readFileSync(new URL('../src/pages/student/StudentLayout.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('exam results use the full available content width', () => {
	assert.match(examResult, /className="exam-result-page pt-2 pb-4 sm:pt-2\.5 sm:pb-5"/);
	assert.doesNotMatch(examResult, /max-w-3xl mx-auto/);
	assert.match(examResult, /exam-result-summary/);
	assert.match(examResult, /Exam Complete/);
	assert.match(examResult, /<PerformanceBreakdown tree=\{analyticsTree\} \/>/);
});

test('exam results header embeds a compact outlined Lucide Back button on every result banner', () => {
	assert.match(examResult, /import \{ ArrowLeft \} from 'lucide-react';/);
	assert.doesNotMatch(examResult, /ArrowLeftOutlined/);
	assert.match(examResult, /className="exam-result-back-btn"/);
	assert.match(examResult, /<ArrowLeft size=\{15\} strokeWidth=\{2\.2\} aria-hidden="true" \/>/);
	assert.match(examResult, /onClick=\{\(\) => navigate\(fullExamResultsPath \|\| -1\)\}/);
	const backUsages = examResult.match(/\{backButton\}/g) || [];
	assert.equal(backUsages.length, 2);
	assert.doesNotMatch(examResult, /icon=\{<ArrowLeftOutlined/);
	assert.doesNotMatch(examResult, /className="mb-2 text-slate-600/);
	assert.match(examResult, /exam-result-summary-main flex min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap/);
	assert.match(examResult, /exam-result-summary-score flex flex-none items-center gap-3 sm:gap-3\.5/);
	assert.match(examResult, /className="exam-result-summary flex flex-col gap-3 px-4 py-2\.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-7"/);
	assert.match(styles, /\.exam-result-back-btn\.ant-btn\s*\{[^}]*height:\s*32px;[^}]*padding:\s*0 11px;[^}]*border:\s*1px solid rgba\(255, 255, 255, 0\.38\) !important;[^}]*border-radius:\s*9px;/s);
	assert.match(styles, /\.exam-result-back-btn\.ant-btn:hover,\s*\.exam-result-back-btn\.ant-btn:focus-visible\s*\{[^}]*border-color:\s*rgba\(242, 210, 122, 0\.85\) !important;/s);
	assert.match(styles, /\.exam-result-back-btn\.ant-btn:focus-visible\s*\{[^}]*outline:\s*2px solid #f2d27a/s);
});

test('session results link back to Full Exam Results for completed multi-session mocks', () => {
	assert.match(examResult, /import \{ isSingleSessionMock \} from '\.\.\/lib\/mockExamResults';/);
	assert.match(examResult, /const stateMockExamId = location\.state\?\.mockExamId;/);
	assert.match(examResult, /api\.get\(`\/api\/exams\/mock\/\$\{mainAttempt\.mockExamId\}`\)/);
	assert.match(examResult, /parentMock\.status === 'COMPLETED' && !isSingleSessionMock\(parentMock\)/);
	assert.match(examResult, /setFullExamResultsPath\(`\/student\/mock-exams\/\$\{mainAttempt\.mockExamId\}\/results`\)/);
	assert.match(examResult, /aria-label=\{fullExamResultsPath \? 'Back to Full Exam Results' : 'Back'\}/);
	assert.match(examResult, /fullExamResultsPath \? 'Back to Full Exam Results' : 'Back to Dashboard'/);
});

test('exam results automatically collapse the Student Portal sidebar', () => {
	assert.ok(studentLayout.includes('const isExamResultPath'));
	assert.ok(studentLayout.includes('isResourceExplorerPath(pathname) || isExamResultPath(pathname)'));
});

test('exam results page uses a compact summary and full-width reading styles', () => {
	assert.match(styles, /\.exam-result-page\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;[^}]*min-width:\s*0;/s);
	assert.match(styles, /\.exam-result-page \.prose\s*\{[^}]*max-width:\s*1100px;[^}]*overflow-x:\s*auto;/s);
	assert.match(styles, /\.exam-result-summary\s*\{[^}]*min-height:\s*96px;/s);
	assert.doesNotMatch(styles, /\.exam-result-banner\s*\{[^}]*min-height:\s*240px;/s);
	assert.doesNotMatch(styles, /\.compact-breakdown/);
	const breakdownCss = readFileSync(new URL('../src/components/exam/performance-breakdown.css', import.meta.url), 'utf8');
	assert.match(breakdownCss, /\.performance-breakdown\s*\{/);
});
