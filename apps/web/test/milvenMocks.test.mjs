import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/student/StudentMilvenMocks.jsx', import.meta.url), 'utf8');
const exams = readFileSync(new URL('../../server/src/routes/exams.js', import.meta.url), 'utf8');

test('scheduled mock endpoint selects real administrator fields', () => {
	assert.match(exams, /router\.get\('\/mock\/me\/scheduled', requireAuth\(\), async/);
	assert.match(exams, /scheduledBy: \{ select: \{ id: true, email: true, firstName: true, lastName: true \} \}/);
	assert.doesNotMatch(exams, /scheduledBy: \{ select: \{ name: true \} \}/);
});

test('Milven Mocks distinguishes loading, empty, success and failure states', () => {
	assert.match(page, /api\.get\('\/api\/exams\/mock\/me\/scheduled'\)/);
	assert.match(page, /<Skeleton className="h-10 w-10 rounded-xl" \/>/);
	assert.match(page, /No Milven mock exams yet/);
	assert.match(page, /Your administrator will assign mock exams here when they are available\./);
	assert.match(page, /Unable to load mock exams/);
	assert.match(page, /We couldn't retrieve your assigned mock examinations\. Please try again\./);
	assert.match(page, /\{loading \? 'Retrying\.\.\.' : 'Retry'\}/);
	assert.match(page, /loadError \? null : \(/);
});

test('Milven Mocks avoids duplicate initial requests and preserves fetched data on failure', () => {
	assert.match(page, /let initialScheduledMocksRequest = null;/);
	assert.match(page, /getInitialScheduledMocks\(\)/);
	assert.match(page, /const initialLoadStartedRef = useRef\(false\)/);
	assert.match(page, /if \(!initialLoadStartedRef\.current\)/);
	assert.match(page, /onClick=\{\(\) => loadData\(true\)\}/);
	assert.doesNotMatch(page, /catch[\s\S]{0,300}setMockExams\(\[\]\)/);
});
