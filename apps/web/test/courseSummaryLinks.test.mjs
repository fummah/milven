import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const metric = read('src/components/student/MilvenAcademicMetric.jsx');
const featured = read('src/components/student/MilvenFeaturedCourseCard.jsx');
const catalogue = read('src/components/student/MilvenCatalogueCourseCard.jsx');
const courses = read('src/pages/student/StudentCourses.jsx');
const css = read('src/pages/student/student-courses.css');
const summaries = read('src/pages/student/StudentSummarySheets.jsx');

test('academic metrics render as shared soft pill links with chevrons and accessible labels', () => {
	assert.match(metric, /import \{ ChevronRight \} from 'lucide-react';/);
	assert.match(metric, /import \{ Link \} from 'react-router-dom';/);
	assert.match(metric, /const interactive = Boolean\(to\);/);
	assert.match(metric, /const accessibleLabel = ariaLabel \? `\$\{ariaLabel\}: \$\{accessibleValue\}` : `\$\{label\}: \$\{accessibleValue\}`;/);
	assert.match(metric, /<Link\s+to=\{to\}\s+className=\{classes\}\s+aria-label=\{accessibleLabel\}/s);
	assert.match(metric, /<ChevronRight className="milven-academic-metric-chevron"/);
	assert.match(metric, /milven-academic-metric-label">\{label\}<\/span>/);
	assert.match(metric, /milven-academic-metric-value/);
	assert.match(metric, /aria-label=\{accessibleLabel\}/);
});

test('course card metric pills use pill radii, soft surfaces, gold icons, bold values and gentle hover states', () => {
	assert.match(css, /\.milven-academic-metric\s*\{[^}]*gap:\s*7px;[^}]*height:\s*40px;[^}]*border:\s*1px solid #e4e9f1;[^}]*border-radius:\s*999px;[^}]*background:\s*#f8fafc;[^}]*transition:\s*background-color 180ms ease, border-color 180ms ease, color 180ms ease, box-shadow 180ms ease;/s);
	assert.match(css, /\.milven-academic-metric-icon\s*\{[^}]*color:\s*var\(--sc-gold\);/s);
	assert.match(css, /\.milven-academic-metric-label\s*\{[^}]*color:\s*#5d6f87;[^}]*font-weight:\s*500;/s);
	assert.match(css, /\.milven-academic-metric-value\s*\{[^}]*color:\s*var\(--sc-navy\);[^}]*font-size:\s*14px;[^}]*font-weight:\s*700;/s);
	assert.match(css, /\.milven-academic-metric\.is-interactive:hover\s*\{[^}]*border-color:\s*#e4cf98;[^}]*background:\s*#fff8e8;[^}]*box-shadow:\s*0 2px 6px -4px rgba\(200, 150, 30, 0\.28\);/s);
	assert.match(css, /\.milven-academic-metric\.is-interactive:focus-visible\s*\{[^}]*outline:\s*2px solid #c9a227;[^}]*outline-offset:\s*2px;/s);
	assert.match(css, /\.milven-academic-metric-chevron\s*\{[^}]*color:\s*#9aa8ba;[^}]*transition:\s*color 180ms ease, transform 180ms ease;/s);
	assert.match(css, /\.milven-academic-metric\.is-interactive:hover \.milven-academic-metric-chevron\s*\{[^}]*transform:\s*translateX\(2px\);/s);
	assert.match(css, /@media \(max-width: 767px\)[\s\S]*\.milven-academic-metric\s*\{[^}]*height:\s*38px;/s);
	assert.doesNotMatch(css, /\.milven-academic-metric[^{]*\{[^}]*box-shadow:\s*0 (?:8|10|12|14|16|20|24)px/s);
});

test('enrolled featured course cards link Modules and Volumes to the selected course Summary Sheets', () => {
	assert.match(featured, /function summarySheetsHref\(courseId, focus\)/);
	assert.match(featured, /if \(!courseId\) return undefined;/);
	assert.match(featured, /`\/student\/summary-sheets\?courseId=\$\{encodeURIComponent\(courseId\)\}&focus=\$\{focus\}`/);
	assert.match(featured, /const modulesHref = summarySheetsHref\(course\.id, 'modules'\);/);
	assert.match(featured, /const volumesHref = summarySheetsHref\(course\.id, 'volumes'\);/);
	assert.match(featured, /to=\{modulesHref\}/);
	assert.match(featured, /to=\{volumesHref\}/);
	assert.match(featured, /ariaLabel=\{`Browse modules for \$\{course\.name\}`\}/);
	assert.match(featured, /ariaLabel=\{`Browse volumes for \$\{course\.name\}`\}/);
	assert.doesNotMatch(featured, /to="\/student\/summary-sheets"/);
	assert.doesNotMatch(featured, /CFA Level|LEVEL1|LEVEL2|LEVEL3/);
	assert.doesNotMatch(featured, /value=\{?[0-9]+\}?/);
	assert.match(featured, /<article className="milven-featured-course-card">/);
	assert.match(featured, /<Link\s+to=\{`\/student\/learning\?courseId=\$\{encodeURIComponent\(course\.id\)\}`\}/s);
	assert.doesNotMatch(featured, /\/student\/learn\//);
	assert.match(featured, /<\/Link>\s*<div className="milven-featured-course-info">/);
	assert.match(catalogue, /<MilvenAcademicMetric\s+compact/s);
	assert.doesNotMatch(catalogue, /summary-sheets/);
});

test('course cards use actual course IDs and counts without changing course filtering data flow', () => {
	assert.match(courses, /buildUnifiedCourses/);
	assert.match(courses, /filterAvailableCourses/);
	assert.match(courses, /loadCoursesAcademicMetrics/);
	assert.match(featured, /metrics\?\.modules/);
	assert.match(featured, /metrics\?\.volumes/);
	assert.match(featured, /course\.id/);
});

test('summary sheets page honours the courseId and modules/volumes focus mode using existing filters', () => {
	assert.match(summaries, /courseId: searchParams\.get\('courseId'\) \|\| ''/);
	assert.match(summaries, /focus: \(searchParams\.get\('focus'\)[^;]+\.toLowerCase\(\)/s);
	assert.match(summaries, /const focusMode = \(searchParams\.get\('focus'\) \|\| searchParams\.get\('mode'\) \|\| searchParams\.get\('view'\) \|\| initial\.current\.focus \|\| ''\)\.toLowerCase\(\);/);
	assert.match(summaries, /if \(initial\.current\.focus === 'modules'\)\s*\{\s*setExpandedVolumes\(new Set\(list\.map\(item => item\.id\)\)\);\s*\}/s);
	assert.match(summaries, /showModules=\{focusMode !== 'volumes'\}/);
	assert.match(summaries, /api\.get\('\/api\/summary-sheets\/navigation', \{ params: filterCourseId \? \{ courseId: filterCourseId \} : \{\} \}\)/);
	assert.match(summaries, /if \(filterCourseId\) params\.courseId = filterCourseId;/);
	assert.match(summaries, /const requested = list\.find\(course => course\.id === initial\.current\.courseId\)\?\.id;/);
	assert.match(summaries, /courseId=\{filterCourseId\}/);
});
