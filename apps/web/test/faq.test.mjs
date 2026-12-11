import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/pages/Faq.jsx', import.meta.url), 'utf8');

test('FAQ page includes the supplied Milven CFA student FAQs', () => {
	assert.match(source, /const DOCUMENT_FAQS = \[/);
	assert.equal((source.match(/question: "/g) || []).length, 47);
	assert.match(source, /What is the Milven Consulting CFA Student System\?/);
	assert.match(source, /Who can use the system\?/);
	assert.match(source, /What resources are available\?/);
	assert.match(source, /How long does support take to respond\?/);
	assert.match(source, /What information should I include when contacting support\?/);
});

test('FAQ page merges document FAQs with API FAQs and falls back safely', () => {
	assert.match(source, /function mergeFaqs/);
	assert.match(source, /setFaq\(mergeFaqs\(DOCUMENT_FAQS/);
	assert.match(source, /setFaq\(DOCUMENT_FAQS\)/);
	assert.match(source, /api\.get\('\/api\/settings\/faq'\)/);
});
