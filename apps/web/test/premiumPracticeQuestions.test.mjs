import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/student/StudentExams.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/pages/student/premium-practice-questions.css', import.meta.url), 'utf8');
const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('practice questions page uses the shadcn dashboard foundation', () => {
	assert.match(page, /components\/ui\/card/);
	assert.match(page, /components\/ui\/button/);
	assert.match(page, /components\/ui\/badge/);
	assert.match(page, /components\/ui\/input/);
	assert.match(page, /components\/ui\/skeleton/);
	assert.match(page, /components\/ui\/toggle-group/);
	assert.match(page, /premium-practice-hero/);
	assert.match(page, /premium-practice-stats/);
	assert.match(page, /premium-exam-controls/);
	assert.match(page, /premium-exam-grid/);
});

test('practice questions dashboard includes real statistics, search and filters', () => {
	assert.match(page, /practiceStats/);
	assert.match(page, /averageScore/);
	assert.match(page, /PRACTICE_FILTERS/);
	assert.match(page, /Search practice exams/);
	assert.match(page, /premium-score-track/);
	assert.match(page, /View Results/);
	assert.match(page, /Continue Exam/);
});

test('practice questions preserves the simplified create-exam dialog', () => {
	assert.match(page, /label="Number of Questions"/);
	assert.match(page, /label="Time Limit \(min\)"/);
	assert.doesNotMatch(page, /Learning Module\(s\)/);
	assert.doesNotMatch(page, /Topics \(optional filter\)/);
});

test('local approved fonts and academic typography are installed', () => {
	assert.ok(existsSync(new URL('../public/fonts/inter-latin-variable.woff2', import.meta.url)));
	assert.ok(existsSync(new URL('../public/fonts/source-serif-4-latin-variable.woff2', import.meta.url)));
	assert.match(readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8'), /import '\.\/index\.css';/);
	assert.ok(existsSync(new URL('../public/fonts/plus-jakarta-sans-latin-variable.woff2', import.meta.url)));
	assert.ok(existsSync(new URL('../public/fonts/plus-jakarta-sans-latin-ext-variable.woff2', import.meta.url)));
	assert.match(html, /\/fonts\/plus-jakarta-sans-latin-variable\.woff2/);
	assert.match(html, /\/fonts\/source-serif-4-latin-variable\.woff2/);
	assert.match(indexCss, /font-family: 'Plus Jakarta Sans Variable'/);
	assert.match(indexCss, /--font-weight-regular: 400;/);
	assert.match(indexCss, /--font-weight-bold: 700;/);
	assert.match(indexCss, /font-family: 'Source Serif 4 Variable'/);
	assert.match(indexCss, /\.font-academic-heading/);
});

test('premium practice layout contains responsive and branded styling', () => {
	assert.match(styles, /linear-gradient\(135deg, #0b1e34 0%, #102540 52%, #173a5d 100%\)/);
	assert.match(styles, /@media \(max-width: 1100px\)/);
	assert.match(styles, /@media \(max-width: 767px\)/);
	assert.match(styles, /premium-filter-item\[data-state='on'\]/);
	assert.match(styles, /premium-exam-grid/);
});
