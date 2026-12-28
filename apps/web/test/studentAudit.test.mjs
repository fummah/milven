import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
	formatExamDateValue,
	getExamCountdown,
	getExamDateRecommendation,
	readExamDate,
	writeExamDate
} from '../src/lib/examDate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const dashboard = read('src/pages/student/StudentDashboard.jsx');
const comparison = read('src/pages/student/StudentComparison.jsx');
const examsPage = read('src/pages/student/StudentExams.jsx');
const css = read('src/pages/student/student-dashboard.css');
const home = read('src/pages/Home.jsx');
const login = read('src/pages/Login.jsx');
const app = read('src/App.jsx');
const studentLayout = read('src/pages/student/StudentLayout.jsx');

test('Performance & Peer Comparison includes every required section and avoids contradictory legacy content', () => {
	for (const section of [
		'Performance &amp; Peer Comparison',
		'Exam Readiness',
		'Question Accuracy',
		'Mock Exam Average',
		'Overall Standing',
		'Level III Examination Performance',
		'Performance Trend',
		'Volume Performance',
		'Peer Comparison',
		'Priority Improvement Areas',
		'Recommended Actions',
		'How is this calculated?'
	]) {
		assert.ok(comparison.includes(section), `${section} is present`);
	}
	for (const oldText of [
		'Study Consistency',
		'Last 8 Weeks',
		"We're above peer average in all topics!",
		'Top 1%',
		'ahead of 1%',
		'View Study Habits',
		'curriculum progress',
		'Your Accuracy',
		'Peer Average',
		'vs Peer Avg',
		"tension: 0.4"
	]) {
		assert.ok(!comparison.includes(oldText), `${oldText} is removed`);
	}
	assert.match(comparison, /Insufficient peer data for a reliable comparison\./);
	assert.match(comparison, /minimumPeerSample \?\? 30/);
	assert.match(comparison, /peer\.eligiblePeerCount/);
	assert.match(comparison, /peerPercent/);
	assert.match(comparison, /getVolumePeerGap/);
	assert.match(comparison, /Core/);
	assert.match(comparison, /Selected Pathway/);
	assert.doesNotMatch(comparison, /percentileLabel\}\s*<\/span>\s*<\/div>\s*\)\)/);
	assert.doesNotMatch(comparison, /peerTableRows[\s\S]{0,1200}percentileLabel[\s\S]{0,400}peerTableRows/);
});

test('comparison trend uses straight lines, point markers, exam labels, dates and a 70% target', () => {
	assert.match(comparison, /tension: 0,/);
	assert.match(comparison, /pointRadius: 3\.5/);
	assert.match(comparison, /label: `Target \$\{analytics\.targetScore \?\? TARGET_SCORE\}%`/);
	assert.match(comparison, /peerTrend\[index\]\?\.score \?\? null/);
	assert.match(comparison, /formatDate\(item\.date\)/);
	assert.match(comparison, /Eligible completed exams in chronological order \(Exam 1 onward\)/);
	assert.match(comparison, /formatDateTime\(analytics\.generatedAt\)/);
});

test('comparison module actions are real links to notes, slides, summaries and practice', () => {
	assert.match(comparison, /<Link[\s\S]*to=\{buildActionPath\(module, key, questionType\)\}/);
	for (const path of ['/student/module-notes?', '/student/slides?', '/student/summary-sheets?', '/student/exams?']) {
		assert.ok(comparison.includes(path), `${path} generated`);
	}
	assert.match(comparison, /query\.set\('practice', '1'\)/);
	assert.match(comparison, /query\.set\('questionCount'/);
	assert.doesNotMatch(comparison, /onClick=\{\(\) => \{\s*\}\}/);
});

test('dashboard groups Level III core and pathway volumes and shows item-set and essay points', () => {
	assert.match(dashboard, /analytics\?\.level === 'LEVEL3'/);
	assert.match(dashboard, /student-dashboard-volume-group/);
	assert.match(dashboard, /Selected Pathway/);
	assert.match(dashboard, /Level III examination performance/);
	assert.match(dashboard, /Item-set accuracy/);
	assert.match(dashboard, /Constructed response/);
	assert.match(dashboard, /points/);
	assert.match(dashboard, /pending grading/);
	assert.match(dashboard, /student-volume-pathway-tag/);
	assert.match(css, /\.student-dashboard-l3-strip\s*\{/);
	assert.match(css, /\.student-dashboard-volume-group-label\s*\{/);
});

test('dashboard performance analysis footer is a real link and recommendation links are internal routes', () => {
	assert.match(dashboard, /<Link to="\/student\/comparison" className="student-volume-analysis-link">/);
	assert.doesNotMatch(dashboard, /onClick=\{\(\) => navigate\('\/student\/comparison'\)\}/);
});

test('recommendation practice links prefill the practice builder without auto-starting an exam', () => {
	assert.match(examsPage, /useSearchParams/);
	assert.match(examsPage, /searchParams\.get\('practice'\) !== '1'/);
	assert.match(examsPage, /searchParams\.get\('courseId'\)/);
	assert.match(examsPage, /searchParams\.get\('volumeId'\)/);
	assert.match(examsPage, /searchParams\.get\('moduleId'\)/);
	assert.match(examsPage, /searchParams\.get\('questionType'\)/);
	assert.match(examsPage, /searchParams\.get\('questionCount'\)/);
	assert.match(examsPage, /setPracticeOpen\(true\)/);
	assert.match(examsPage, /volumeId: values\.volumeId \|\| undefined/);
	assert.match(examsPage, /moduleId: values\.moduleId \|\| undefined/);
	assert.match(examsPage, /questionType: values\.questionType \|\| undefined/);
	assert.doesNotMatch(examsPage, /api\.post\('\/api\/exams\/practice'[\s\S]{0,400}useEffect/);
});

test('homepage and login remove unsupported claims and add disclaimer, curriculum year and sample data label', () => {
	for (const claim of [
		'85%', 'Pass Rate', '10,000+', '50+', '4.9/5', '+23%', 'Candidate Rating',
		'Pass Guarantee', 'CFA® Charterholder Instructors', 'AI-powered insights', 'Estimated pass probability: 82%',
		'Live Preview', '2026 Curriculum', '/demo-dashboard'
	]) {
		assert.ok(!home.includes(claim), `homepage removes ${claim}`);
	}
	assert.ok(!login.includes('10,000+ Questions'));
	assert.ok(!login.includes('Pass Guarantee'));
	assert.ok(!login.includes('Join thousands'));
	assert.match(home, /Updated for the 2027 Curriculum/);
	assert.match(home, /Sample Data/);
	assert.match(home, /Sample Performance Dashboard/);
	assert.match(home, /Illustrative weighted performance indicator only — not a pass probability/);
	assert.match(home, /not a pass probability/);
	assert.match(app, /CFA Institute does not endorse, promote, or warrant the accuracy or quality of the products or services offered by Milven Finance School\./);
	assert.match(app, /CFA Institute, CFA®, and Chartered Financial Analyst® are trademarks owned by CFA Institute\./);
});

test('student portal hides the duplicate public mobile menu button on phones', () => {
	assert.match(app, /const hidePublicMobileMenu = location\.pathname\.startsWith\('\/student'\)/);
	assert.match(app, /\{!hidePublicMobileMenu && \(/);
	assert.match(studentLayout, /\{isMobile && !isExamTakeRoute && !secureExamActive && \(/);
	assert.match(studentLayout, /milven-mobile-menu-trigger/);
	assert.doesNotMatch(app, /href="#"/);
	assert.doesNotMatch(app, /onClick=\{\(\) => \{\s*\}\}/);
});

test('student pages include responsive rules for dashboard and comparison layouts', () => {
	for (const breakpoint of ['1199px', '1023px', '900px', '767px', '479px']) {
		assert.ok(css.includes(`max-width: ${breakpoint}`), `${breakpoint} responsive rule`);
	}
	assert.match(css, /\.student-compare-volume-toggle\s*\{[^}]*display:\s*grid;/s);
	assert.match(css, /\.student-compare-table-row\s*\{[^}]*display:\s*grid;/s);
	assert.match(css, /\.student-compare-module-main\s*\{[^}]*min-width:\s*0;/s);
	assert.match(css, /\.student-dashboard-quick-label[\s\S]*?white-space:\s*normal/);
	assert.match(css, /\.student-volume-name,\s*\n\.student-volume-module-name[\s\S]*?white-space:\s*normal/);
	assert.match(css, /overflow-wrap:\s*break-word/);
});

test('exam date helper stores local date-only values and computes countdown guidance', () => {
	const store = new Map();
	globalThis.window = {
		localStorage: {
			getItem: key => (store.has(key) ? store.get(key) : null),
			setItem: (key, value) => store.set(key, String(value)),
			removeItem: key => store.delete(key)
		}
	};
	try {
		assert.equal(formatExamDateValue(new Date(2027, 1, 5)), '2027-02-05');
		writeExamDate('u1', new Date(2027, 1, 5));
		assert.equal(readExamDate('u1'), '2027-02-05');
		assert.equal(store.get('milven.examDate.u1'), '2027-02-05');
		writeExamDate('u1', null);
		assert.equal(readExamDate('u1'), null);

		const countdown = getExamCountdown('2027-02-05', new Date(2027, 1, 1, 15, 0));
		assert.equal(countdown.daysRemaining, 4);
		assert.equal(countdown.dateLabel, '05/02/2027');
		assert.equal(countdown.past, false);
		assert.equal(getExamCountdown('2026-12-27', new Date(2026, 11, 28)).past, true);
		assert.equal(getExamCountdown('2026-12-28', new Date(2026, 11, 28)).today, true);
		assert.equal(getExamCountdown('', new Date()), null);
		assert.match(getExamDateRecommendation(7, 'Ethics'), /prioritise high-yield review/);
		assert.match(getExamDateRecommendation(7, 'Ethics'), /Ethics/);
		assert.match(getExamDateRecommendation(null), /Set your examination date/);
	} finally {
		delete globalThis.window;
	}
});
