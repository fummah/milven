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
	assert.match(source, /setFaq\(mergeFaqs\(DOCUMENT_FAQS, \[\]\)\)/);
	assert.match(source, /api\.get\('\/api\/settings\/faq'\)/);
});

test('FAQ page has a compact hero, live search and category filters', () => {
	assert.match(source, /MILVEN HELP CENTRE/);
	assert.match(source, /How can we help you\?/);
	assert.match(source, /Search frequently asked questions/);
	assert.match(source, /const \[searchQuery, setSearchQuery\]/);
	assert.match(source, /queryTokens/);
	assert.match(source, /highlightText/);
	assert.match(source, /CATEGORY_FILTERS/);
	assert.match(source, /'All Questions'/);
	assert.match(source, /'General'/);
	assert.match(source, /'CFA Courses'/);
	assert.match(source, /'Study Materials'/);
	assert.match(source, /'Exams & Practice'/);
	assert.match(source, /'Subscriptions & Payments'/);
	assert.match(source, /'Technical Support'/);
	assert.match(source, /CATEGORY_OVERRIDES/);
	assert.match(source, /setActiveCategory/);
	assert.match(source, /Clear Filters/);
});

test('FAQ page uses the accessible Radix accordion and support section', () => {
	assert.match(source, /Collapsible/);
	assert.match(source, /CollapsibleTrigger/);
	assert.match(source, /CollapsibleContent/);
	assert.match(source, /<Plus/);
	assert.match(source, /<Minus/);
	assert.match(source, /aria-hidden=\{!open\}/);
	assert.match(source, /Still have questions\?/);
	assert.match(source, /Our support team is here to help\./);
	assert.match(source, /Contact Support/);
	assert.match(source, /Headset/);
	assert.match(source, /max-w-\[1400px\]/);
	assert.match(source, /max-w-\[1280px\]/);
});
