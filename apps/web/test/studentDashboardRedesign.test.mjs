import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const dashboard = read('src/pages/student/StudentDashboard.jsx');
const dashboardCss = read('src/pages/student/student-dashboard.css');
const statCard = read('src/components/ui/stat-card.jsx');

test('student dashboard removes study-time and study-activity surfaces while retaining tracking APIs', () => {
	assert.doesNotMatch(dashboard, /Study Hours/);
	assert.doesNotMatch(dashboard, /Study Time/);
	assert.doesNotMatch(dashboard, /Study Activity/);
	assert.doesNotMatch(dashboard, /Study analytics/);
	assert.doesNotMatch(dashboard, /timeSpentSec/);
	assert.doesNotMatch(dashboard, /weeklyProgress/);
	assert.doesNotMatch(dashboard, /analytics\.improvement/);
	assert.doesNotMatch(dashboard, /Weekly score against/);
	assert.doesNotMatch(dashboard, /linear-gradient\(135deg, \$\{GOLD\}/);
	assert.doesNotMatch(dashboard, /Study Consistency|Curriculum Progress|Curriculum progress/);
	assert.match(dashboard, /api\.get\('\/api\/exams\/analytics\/me'\)/);
	assert.match(dashboard, /api\.get\('\/api\/exams\/attempts\/me'\)/);
});

test('dashboard renders three statistic cards plus the Learning Resources card in the four-card row', () => {
	const cards = dashboard.match(/<StatCard\b/g) || [];
	assert.equal(cards.length, 3, 'three numeric statistic cards plus Learning Resources');
	assert.match(dashboard, /<LearningResourcesCard courseId=\{resourceCourseId\} \/>/);
	const resourcesCard = read('src/components/student/LearningResourcesCard.jsx');
	for (const label of ['Milven Slides', 'Milven Notes', 'Milven Summary', 'Formula Book', 'Learning Resources', 'Explore learning resources']) {
		assert.ok(resourcesCard.includes(label), `${label} included in Learning Resources card`);
	}
	for (const route of ['/student/slides', '/student/module-notes', '/student/summary-sheets', '/student/formula-book', '/student/learning']) {
		assert.ok(resourcesCard.includes(route), `${route} resource destination`);
	}
	assert.match(resourcesCard, /courseId \? `\?courseId=\$\{encodeURIComponent\(courseId\)\}` : ''/);
	assert.match(dashboardCss, /\.student-dashboard-stats\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*16px;/s);
	assert.doesNotMatch(dashboard + resourcesCard, /Curriculum Progress|View curriculum|avgProgress|Curriculum progress/);
	assert.doesNotMatch(resourcesCard, /%|progressbar|progressPercent/);
});

test('dashboard data-driven cards use documented readiness, accuracy and completed-exam metrics with real links', () => {
	for (const label of ['Exam Readiness', 'Question Accuracy', 'Exams Completed']) {
		assert.ok(dashboard.includes(`label="${label}"`), `${label} card label`);
	}
	for (const expression of [
		'value={readinessAvailable ? `${analytics.readinessScore}%` : \'Insufficient data\'}',
		'value={accuracyAvailable ? `${Math.round(analytics.questionAccuracy)}%` : \'Insufficient data\'}',
		'value={totalAttempts}',
		'to="/student/comparison"',
		'to="/student/mistakes"',
		'to="/student/exams"',
		'questions attempted'
	]) {
		assert.ok(dashboard.includes(expression), `data-driven card markup: ${expression}`);
	}
	assert.doesNotMatch(dashboard, /Target readiness 85%|target readiness 85/i);
	assert.match(dashboard, /How is this calculated\?/);
	assert.match(dashboard, /Exam Readiness calculated\?/);
	assert.match(dashboard, /analytics\?\.readiness\?\.formula/);
	assert.match(dashboard, /not a pass probability or guarantee/);
});

test('top statistic card design supports real link navigation and existing visual tokens', () => {
	assert.match(statCard, /rounded-\[14px\]/);
	assert.match(statCard, /p-\[18px\]/);
	assert.match(statCard, /text-\[32px\] font-bold/);
	assert.match(statCard, /h-10 w-10 flex-none items-center justify-center rounded-xl/);
	assert.match(statCard, /href/);
	assert.match(statCard, /<Link/);
});

test('resume learning uses actual course data without curriculum progress text or bars', () => {
	assert.match(dashboard, /<h3 className="student-dashboard-card-title">Resume Learning<\/h3>/);
	assert.match(dashboard, /<p className="student-dashboard-resume-course">\{resumeCourse\.name\}<\/p>/);
	assert.doesNotMatch(dashboard, /Curriculum progress|progressPercent|View curriculum/);
	assert.match(dashboard, />\s*Continue Learning\s*</);
	assert.match(dashboard, /\/student\/learning\?courseId=/);
	assert.doesNotMatch(dashboard, /resumeCourse\.level/);
	assert.doesNotMatch(dashboard, /% Complete/);
});

test("today's practice uses backend recommendations and real linked actions without fixed counts", () => {
	assert.match(dashboard, /analytics\?\.recommendations \|\| \[\]/);
	assert.match(dashboard, /recommendations\.slice\(0, 3\)/);
	assert.match(dashboard, /rec\.actions\?\.find\(action => action\.type === 'practice'\)/);
	assert.match(dashboard, /primaryAction\.path/);
	assert.match(dashboard, /Practice Now/);
	assert.match(dashboard, /availableQuestions/);
	assert.match(dashboard, /Open Practice Builder/);
	assert.doesNotMatch(dashboard, /const practicePlan = useMemo/);
	assert.doesNotMatch(dashboard, /practiceQuestions,/);
	assert.doesNotMatch(dashboard, /vignetteSets,/);
	assert.doesNotMatch(dashboard, /essayPractice/);
	assert.doesNotMatch(dashboard, />\s*30\s*</);
	assert.doesNotMatch(dashboard, />\s*2\s*</);
	assert.doesNotMatch(dashboard, />\s*1\s*</);
});

test('milestone, exam schedule and countdown use quality-based analytics and setup action', () => {
	assert.match(dashboard, /const totalAttempts = analytics\?\.completedExams \?\? analytics\?\.totalAttempts \?\? 0;/);
	assert.match(dashboard, /milestones\?\.status === 'achieved'/);
	assert.match(dashboard, /milestones\?\.status === 'needs_attention'/);
	assert.match(dashboard, /Quality Milestone Achieved/);
	assert.match(dashboard, /Next Quality Milestone/);
	assert.match(dashboard, /Exams &amp; Mock Schedule/);
	assert.match(dashboard, /Start a Mock/);
	assert.match(dashboard, /Examination date not configured/);
	assert.match(dashboard, /Set exam date/);
	assert.match(dashboard, /<DatePicker[\s\S]*aria-label="Examination date"/);
	assert.match(dashboard, /placeholder="DD\/MM\/YYYY"/);
	assert.match(dashboardCss, /\.student-dashboard-action-bar\s*\{/);
	assert.match(dashboardCss, /\.student-dashboard-recommendation-row\s*\{/);
	assert.match(dashboardCss, /\.student-dashboard-quick-link\s*\{/);
	assert.doesNotMatch(dashboard, /linear-gradient\(135deg, #ca8a04, #b45309\)/);

	assert.match(dashboardCss, /\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*16px;/s);
	assert.match(dashboardCss, /\.student-dashboard-card\s*\{[^}]*padding:\s*18px;[^}]*border-radius:\s*14px;[^}]*transition:/s);
	assert.match(dashboardCss, /\.student-dashboard-card:hover\s*\{[^}]*transform:\s*translateY\(-2px\);/s);
	assert.match(dashboardCss, /\.student-dashboard-card-icon\s*\{[^}]*width:\s*40px;[^}]*height:\s*40px;[^}]*border-radius:\s*12px;/s);
	assert.match(dashboardCss, /\.student-dashboard-primary-action\.ant-btn\s*\{[^}]*border-radius:\s*10px;/s);
	assert.match(dashboardCss, /@media \(max-width: 1199px\)[\s\S]*\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s);
	assert.match(dashboardCss, /@media \(max-width: 1279px\)[\s\S]*\.student-dashboard-stats\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s);
	assert.match(dashboardCss, /@media \(max-width: 767px\)[\s\S]*\.student-dashboard-stats,\s*\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*1fr;/s);
	assert.match(dashboard, /Performance Trend/);
	assert.doesNotMatch(dashboard, /weeklyProgress/);
});
