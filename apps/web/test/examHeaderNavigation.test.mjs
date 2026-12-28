import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const layout = read('../src/pages/student/StudentLayout.jsx');
const indexCss = read('../src/index.css');
const examTake = read('../src/pages/ExamTake.jsx');
const examSpacing = read('../src/components/exam/exam-spacing.css');
const scientificCalculator = read('../src/components/exam/ScientificCalculator.jsx');

test('student exam take pages remove duplicate page padding and sit below the global header', () => {
	assert.match(app, /const isExamTakePage = \/\^\\\/student\\\/\(\?:exam\|exams\\\/take\)\\\/\//);
	assert.match(app, /isExamTakePage \? \{ padding: 0, maxWidth: '100%', width: '100%', overflow: 'visible' \}/);
	assert.match(layout, /const isExamTakeRoute = \/\^\\\/student\\\/\(\?:exam\|exams\\\/take\)\\\/\//);
	assert.match(layout, /student-portal-content-exam/);
	assert.match(layout, /\{isMobile && !isExamTakeRoute && !secureExamActive && \(/);
	assert.match(indexCss, /\.student-portal-content\.student-portal-content-exam\s*\{[^}]*padding:\s*8px 10px 12px/s);
	assert.match(indexCss, /@media \(min-width: 992px\)\s*\{\s*\.student-portal-content\.student-portal-content-exam\s*\{[^}]*padding:\s*8px 16px 16px/s);
});

test('standalone item-set navigation section is removed from the exam paper', () => {
	assert.doesNotMatch(examTake, /\{\/\* Page indicator \*\/\}/);
	assert.doesNotMatch(examTake, /\{\/\* Bottom Pagination \*\/\}/);
	assert.doesNotMatch(examTake, /Showing questions/);
	assert.doesNotMatch(examTake, /Page \{currentPage \+ 1\} of \{totalPages\}/);
	assert.doesNotMatch(examTake, /<Button[\s\S]{0,120}Previous/);
});

test('previous and next controls live inside the examination toolbar with preserved disabled rules', () => {
	assert.match(examTake, /aria-label="Previous"/);
	assert.match(examTake, /aria-label="Next"/);
	assert.match(examTake, /disabled=\{currentPage <= 0\}/);
	assert.match(examTake, /onClick=\{\(\) => setCurrentPage\(\(p\) => Math\.max\(0, p - 1\)\)\}/);
	assert.match(examTake, /disabled=\{currentPage >= totalPages - 1\}/);
	assert.match(examTake, /onClick=\{\(\) => setCurrentPage\(\(p\) => Math\.min\(totalPages - 1, p \+ 1\)\)\}/);
	const previousIndex = examTake.indexOf('aria-label="Previous"');
	const nextIndex = examTake.indexOf('aria-label="Next"');
	const toolbarNavStart = examTake.indexOf('className="exam-toolbar-nav"');
	const toolbarEnd = examTake.indexOf('className="exam-toolbar-progress"');
	assert.ok(toolbarNavStart > -1 && previousIndex > toolbarNavStart && nextIndex > previousIndex && nextIndex < toolbarEnd);
});

test('item-set position indicator is rendered inside the case-study heading', () => {
	assert.match(examTake, /<span className="exam-case-indicator">Item Set \{currentPage \+ 1\} of \{totalPages\}<\/span>/);
	assert.match(examTake, /exam-question-card-header flex items-center justify-between/);
	assert.match(examTake, /Case Study \{vignetteGroupNumber\}/);
});

test('examination toolbar keeps a compact two-row layout with all required controls', () => {
	assert.match(examTake, /exam-toolbar-top border-b border-white\/10/);
	assert.match(examTake, /exam-toolbar-row/);
	assert.match(examTake, /exam-toolbar-identity/);
	assert.match(examTake, /exam-toolbar-icon/);
	assert.match(examTake, /exam-toolbar-label/);
	assert.match(examTake, /exam-toolbar-title/);
	assert.match(examTake, /exam-toolbar-timer/);
	assert.match(examTake, /size=\{28\}/);
	assert.match(examTake, /exam-toolbar-nav-row/);
	assert.match(examTake, /exam-toolbar-pills/);
	assert.match(examTake, /exam-toolbar-answered/);
	assert.match(examTake, /aria-label="Calculator"/);
	assert.match(examTake, /onClick=\{\(\) => setShowCalc\(!showCalc\)\}/);
	assert.match(examTake, /aria-label=\{timeUp \? "Time's up" : 'Submit Exam'\}/);
	assert.match(examTake, /exam-toolbar-progress/);
});

test('toolbar, case-study heading and responsive rules match the compact design targets', () => {
	assert.match(examSpacing, /\.exam-toolbar\s*\{[^}]*top:\s*var\(--milven-global-header-height,\s*64px\)/s);
	assert.match(examSpacing, /\.exam-toolbar-top\s*\{[^}]*padding:\s*8px 14px 6px/s);
	assert.match(examSpacing, /\.exam-toolbar-nav\s*\{[^}]*padding:\s*6px 14px 8px/s);
	assert.match(examSpacing, /\.exam-toolbar-title\s*\{[^}]*font-size:\s*17px !important/s);
	assert.match(examSpacing, /@media \(min-width: 640px\)\s*\{[\s\S]*\.exam-toolbar-title\s*\{[^}]*font-size:\s*18px !important/s);
	assert.match(examSpacing, /\.exam-nav-btn\s*\{[^}]*height:\s*36px/s);
	assert.match(examSpacing, /\.exam-submit-btn\s*\{[^}]*height:\s*36px/s);
	assert.match(examSpacing, /\.exam-toolbar-icon-btn\s*\{[^}]*width:\s*36px;\s*height:\s*36px/s);
	assert.match(examSpacing, /\.exam-question-card-header\s*\{[^}]*padding:\s*7px 14px/s);
	assert.match(examSpacing, /\.exam-case-indicator\s*\{[^}]*font-size:\s*12px/s);
	assert.match(examSpacing, /\.exam-toolbar-pills\s*\{[^}]*overflow-x:\s*auto/s);
	assert.match(examSpacing, /\.exam-toolbar-pills\s*\{[^}]*overflow-y:\s*hidden/s);
	assert.match(examSpacing, /\.exam-toolbar-pills\s*\{[^}]*padding:\s*4px 2px/s);
	assert.match(examSpacing, /\.exam-toolbar-pills\s*\{[^}]*min-height:\s*44px/s);
	assert.match(examSpacing, /\.exam-toolbar-pills\s*\{[^}]*line-height:\s*1/s);
	assert.match(examSpacing, /\.exam-toolbar-pills-row\s*\{[^}]*min-height:\s*36px/s);
	assert.match(examTake, /inline-flex min-w-9 h-9 items-center justify-center rounded-lg px-2 text-xs font-semibold leading-none/);
	assert.match(examTake, /bg-gradient-to-br from-emerald-400 to-emerald-600 text-white/);
	assert.match(examTake, /bg-white\/20 text-white ring-2 ring-cyan-400/);
	assert.match(examTake, /bg-white\/10 text-white\/70 hover:bg-white\/20/);
	assert.match(examSpacing, /@media \(max-width: 639px\)\s*\{[\s\S]*\.exam-toolbar-row\s*\{[^}]*flex-wrap:\s*nowrap/s);
	assert.match(examSpacing, /\.exam-question-card-header \.exam-case-answered\s*\{[^}]*display:\s*none !important/s);
});

test('toolbar scroll-to-question clears both global header and sticky toolbar', () => {
	assert.match(examTake, /const headerHeight = parseFloat\(getComputedStyle\(document\.documentElement\)\.getPropertyValue\('--milven-global-header-height'\)\) \|\| 64;/);
	assert.match(examTake, /const toolbarHeight = document\.querySelector\('\.exam-toolbar'\)\?\.getBoundingClientRect\(\)\.height \|\| 0;/);
	assert.match(examTake, /window\.scrollTo\(\{ top: Math\.max\(0, top\), behavior: 'smooth' \}\)/);
});

test('sticky exam header accounts for the rendered global header height and stacks above question content', () => {
	assert.match(examSpacing, /\.exam-toolbar\s*\{[^}]*position:\s*-webkit-sticky;[^}]*position:\s*sticky;[^}]*top:\s*var\(--milven-global-header-height,\s*64px\);[^}]*z-index:\s*var\(--z-sticky\);/s);
	assert.match(examSpacing, /\.exam-workspace\s*\{[^}]*overflow:\s*visible;/s);
	assert.match(examSpacing, /\.exam-calculator-panel\s*\{[^}]*position:\s*absolute;[^}]*top:\s*100%;[^}]*right:\s*12px;[^}]*z-index:\s*var\(--z-sticky-panel\);/s);
	assert.doesNotMatch(examSpacing, /\.exam-toolbar-actions\s*\{[^}]*position:\s*relative/s);
	assert.match(examSpacing, /\.exam-question-block,[\s\S]*scroll-margin-top:\s*calc\(var\(--milven-global-header-height,\s*64px\) \+ var\(--exam-toolbar-clearance,\s*112px\)\)/s);
	assert.match(examTake, /className="exam-workspace min-h-screen/);
	assert.match(examTake, /const header = document\.querySelector\('\.ant-layout-header\.milven-global-header'\);/);
	assert.match(examTake, /new ResizeObserver\(updateHeaderOffset\)/);
	assert.match(examTake, /document\.documentElement\.style\.setProperty\('--milven-global-header-height'/);
	assert.match(scientificCalculator, /className="exam-calculator-panel"/);
	assert.match(app, /isExamTakePage \? \{ padding: 0, maxWidth: '100%', width: '100%', overflow: 'visible' \}/);
	assert.match(indexCss, /\.student-portal-content\.student-portal-content-exam\s*\{[^}]*overflow:\s*visible !important;/s);
});
