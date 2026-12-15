import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const examSpacing = read('../src/components/exam/exam-spacing.css');
const answerGroup = read('../src/components/exam/CompactAnswerGroup.jsx');
const examTake = read('../src/pages/ExamTake.jsx');
const examResult = read('../src/pages/ExamResult.jsx');
const mistakes = read('../src/pages/student/StudentMistakes.jsx');
const revision = read('../src/pages/student/StudentRevision.jsx');

test('shared examination spacing tokens cover the required spacing scale', () => {
	for (const token of [
		'--exam-space-case-to-divider: 10px',
		'--exam-space-divider-to-question: 14px',
		'--exam-space-question-to-options: 10px',
		'--exam-space-between-questions: 19px',
		'--exam-space-paragraph: 10px'
	]) assert.ok(examSpacing.includes(token), token);
});

test('rich examination content uses scoped, compact paragraph/exhibit spacing', () => {
	assert.match(examSpacing, /\.exam-rich-text p\s*\{[^}]*margin:\s*0 0 var\(--exam-space-paragraph\)/s);
	assert.match(examSpacing, /\.exam-rich-text p\s*\{[^}]*line-height:\s*1\.55/s);
	assert.match(examSpacing, /\.exam-rich-text pre\s*\{[^}]*margin:\s*var\(--exam-space-block\) 0/s);
	assert.match(examSpacing, /\.exam-rich-text table\s*\{[^}]*margin:\s*var\(--exam-space-block\) 0/s);
	assert.match(examSpacing, /\.exam-rich-text hr\s*\{[^}]*margin:\s*10px 0/s);
	assert.match(examSpacing, /\.exam-rich-text p:empty/);
	assert.match(examSpacing, /\.exam-rich-text br \+ br\s*\{[^}]*display:\s*none/s);
	// Redundant breaks are hidden, but paragraphs followed by breaks must stay visible.
	assert.doesNotMatch(examSpacing, /\.exam-rich-text > br \+ :is\(/);
});

test('active exam uses the shared case study, divider, question and paper spacing', () => {
	assert.match(examTake, /className="exam-paper"/);
	assert.match(examTake, /className="exam-case-body"/);
	assert.match(examTake, /className="exam-rich-text prose/);
	assert.match(examTake, /className="exam-case-divider"/);
	assert.match(examTake, /className="exam-question-block"/);
	assert.match(examTake, /className="exam-question-head"/);
	assert.match(examTake, /className="exam-question-card-body"/);
	assert.match(examTake, /cleanVignetteHtml/);
	assert.doesNotMatch(examTake, /className="mt-6 border-t border-slate-200"/);
	assert.doesNotMatch(examTake, /className=\{subRenderIdx === 0 \? 'pt-6' : 'py-6'\}/);
	assert.doesNotMatch(examTake, /className="flex items-center justify-between gap-3 mb-4"/);
	assert.doesNotMatch(examTake, /className="text-sm md:text-base text-slate-500 font-medium mb-6 prose/);
	assert.doesNotMatch(examTake, /className="text-lg text-slate-800 font-medium mb-6 prose/);
});

test('compact answer rows maintain aligned wrapped text and target heights', () => {
	assert.match(answerGroup, /min-h-\[44px\]/);
	assert.match(answerGroup, /sm:min-h-\[40px\]/);
	assert.match(answerGroup, /gap-2/);
	assert.match(answerGroup, /px-3 py-1\.5/);
	assert.match(answerGroup, /sm:py-2/);
	assert.match(answerGroup, /exam-option-text/);
	assert.match(answerGroup, /w-\[17px\] flex-none text-\[15px\] font-semibold leading-6/);
});

test('exam toolbar sticks below the global header and stays compact', () => {
	assert.match(examSpacing, /--milven-global-header-height:\s*64px/);
	assert.match(examSpacing, /\.exam-toolbar\s*\{[^}]*position:\s*sticky;[^}]*top:\s*var\(--milven-global-header-height,\s*64px\)/s);
	assert.match(examTake, /className="exam-toolbar sticky z-50 backdrop-blur-xl"/);
	assert.match(examTake, /top:\s*'var\(--milven-global-header-height, 64px\)'/);
	assert.match(examTake, /className="exam-toolbar-top border-b border-white\/10"/);
	assert.match(examTake, /className="exam-toolbar-nav"/);
	assert.match(examSpacing, /\.exam-toolbar-top\s*\{[^}]*padding:\s*7px 12px/s);
	assert.match(examSpacing, /\.exam-toolbar-nav\s*\{[^}]*padding:\s*7px 12px/s);
});

test('result, mistakes and revision review surfaces share the compact rich-text styling', () => {
	assert.match(examResult, /import '\.\.\/components\/exam\/exam-spacing\.css'/);
	assert.match(examResult, /className="exam-rich-text prose/);
	assert.match(examResult, /exam-review-question/);
	assert.match(examResult, /exam-review-answer-box/);
	assert.match(examResult, /className="exam-paper"/);
	assert.match(mistakes, /exam-question-card-header/);
	assert.match(mistakes, /exam-rich-text/);
	assert.match(revision, /exam-question-card-header/);
	assert.match(revision, /exam-rich-text/);
});
