import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const examSpacing = read(`../src/components/exam/exam-spacing.css`);
const answerGroup = read(`../src/components/exam/CompactAnswerGroup.jsx`);
const examTake = read(`../src/pages/ExamTake.jsx`);
const examResult = read(`../src/pages/ExamResult.jsx`);
const examReviewList = read(`../src/components/exam/ExamReviewList.jsx`);
const mistakes = read(`../src/pages/student/StudentMistakes.jsx`);
const revision = read(`../src/pages/student/StudentRevision.jsx`);
const compactReview = read(`../src/components/exam/CompactReviewLayout.jsx`);
const reviewGroups = read(`../src/lib/reviewGroups.js`);

test('shared examination spacing tokens cover the required compact scale', () => {
	for (const token of [
		'--exam-content-font-size: 15px',
		'--exam-content-line-height: 1.5',
		'--exam-option-font-size: 14px',
		'--exam-space-case-to-divider: 8px',
		'--exam-space-divider-to-question: 12px',
		'--exam-space-question-to-options: 8px',
		'--exam-space-between-questions: 16px',
		'--exam-space-paragraph: 8px',
		'--exam-space-block: 12px'
	]) assert.ok(examSpacing.includes(token), token);
});

test('rich examination content uses compact typography, paragraphs and exhibits', () => {
	assert.match(examSpacing, /\.exam-rich-text\s*\{[^}]*font-size:\s*var\(--exam-content-font-size\);[^}]*line-height:\s*var\(--exam-content-line-height\)/s);
	assert.match(examSpacing, /\.exam-rich-text p\s*\{[^}]*margin:\s*0 0 var\(--exam-space-paragraph\);[^}]*line-height:\s*var\(--exam-content-line-height\)/s);
	assert.match(examSpacing, /\.exam-rich-text pre\s*\{[^}]*margin:\s*var\(--exam-space-block\) 0;[^}]*font-size:\s*14px;[^}]*line-height:\s*1\.5/s);
	assert.match(examSpacing, /\.exam-rich-text table\s*\{[^}]*margin:\s*var\(--exam-space-block\) 0;[^}]*font-size:\s*14px/s);
	assert.match(examSpacing, /\.exam-rich-text th,\s*\.exam-rich-text td\s*\{[^}]*font-size:\s*14px/s);
	assert.match(examSpacing, /\.exam-rich-text h1,[\s\S]*\.exam-rich-text h6\s*\{[^}]*font-size:\s*var\(--exam-content-font-size\);[^}]*font-weight:\s*600;[^}]*line-height:\s*var\(--exam-content-line-height\)/s);
	assert.match(examSpacing, /\.exam-rich-text p > strong:only-child\s*\{[^}]*font-weight:\s*600/s);
	assert.match(examSpacing, /\.exam-rich-text hr\s*\{[^}]*margin:\s*8px 0/s);
	assert.match(examSpacing, /\.exam-rich-text p:empty/);
	assert.match(examSpacing, /\.exam-rich-text br \+ br\s*\{[^}]*display:\s*none/s);
	// Redundant breaks are hidden, but paragraphs followed by breaks must stay visible.
	assert.doesNotMatch(examSpacing, /\.exam-rich-text > br \+ :is\(/);
});

test('question stems use 15px, weight 500 and 1.5 line-height across exam surfaces', () => {
	assert.match(examSpacing, /\.exam-rich-text\.exam-stem-text,\s*\.exam-stem-text\s*\{[^}]*font-size:\s*var\(--exam-content-font-size\);[^}]*font-weight:\s*500;[^}]*line-height:\s*var\(--exam-content-line-height\)/s);
	assert.match(examTake, /exam-question-stem exam-stem-text exam-rich-text/);
	assert.match(examTake, /exam-question-card-stem exam-stem-text exam-rich-text/);
	assert.match(examResult, /exam-stem-text exam-rich-text prose/);
});

test('active exam uses the shared case study, divider, question and paper spacing', () => {
	assert.match(examTake, /className="exam-paper"/);
	assert.match(examTake, /className="exam-case-body"/);
	assert.match(examTake, /className="exam-case-text exam-rich-text prose/);
	assert.match(examTake, /className="exam-case-divider"/);
	assert.match(examTake, /className="exam-question-block"/);
	assert.match(examTake, /className="exam-question-head"/);
	assert.match(examTake, /className="exam-question-card-body"/);
	assert.match(examTake, /cleanVignetteHtml/);
	assert.doesNotMatch(examTake, /className="mt-6 border-t border-slate-200"/);
	assert.doesNotMatch(examTake, /className=\{subRenderIdx === 0 \? 'pt-6' : 'py-6'\}/);
	assert.doesNotMatch(examTake, /className="flex items-center justify-between gap-3 mb-4"/);
	assert.doesNotMatch(examTake, /text-base font-medium leading-relaxed/);
	assert.doesNotMatch(examTake, /md:text-\[17px\]/);
});

test('compact answer rows maintain aligned wrapped text and dense target heights', () => {
	assert.match(answerGroup, /min-h-\[44px\]/);
	assert.match(answerGroup, /sm:min-h-\[38px\]/);
	assert.match(answerGroup, /gap-2/);
	assert.match(answerGroup, /px-3 py-1\.5/);
	assert.match(answerGroup, /sm:py-1\.5/);
	assert.match(answerGroup, /border-slate-200\/80/);
	assert.match(answerGroup, /h-4 w-4/);
	assert.match(answerGroup, /w-4 flex-none text-\[14px\] font-semibold leading-\[1\.5\]/);
	assert.match(answerGroup, /exam-option-text min-w-0 flex-1 text-\[14px\] leading-\[1\.5\]/);
	assert.match(answerGroup, /exam-option-text/);
});

test('exam toolbar sticks below the global header, avoids covering questions and stays compact', () => {
	assert.match(examSpacing, /--milven-global-header-height:\s*64px/);
	assert.match(examSpacing, /\.exam-toolbar\s*\{[^}]*position:\s*sticky;[^}]*top:\s*var\(--milven-global-header-height,\s*64px\)/s);
	assert.match(examTake, /className="exam-toolbar sticky backdrop-blur-xl"/);
	assert.match(examTake, /top:\s*'var\(--milven-global-header-height, 64px\)'/);
	assert.match(examTake, /className="exam-toolbar-top border-b border-white\/10"/);
	assert.match(examTake, /className="exam-toolbar-nav"/);
	assert.match(examTake, /toolbarHeight/);
	assert.match(examTake, /window\.scrollTo\(\{ top: Math\.max\(0, top\), behavior: 'smooth' \}\)/);
	assert.match(examSpacing, /\.exam-toolbar-top\s*\{[^}]*padding:\s*8px 14px 6px/s);
	assert.match(examSpacing, /\.exam-toolbar-nav\s*\{[^}]*padding:\s*6px 14px 8px/s);
});

test('result, mistakes and revision review surfaces share the compact rich-text styling', () => {
	assert.match(examResult, /import \{ ExamReviewList, ReviewDetails, fixNestedNumbering \} from '\.\.\/components\/exam\/ExamReviewList\.jsx'/);
	assert.match(examResult, /<ExamReviewList answers=\{answers\} aiHints=\{aiHints\} \/>/);
	assert.match(examReviewList, /exam-stem-text exam-rich-text prose/);
	assert.match(examReviewList, /exam-review-question/);
	assert.match(examReviewList, /exam-review-answer-box/);
	assert.match(examReviewList, /className="exam-paper"/);
	assert.match(examReviewList, /<AIHelpPanel/);
	assert.match(examReviewList, /<MilvenNotesButton/);
	assert.match(mistakes, /CompactReviewQuestionHeader/);
	assert.match(mistakes, /CompactReviewCaseStudy/);
	assert.match(mistakes, /exam-rich-text/);
	assert.match(revision, /CompactReviewQuestionHeader/);
	assert.match(revision, /CompactReviewCaseStudy/);
	assert.match(revision, /exam-rich-text/);
	assert.match(compactReview, /exam-question-card-header compact-question-header/);
	assert.match(compactReview, /compact-review-case-study/);
	assert.match(reviewGroups, /groupReviewEntries/);
});
