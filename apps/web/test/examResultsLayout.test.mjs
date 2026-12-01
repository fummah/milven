import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const examResult = readFileSync(new URL('../src/pages/ExamResult.jsx', import.meta.url), 'utf8');
const studentLayout = readFileSync(new URL('../src/pages/student/StudentLayout.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('exam results use the full available content width', () => {
	assert.match(examResult, /className="exam-result-page py-6 sm:py-8"/);
	assert.doesNotMatch(examResult, /max-w-3xl mx-auto/);
	assert.match(examResult, /className="exam-result-banner /);
	assert.match(examResult, /width: 'clamp\(120px, 20vw, 240px\)'/);
});

test('exam results automatically collapse the Student Portal sidebar', () => {
	assert.ok(studentLayout.includes('const isExamResultPath'));
	assert.ok(studentLayout.includes('isResourceExplorerPath(pathname) || isExamResultPath(pathname)'));
});

test('exam results page has full-width and responsive reading styles', () => {
	assert.match(styles, /\.exam-result-page\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;[^}]*min-width:\s*0;/s);
	assert.match(styles, /\.exam-result-page \.prose\s*\{[^}]*max-width:\s*1100px;[^}]*overflow-x:\s*auto;/s);
	assert.match(styles, /\.exam-result-banner\s*\{[^}]*display:\s*flex;/s);
	assert.match(styles, /@media \(min-width: 768px\)\s*\{\s*\.exam-result-banner\s*\{\s*min-height:\s*240px;/s);
});
