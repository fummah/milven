import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	formatVolumePercent,
	getVolumeFillPercent,
	getVolumeTone,
	isVolumeAttempted,
	sortDashboardVolumes
} from '../src/lib/volumePerformance.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const dashboard = read('../src/pages/student/StudentDashboard.jsx');
const dashboardCss = read('../src/pages/student/student-dashboard.css');
const serverExams = read('../../server/src/routes/exams.js');

const sampleVolumes = [
	{ id: 'v1', name: 'Ethics', order: 1, attempted: true, percent: 80, modules: [] },
	{ id: 'v2', name: 'Quantitative Methods', order: 2, attempted: true, percent: 45, modules: [] },
	{ id: 'v3', name: 'Economics', order: 3, attempted: false, percent: null, modules: [] },
	{ id: 'v4', name: 'Financial Reporting', order: 4, attempted: true, percent: 60, modules: [] },
	{ id: 'v5', name: 'Corporate Issuers', order: 5, attempted: false, percent: null, modules: [] }
];

test('dashboard volume filters sort attempted volumes correctly and keep unattempted volumes visible after them', () => {
	assert.deepEqual(sortDashboardVolumes(sampleVolumes, 'weakest').map(v => v.id), ['v2', 'v4', 'v1', 'v3', 'v5']);
	assert.deepEqual(sortDashboardVolumes(sampleVolumes, 'strongest').map(v => v.id), ['v1', 'v4', 'v2', 'v3', 'v5']);
});

test('volume and module formatting uses Not attempted instead of 0% and preserves semantic tones', () => {
	assert.equal(isVolumeAttempted({ attempted: false, percent: null }), false);
	assert.equal(formatVolumePercent({ attempted: false, percent: null }), 'Not attempted');
	assert.equal(getVolumeFillPercent({ attempted: false, percent: null }), 0);
	assert.equal(getVolumeTone({ attempted: false, percent: null }), 'muted');

	assert.equal(formatVolumePercent({ attempted: true, percent: 0 }), '0%');
	assert.equal(getVolumeTone({ attempted: true, percent: 0 }), 'red');
	assert.equal(getVolumeTone({ attempted: true, percent: 55 }), 'amber');
	assert.equal(getVolumeTone({ attempted: true, percent: 72 }), 'green');
	assert.equal(getVolumeFillPercent({ attempted: true, percent: 120 }), 100);
});

test('dashboard Volume Performance card replaces the flat topic list with collapsed expandable volumes and modules', () => {
	for (const text of [
		'Volume Performance',
		'Based on your examination results',
		'Weakest volumes',
		'Strongest volumes',
		'View full performance analysis',
		'student-volume-toggle',
		'student-volume-modules',
		'aria-expanded={expanded}'
	]) {
		assert.ok(dashboard.includes(text), `${text} is present`);
	}
	for (const oldText of [
		'Topic Performance',
		'Based on your exam answers by topic',
		'Weakest topics',
		'Strongest topics',
		'View full topic analysis'
	]) {
		assert.ok(!dashboard.includes(oldText), `${oldText} is removed`);
	}
	assert.match(dashboard, /const \[expandedVolumes, setExpandedVolumes\] = useState\(\(\) => new Set\(\)\)/);
	assert.match(dashboard, /sortDashboardVolumes\(volumes, volumeTab\);/);
	assert.match(dashboard, /analytics\?\.volumePerformance/);
	assert.match(dashboard, /toggleVolume\(volumeId\)/);
	assert.match(dashboard, /formatVolumePercent\(volume\)/);
	assert.match(dashboard, /formatVolumePercent\(module\)/);
	assert.match(dashboard, /getVolumeFillPercent\(module\)/);
	assert.doesNotMatch(dashboard, /\.topicPerformance\b/);
});

test('Volume Performance styling provides smooth accordion transitions, equal tracks, semantic colours and compact spacing', () => {
	assert.match(dashboardCss, /\.student-volume-modules\s*\{[^}]*display:\s*grid;[^}]*grid-template-rows:\s*0fr;[^}]*transition:\s*grid-template-rows 220ms ease, opacity 180ms ease;/s);
	assert.match(dashboardCss, /\.student-volume-modules\.is-expanded\s*\{[^}]*grid-template-rows:\s*1fr;/s);
	assert.match(dashboardCss, /\.student-volume-track\s*\{[^}]*width:\s*100%;[^}]*height:\s*6px;[^}]*border-radius:\s*999px;/s);
	assert.match(dashboardCss, /\.student-volume-fill\.is-green[\s\S]*?\.student-volume-fill\.is-amber[\s\S]*?\.student-volume-fill\.is-red/);
	assert.match(dashboardCss, /\.student-volume-modules-list\s*\{[^}]*padding:\s*1px 10px 10px 36px;/s);
});

test('analytics endpoint builds subscribed-level volume performance with points-based aggregation', () => {
	assert.match(serverExams, /import \{ buildVolumePerformance \} from '\.\.\/lib\/academicPerformance\.js'/);
	assert.match(serverExams, /const subscribedLevel = userLevel \|\| enrollments\.find\(\(e\) => e\.course\?\.level\)\?\.course\?\.level \|\| null;/);
	assert.match(serverExams, /e\.course\.level === subscribedLevel/);
	assert.match(serverExams, /\.\.\.\(subscribedLevel \? \{ level: subscribedLevel \} : \{\}\)/);
	assert.match(serverExams, /volumePerformance: emptyVolumePerformance/);
	assert.match(serverExams, /const volumePerformance = buildVolumePerformance\(/);
	assert.match(serverExams, /\n\s*volumePerformance,/);
});
