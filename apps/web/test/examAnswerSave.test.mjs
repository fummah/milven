import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const examTake = readFileSync(new URL('../src/pages/ExamTake.jsx', import.meta.url), 'utf8');
const richTextEditor = readFileSync(new URL('../src/components/RichTextEditor.jsx', import.meta.url), 'utf8');
const exams = readFileSync(new URL('../../server/src/routes/exams.js', import.meta.url), 'utf8');

test('exam answers only count after confirmed persistence and expose failed-save retry', () => {
	assert.match(examTake, /function AnswerSaveStatus/);
	assert.ok((examTake.match(/<AnswerSaveStatus/g) || []).length >= 2);
	assert.match(examTake, /const isAnswered = isAnswerConfirmed\(ans\);/);
	assert.match(examTake, /const caseStudyAnswered = vignetteItems\.every\(/);
	assert.match(examTake, /const draftsSaved = await saveAllConstructedDrafts\(\);/);
	assert.match(examTake, /if \(!results\.every\(Boolean\)\) return false;/);
	assert.ok((examTake.match(/answerSaveStatesRef\.current\)\.some\(state => state === 'error'\)/g) || []).length >= 2);
	assert.match(richTextEditor, /export function RichTextEditor\(\{ value, onChange, onBlur,/);
	assert.match(richTextEditor, /onBlur\?\.\(html\);/);
	assert.match(examTake, /onBlur=\{\(value\) => \{\s*onSaveTextAnswer\(/);
});

test('exam answer save and submit routes no longer require an active subscription', () => {
	assert.match(exams, /router\.post\('\/attempts\/:attemptId\/answers', requireAuth\(\), async/);
	assert.match(exams, /router\.post\('\/attempts\/:attemptId\/submit', requireAuth\(\), async/);
	assert.doesNotMatch(exams, /router\.post\('\/attempts\/:attemptId\/answers', requireAuth\(\), maybeRequireSubscription/);
	assert.doesNotMatch(exams, /router\.post\('\/attempts\/:attemptId\/submit', requireAuth\(\), maybeRequireSubscription/);
});
