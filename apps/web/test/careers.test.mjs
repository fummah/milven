import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const careers = read('src/pages/Careers.jsx');
const guides = read('src/pages/careers/careerGuides.jsx');
const guidePage = read('src/pages/CareerGuidePage.jsx');
const app = read('src/App.jsx');

test('career tip cards link to dedicated guide pages instead of drawers', () => {
	assert.match(careers, /careerGuides/);
	assert.match(careers, /to=\{`\/careers\/\$\{item\.slug\}`\}/);
	assert.match(careers, /Read Guide/);
	assert.match(careers, /ArrowRight/);
	assert.doesNotMatch(careers, /<Drawer/);
	assert.doesNotMatch(careers, /setActiveGuide/);
	assert.doesNotMatch(careers, /GuideContent/);
});

test('career guide routes are registered with a shared page', () => {
	assert.match(app, /import CareerGuidePage from '\.\/pages\/CareerGuidePage\.jsx'/);
	assert.match(app, /<Route path="\/careers\/:slug" element=\{<CareerGuidePage \/>\} \/>/);
});

test('career guides preserve all supplied content', () => {
	assert.match(guides, /slug: 'build-your-profile'/);
	assert.match(guides, /slug: 'tailor-your-applications'/);
	assert.match(guides, /slug: 'network-actively'/);
	assert.match(guides, /slug: 'prepare-for-interview'/);
	assert.match(guides, /Profile checklist/);
	assert.match(guides, /Example CV bullet/);
	assert.match(guides, /Before submitting/);
	assert.match(guides, /Example LinkedIn message/);
	assert.match(guides, /Good networking habits/);
	assert.match(guides, /Questions to practise/);
	assert.match(guides, /On the day/);
	assert.match(guides, /Situation/);
	assert.match(guides, /Task/);
	assert.match(guides, /Action/);
	assert.match(guides, /Result/);
});

test('career guide page has back navigation, top spacing, copy actions and related guides', () => {
	assert.match(guidePage, /Back to Careers/);
	assert.match(guidePage, /ArrowLeft/);
	assert.match(guidePage, /window\.scrollTo/);
	assert.match(guidePage, /location\.state\?\.fromCareers/);
	assert.match(guidePage, /navigate\(-1\)/);
	assert.match(guidePage, /navigate\('\/careers'\)/);
	assert.match(guidePage, /copyToClipboard/);
	assert.match(guidePage, /toast\.success/);
	assert.match(guidePage, /<Copy/);
	assert.match(guidePage, /Explore other career guides/);
	assert.match(guidePage, /relatedGuides/);
	assert.match(guidePage, /max-w-\[1400px\]/);
	assert.match(guidePage, /max-w-\[1080px\]/);
});
