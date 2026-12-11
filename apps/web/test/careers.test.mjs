import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/pages/Careers.jsx', import.meta.url), 'utf8');

test('career tip cards open the four full guides', () => {
	assert.match(source, /const careerGuides = \[/);
	assert.match(source, /title: 'Build Your Profile'/);
	assert.match(source, /title: 'Tailor Your Application'/);
	assert.match(source, /title: 'Network Actively'/);
	assert.match(source, /title: 'Prepare for Interview'/);
	assert.match(source, /setActiveGuide\(guide\)/);
	assert.match(source, /<Drawer/);
	assert.match(source, /role="button"/);
});

test('career guides include the supplied checklists and examples', () => {
	assert.match(source, /Profile checklist/);
	assert.match(source, /Example CV bullet/);
	assert.match(source, /Before submitting/);
	assert.match(source, /Example LinkedIn message/);
	assert.match(source, /Good networking habits/);
	assert.match(source, /Questions to practise/);
	assert.match(source, /On the day/);
	assert.match(source, /Situation/);
	assert.match(source, /Task/);
	assert.match(source, /Action/);
	assert.match(source, /Result/);
});
