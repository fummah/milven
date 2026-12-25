import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clampPerformancePercent, getPerformanceTone } from '../src/lib/performanceBreakdown.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const component = read('../src/components/exam/PerformanceBreakdown.jsx');
const css = read('../src/components/exam/performance-breakdown.css');
const examResult = read('../src/pages/ExamResult.jsx');
const app = read('../src/App.jsx');

test('performance tones follow the red, amber and green thresholds', () => {
	assert.equal(getPerformanceTone(0), 'red');
	assert.equal(getPerformanceTone(49.99), 'red');
	assert.equal(getPerformanceTone(50), 'amber');
	assert.equal(getPerformanceTone(69.99), 'amber');
	assert.equal(getPerformanceTone(70), 'green');
	assert.equal(getPerformanceTone(100), 'green');
	assert.equal(getPerformanceTone(120), 'green');
	assert.equal(getPerformanceTone(-5), 'red');
});

test('progress fills are clamped visually without changing displayed values', () => {
	assert.equal(clampPerformancePercent(0), 0);
	assert.equal(clampPerformancePercent(25), 25);
	assert.equal(clampPerformancePercent(100), 100);
	assert.equal(clampPerformancePercent(140), 100);
	assert.equal(clampPerformancePercent(-10), 0);
	assert.equal(clampPerformancePercent('bad'), 0);
});

test('shared Performance Breakdown renders a Lucide chart heading, aligned columns and wrapped names', () => {
	assert.match(component, /export function PerformanceBreakdown/);
	assert.match(component, /ChartColumnIncreasing/);
	assert.match(component, /Performance Breakdown/);
	assert.match(component, /Academic Area/);
	assert.match(component, /Performance/);
	assert.match(component, /Score/);
	assert.match(component, /Points/);
	assert.match(component, /performance-breakdown-grid/);
	assert.match(component, /performance-breakdown-row--\$\{level\}/);
	assert.match(component, /<ChevronRight/);
	assert.match(component, /aria-expanded=\{expandable \? expanded : undefined\}/);
	assert.match(component, /aria-controls=\{expandable \? controlsId : undefined\}/);
	assert.match(component, /toggleExpanded\(setExpandedVolumes, volumeKey\)/);
	assert.match(component, /toggleExpanded\(setExpandedModules, moduleKey\)/);
	assert.doesNotMatch(component, /<Progress|<Collapse|truncate|ellipsis|style=\{\{ width: 1[5-8]0/);
});

test('performance rows keep actual academic names, percentages and earned/available points', () => {
	assert.match(component, /const name = item\?\.name \|\| 'Unknown'/);
	assert.match(component, /const percent = item\?\.percent \?\? 0/);
	assert.match(component, /const earned = item\?\.correct \?\? 0/);
	assert.match(component, /const total = item\?\.total \?\? 0/);
	assert.match(component, /\{percent\}%/);
	assert.match(component, /\{earned\} \/ \{total\}/);
	assert.match(component, /\{\(volume\?\.modules \|\| \[\]\)\.map/);
	assert.match(component, /\{\(module\?\.topics \|\| \[\]\)\.map/);
	assert.match(component, /style=\{\{ width: `\$\{fillWidth\}%` \}\}/);
});

test('CSS uses one shared grid column template with identical fixed-width tracks', () => {
	assert.match(css, /\.performance-breakdown-grid\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0, 1fr\)\s*var\(--pb-track-width\)\s*var\(--pb-score-width\)\s*var\(--pb-marks-width\);/s);
	assert.match(css, /--pb-track-width:\s*clamp\(120px, 22vw, 228px\)/);
	assert.match(css, /\.performance-breakdown-track\s*\{[^}]*width:\s*100%;[^}]*height:\s*7px;[^}]*background:\s*var\(--pb-track\);/s);
	assert.match(css, /\.performance-breakdown-fill\s*\{[^}]*height:\s*100%;[^}]*background:\s*var\(--pb-tone-fill\);/s);
	assert.match(css, /\.performance-breakdown-row--volume\s*\{[^}]*min-height:\s*44px;/s);
	assert.match(css, /\.performance-breakdown-row--module\s*\{[^}]*min-height:\s*42px;/s);
	assert.match(css, /\.performance-breakdown-row--topic\s*\{[^}]*min-height:\s*38px;/s);
});

test('CSS indents only academic names and preserves aligned performance columns', () => {
	assert.match(css, /\.performance-breakdown-row--module \.performance-breakdown-name\s*\{[^}]*padding-left:\s*var\(--pb-indent\);/s);
	assert.match(css, /\.performance-breakdown-row--topic \.performance-breakdown-name\s*\{[^}]*padding-left:\s*calc\(21px \+ var\(--pb-indent\) \* 2\);/s);
	assert.doesNotMatch(css, /\.performance-breakdown-row--(?:module|topic)\s+(?:\.performance-breakdown-performance|\.performance-breakdown-score|\.performance-breakdown-marks)/);
	assert.match(css, /\.performance-breakdown-name-text\s*\{[^}]*overflow-wrap:\s*anywhere;[^}]*word-break:\s*break-word;/s);
	assert.match(css, /\.performance-breakdown-score,\s*\.performance-breakdown-marks\s*\{[^}]*text-align:\s*right;[^}]*font-variant-numeric:\s*tabular-nums;/s);
	assert.match(css, /\.performance-breakdown-performance\s*\{[^}]*width:\s*100%;/s);
});

test('CSS supports semantic tones, subtle hierarchy surfaces and responsive mobile tracks', () => {
	assert.match(css, /\.performance-breakdown-tone--red\s*\{[^}]*--pb-tone-fill:\s*hsl\(var\(--destructive\)\);[^}]*--pb-tone-text:\s*#b91c1c;/s);
	assert.match(css, /\.performance-breakdown-tone--amber\s*\{[^}]*--pb-tone-fill:\s*hsl\(var\(--accent\)\);[^}]*--pb-tone-text:\s*#a16207;/s);
	assert.match(css, /\.performance-breakdown-tone--green\s*\{[^}]*--pb-tone-fill:\s*#16a34a;[^}]*--pb-tone-text:\s*#15803d;/s);
	assert.match(css, /\.performance-breakdown-row:hover\s*\{[^}]*background:/s);
	assert.match(css, /\.performance-breakdown-row:focus-visible\s*\{[^}]*outline:/s);
	assert.match(css, /\.performance-breakdown-children\s*\{[^}]*background:\s*var\(--pb-child-surface\);/s);
	assert.match(css, /@media \(max-width: 640px\)\s*\{[\s\S]*grid-template-areas:\s*"name name name"\s*"performance score marks";/s);
	assert.match(css, /box-sizing:\s*border-box;[\s\S]*max-width:\s*100%;/s);
});

test('ExamResult uses the shared breakdown for every examination result route', () => {
	assert.match(examResult, /import \{ PerformanceBreakdown \} from '\.\.\/components\/exam\/PerformanceBreakdown\.jsx'/);
	assert.match(examResult, /\{analyticsTree\.length > 0 && !hasPendingConstructed && \(/);
	assert.match(examResult, /<PerformanceBreakdown tree=\{analyticsTree\} \/>/);
	assert.equal((examResult.match(/<PerformanceBreakdown/g) || []).length, 1);
	assert.match(app, /<Route path="exams\/result\/:attemptId" element=\{<ExamResult \/>\} \/>/);
	assert.match(app, /<Route path="\/exams\/result\/:attemptId" element=\{<ExamResult \/>\} \/>/);
});
