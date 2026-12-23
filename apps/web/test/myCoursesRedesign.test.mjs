import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
	buildCourseStatusBadges,
	buildUnifiedCourses,
	filterAvailableCourses,
	formatBillingInterval,
	formatCoursePrice,
	getCourseThemeMeta
} from '../src/lib/studentCourses.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/pages/student/StudentCourses.jsx');
const pageCss = read('../src/pages/student/student-courses.css');
const hero = read('../src/components/student/MilvenPageHero.jsx');
const featured = read('../src/components/student/MilvenFeaturedCourseCard.jsx');
const catalogue = read('../src/components/student/MilvenCatalogueCourseCard.jsx');
const metric = read('../src/components/student/MilvenAcademicMetric.jsx');
const cover = read('../src/components/courses/MilvenCourseCover.jsx');
const coverCss = read('../src/components/courses/milven-course-cover.css');
const resourceSidebar = read('../src/components/resources/StudentResourceSidebar.jsx');
const dashboard = read('../src/pages/student/StudentDashboard.jsx');
const exams = read('../src/pages/student/StudentExams.jsx');
const faq = read('../src/pages/Faq.jsx');

function collectSourceFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const fullPath = join(dir, entry.name);
		return entry.isDirectory() ? collectSourceFiles(fullPath) : [fullPath];
	});
}

test('My Learning unifies enrolled and subscribed records by canonical course ID', () => {
	const enrolled = [
		{
			courseId: 'course-cfa-3',
			name: 'CFA III',
			level: 'LEVEL3',
			description: 'Advanced portfolio management',
			enrollmentStatus: 'IN_PROGRESS',
			examResult: { passed: true, scorePercent: 70 }
		}
	];
	const subscriptions = [
		{
			id: 'enroll-1',
			status: 'ACTIVE',
			productName: 'CFA III',
			courses: [{ id: 'course-cfa-3', name: 'CFA III', level: 'LEVEL3' }]
		},
		{
			id: 'sub-product-2',
			status: 'ACTIVE',
			productName: 'CFA III Bundle',
			courses: [{ id: 'course-cfa-3', name: 'CFA III', level: 'LEVEL3' }]
		}
	];
	const unified = buildUnifiedCourses({ enrolled, subscriptions });
	assert.equal(unified.length, 1);
	assert.equal(unified[0].id, 'course-cfa-3');
	assert.equal(unified[0].isEnrolled, true);
	assert.equal(unified[0].isSubscribed, true);
	assert.equal(unified[0].description, 'Advanced portfolio management');
	assert.deepEqual(unified[0].subscriptionProductNames, ['CFA III', 'CFA III Bundle']);
	const badges = buildCourseStatusBadges(unified[0]);
	assert.deepEqual(badges.map(badge => badge.label), ['Enrolled', 'Subscribed', 'In progress', 'Passed']);
	assert.equal(badges.find(badge => badge.key === 'passed').description, 'Course examination achievement: passed');
	assert.equal(badges.find(badge => badge.key === 'in-progress').description, 'Course learning status: in progress');
});

test('courses with matching names but different canonical IDs are never merged', () => {
	const unified = buildUnifiedCourses({
		enrolled: [
			{ courseId: 'course-a', name: 'CFA I', level: 'LEVEL1', enrollmentStatus: 'COMPLETED' },
			{ courseId: 'course-b', name: 'CFA I', level: 'LEVEL1', enrollmentStatus: 'IN_PROGRESS' }
		],
		subscriptions: []
	});
	assert.equal(unified.length, 2);
	assert.deepEqual(unified.map(course => course.id), ['course-a', 'course-b']);
	assert.deepEqual(buildCourseStatusBadges(unified[0]).map(badge => badge.label), ['Enrolled', 'Completed']);
	assert.deepEqual(buildCourseStatusBadges(unified[1]).map(badge => badge.label), ['Enrolled', 'In progress']);
});

test('subscription-only courses remain accessible and available courses exclude every accessible canonical ID', () => {
	const unified = buildUnifiedCourses({
		enrolled: [{ courseId: 'course-1', name: 'CFA III', level: 'LEVEL3', enrollmentStatus: 'IN_PROGRESS' }],
		subscriptions: [
			{ id: 'sub-1', status: 'ACTIVE', productName: 'CFA III', courses: [{ id: 'course-1', name: 'CFA III', level: 'LEVEL3' }] },
			{ id: 'sub-2', status: 'ACTIVE', productName: 'CFA II', courses: [{ id: 'course-2', name: 'CFA II', level: 'LEVEL2' }] }
		]
	});
	assert.equal(unified.length, 2);
	assert.equal(unified[0].isEnrolled, true);
	assert.equal(unified[0].isSubscribed, true);
	assert.equal(unified[1].isEnrolled, false);
	assert.equal(unified[1].isSubscribed, true);
	assert.deepEqual(buildCourseStatusBadges(unified[1]).map(badge => badge.label), ['Subscribed']);
	const available = filterAvailableCourses(
		[
			{ id: 'course-1', name: 'CFA III' },
			{ id: 'course-2', name: 'CFA II' },
			{ id: 'course-same-name-new-id', name: 'CFA III' },
			{ id: 'course-4', name: 'CFA I', isFree: false, product: { priceCents: 120000, interval: 'YEARLY', currency: 'USD' } }
		],
		unified
	);
	assert.deepEqual(available.map(course => course.id), ['course-same-name-new-id', 'course-4']);
});

test('prices, billing frequencies and level themes use actual payload values', () => {
	assert.equal(formatCoursePrice({ priceCents: 80000, interval: 'ONE_TIME' }, false), '$800.00');
	assert.equal(formatCoursePrice({ priceCents: 12345, interval: 'MONTHLY', currency: 'EUR' }, false), '€123.45');
	assert.equal(formatCoursePrice({ priceCents: 0, interval: 'ONE_TIME' }, true), 'Free');
	assert.equal(formatCoursePrice(null, true), 'Free');
	assert.equal(formatCoursePrice(null, false), null);
	assert.equal(formatBillingInterval('ONE_TIME'), 'One-off');
	assert.equal(formatBillingInterval('MONTHLY'), 'Monthly');
	assert.equal(formatBillingInterval('YEARLY'), 'Yearly');
	assert.equal(getCourseThemeMeta('LEVEL1').theme, 'LEVEL1');
	assert.equal(getCourseThemeMeta('LEVEL2').label, 'Valuation');
	assert.equal(getCourseThemeMeta('LEVEL3').label, 'Portfolio Strategy');
});

test('My Courses hero, section copy, search, empty state and reusable card components match the redesign requirements', () => {
	assert.match(page, /<MilvenPageHero/);
	assert.match(page, /eyebrow="YOUR LEARNING JOURNEY"/);
	assert.match(page, /title="My Courses"/);
	assert.match(page, /description="Access your courses and explore new learning opportunities\."/);
	assert.match(page, /<LibraryBig size=\{16\} strokeWidth=\{1\.75\} \/>/);
	assert.match(page, /<BookOpen size=\{22\} strokeWidth=\{1\.75\} \/>/);
	assert.match(hero, /HeroArchitectureArt/);
	assert.match(hero, /Laurel leaves/);
	assert.match(hero, /Gold sweeping curves/);
	assert.match(hero, /Financial institution facade/);
	assert.match(hero, /milven-page-hero-title/);
	assert.match(page, /My Learning/);
	assert.match(page, /Explore Other Courses/);
	assert.match(page, /Take the next step in your professional development with Milven&apos;s academic courses\./);
	assert.match(page, /placeholder="Search courses\.\.\."/);
	assert.match(page, /aria-label="Clear search"/);
	assert.match(page, /Start your learning journey/);
	assert.match(page, /Explore Courses/);
	assert.match(featured, /MilvenCourseCover/);
	assert.match(featured, /MilvenAcademicMetric/);
	assert.match(featured, /to=\{`\/student\/learning\?courseId=\$\{encodeURIComponent\(course\.id\)\}`\}/);
	assert.doesNotMatch(featured, /\/student\/learn\//);
	assert.match(featured, /Modules/);
	assert.match(featured, /Volumes/);
	assert.match(featured, /course\.description/);
	assert.match(catalogue, /MilvenCourseCover/);
	assert.match(catalogue, /MilvenAcademicMetric/);
	assert.match(catalogue, /Modules/);
	assert.match(catalogue, /Volumes/);
	assert.match(catalogue, /formatCoursePrice/);
	assert.match(catalogue, /formatBillingInterval/);
	assert.match(catalogue, /course\.isFree \? 'Enroll for Free' : 'Subscribe'/);
	assert.match(metric, /aria-label/);
	assert.match(metric, /is-unavailable/);
	assert.match(page, /buildUnifiedCourses/);
	assert.match(page, /filterAvailableCourses/);
	assert.match(page, /loadCoursesAcademicMetrics/);
	for (const source of [page, featured, catalogue]) {
		assert.doesNotMatch(source, /downloadCertificatePdf|handleDownloadCertificate/);
		assert.doesNotMatch(source, /<Progress/);
		assert.doesNotMatch(source, /Certificate\s*<\/Button>/);
		assert.doesNotMatch(source, />\s*Open\s*</);
		assert.doesNotMatch(source, /Continue Learning/);
		assert.doesNotMatch(source, /progressPercent/);
		assert.doesNotMatch(source, /ArrowUpRight/);
	}
});

test('finance-appropriate contextual icons replace graduation caps across student and course UI', () => {
	const sourceFiles = collectSourceFiles(fileURLToPath(new URL('../src', import.meta.url)));
	const remainingGraduationCaps = sourceFiles.filter(file =>
		/\bGraduationCap\b/.test(readFileSync(file, 'utf8'))
	);
	assert.deepEqual(remainingGraduationCaps, []);
	assert.match(page, /BookOpen/);
	assert.match(page, /LibraryBig/);
	assert.doesNotMatch(page, /GraduationCap/);
	assert.match(resourceSidebar, /LineChart/);
	assert.doesNotMatch(resourceSidebar, /GraduationCap/);
	assert.match(dashboard, /LineChart/);
	assert.doesNotMatch(dashboard, /GraduationCap/);
	assert.match(exams, /LineChart className="h-9 w-9"/);
	assert.doesNotMatch(exams, /GraduationCap/);
	assert.match(faq, /'CFA Courses': \{ icon: LineChart/);
	assert.doesNotMatch(faq, /GraduationCap/);
});

test('search and subscription/checkout behaviour is preserved', () => {
	assert.match(page, /api\.get\('\/api\/learning\/courses\/browse', \{ params: q \? \{ q \} : \{\} \}\)/);
	assert.match(page, /api\.post\(`\/api\/learning\/courses\/\$\{course\.id\}\/enroll`\)/);
	assert.match(page, /api\.post\('\/api\/billing\/checkout-session'/);
	assert.match(page, /successUrl: `\$\{window\.location\.origin\}\/student\/courses\?session_id=\{CHECKOUT_SESSION_ID\}`/);
	assert.match(page, /cancelUrl: `\$\{window\.location\.origin\}\/student\/courses`/);
	assert.match(page, /pendingCourseId/);
	assert.match(page, /checkout-success/);
	assert.match(page, /setSearchParams\(\{\}, \{ replace: true \}\)/);
	assert.match(catalogue, /course\.isFree \? 'Enroll for Free' : 'Subscribe'/);
});

test('course covers use the existing Milven logo, actual title, navy-gold palette and lightweight SVG themes', () => {
	assert.match(cover, /\/brand\/logo-dark\.svg/);
	assert.match(cover, /courseName/);
	assert.match(cover, /getCourseThemeMeta/);
	assert.match(cover, /LEVEL2/);
	assert.match(cover, /LEVEL3/);
	assert.match(cover, /<svg/);
	assert.match(cover, /#d4a72c/);
	assert.match(coverCss, /aspect-ratio:\s*16 \/ 9/);
	assert.match(coverCss, /\.milven-course-cover-title/);
	assert.match(coverCss, /#f5d37a/);
	assert.match(coverCss, /linear-gradient\(125deg, #0b1930 0%, #102540 48%, #1d3c68 100%\)/);
});

test('My Courses layout uses balanced spacing, responsive featured/catalogue layouts and accessible interactions', () => {
	assert.match(pageCss, /\.milven-page-hero\s*\{[^}]*min-height:\s*132px;[^}]*padding:\s*16px 26px;/s);
	assert.match(pageCss, /\.milven-page-hero-eyebrow\s*\{[^}]*margin:\s*0 0 6px;/s);
	assert.match(pageCss, /\.milven-page-hero-title\s*\{[^}]*margin:\s*0 0 8px;[^}]*line-height:\s*1\.12;/s);
	assert.match(pageCss, /\.milven-page-hero-description\s*\{[^}]*font-size:\s*14px;[^}]*line-height:\s*1\.5;/s);
	assert.match(pageCss, /@media \(max-width: 767px\)\s*\{[\s\S]*\.milven-page-hero\s*\{[^}]*min-height:\s*124px;[^}]*padding:\s*15px 16px;/s);
	assert.match(pageCss, /\.milven-page-hero \+ \.student-courses-section\s*\{[^}]*margin-top:\s*16px;/s);
	assert.match(pageCss, /\.student-courses-section \+ \.student-courses-section\s*\{[^}]*margin-top:\s*22px;/s);
	assert.match(pageCss, /\.student-courses-section-head\s*\{[^}]*margin-bottom:\s*12px;/s);
	assert.match(pageCss, /\.milven-featured-course-card\s*\{[^}]*min-height:\s*224px;[^}]*border-radius:\s*14px;/s);
	assert.match(pageCss, /a\.milven-featured-course-card\s*\{[^}]*cursor:\s*pointer;/s);
	assert.match(pageCss, /a\.milven-featured-course-card:hover\s*\{[^}]*border-color:/s);
	assert.match(pageCss, /a\.milven-featured-course-card:focus-visible\s*\{[^}]*outline:\s*2px solid #c9a227;/s);
	assert.match(pageCss, /\.milven-featured-course-cover\s*\{[^}]*flex:\s*0 0 41%;[^}]*width:\s*41%;/s);
	assert.match(pageCss, /\.milven-featured-course-info\s*\{[^}]*padding:\s*18px 22px 18px 24px;/s);
	assert.match(pageCss, /\.milven-featured-course-title\s*\{[^}]*font-size:\s*clamp\(23px, 1\.9vw, 27px\);/s);
	assert.match(pageCss, /\.milven-featured-course-description\s*\{[^}]*font-size:\s*14\.5px;[^}]*line-height:\s*1\.55;/s);
	assert.match(pageCss, /\.milven-academic-metric\s*\{[^}]*height:\s*40px;/s);
	assert.match(pageCss, /\.milven-academic-metric\.is-compact\s*\{[^}]*height:\s*30px;/s);
	assert.match(pageCss, /\.student-courses-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);[^}]*gap:\s*14px;/s);
	assert.match(pageCss, /\.milven-catalogue-card\s*\{[^}]*border-radius:\s*13px;/s);
	assert.match(pageCss, /\.milven-catalogue-body\s*\{[^}]*padding:\s*13px 14px 14px;/s);
	assert.match(pageCss, /\.milven-catalogue-title\s*\{[^}]*font-size:\s*19px;/s);
	assert.match(pageCss, /\.milven-catalogue-subscribe-btn\.ant-btn\s*\{[^}]*height:\s*38px;/s);
	assert.match(pageCss, /\.student-courses-search\s*\{[^}]*height:\s*38px;[^}]*border-radius:\s*10px;/s);
	assert.match(pageCss, /@media \(min-width: 640px\)\s*\{[\s\S]*\.student-courses-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
	assert.match(pageCss, /@media \(min-width: 1280px\)\s*\{[\s\S]*\.student-courses-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/s);
	assert.match(pageCss, /@media \(max-width: 767px\)\s*\{[\s\S]*\.milven-featured-course-card\s*\{[^}]*flex-direction:\s*column;/s);
	assert.doesNotMatch(pageCss, /scale\(/);
});
