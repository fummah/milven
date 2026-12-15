import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const examResult = readFileSync(new URL('../src/pages/ExamResult.jsx', import.meta.url), 'utf8');
const studentLayout = readFileSync(new URL('../src/pages/student/StudentLayout.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('exam results use the full available content width', () => {
	assert.match(examResult, /className="exam-result-page py-4 sm:py-5"/);
	assert.doesNotMatch(examResult, /max-w-3xl mx-auto/);
	assert.match(examResult, /exam-result-summary/);
	assert.match(examResult, /Exam Complete/);
	assert.match(examResult, /style=\{\{ width: 180 \}\}/);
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
	assert.match(styles, /\.compact-breakdown \.ant-collapse-header/);
});
