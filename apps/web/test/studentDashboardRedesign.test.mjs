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
	assert.match(resourcesCard, /min-h-\[184px\]/);
	assert.match(dashboardCss, /\.student-dashboard-stats\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*16px;/s);
	assert.doesNotMatch(dashboard + resourcesCard, /Curriculum Progress|View curriculum|avgProgress|Curriculum progress/);
	assert.doesNotMatch(resourcesCard, /%|progressbar|progressPercent/);
});

test('dashboard data-driven cards keep existing readiness, accuracy and exam completion metrics', () => {
	for (const label of ['Exam Readiness', 'Question Accuracy', 'Exams Completed']) {
		assert.ok(dashboard.includes(`label="${label}"`), `${label} card label`);
	}
	for (const expression of [
		'value={`${analytics?.readinessScore || 0}%`}',
		'value={`${analytics?.avgScore || 0}%`}',
		'value={totalAttempts}',
		'hint="Target readiness 85%"',
		'questions attempted',
		'footer="View readiness report"',
		'footer="Review weak topics"',
		'footer="View exam history"'
	]) {
		assert.ok(dashboard.includes(expression), `data-driven card markup: ${expression}`);
	}
	assert.match(dashboard, /className="student-dashboard-stats grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"/);
});

test('top statistic card design uses 14px corners, 18px padding, 32px metrics and 40px icon containers', () => {
	assert.match(statCard, /rounded-\[14px\]/);
	assert.match(statCard, /p-\[18px\]/);
	assert.match(statCard, /text-\[32px\] font-bold/);
	assert.match(statCard, /h-10 w-10 flex-none items-center justify-center rounded-xl/);
	assert.match(statCard, /h-\[7px\] w-full overflow-hidden rounded-full/);
	assert.match(statCard, /hover:-translate-y-0\.5/);
	assert.match(statCard, /hover:shadow-\[0_12px_28px_-18px_rgba\(16,37,64,0\.32\)\]/);
	assert.match(statCard, /text-\[13px\] font-medium leading-5 text-\[#64748b\]/);
	assert.doesNotMatch(statCard, /uppercase/);
	assert.match(statCard, /min-h-\[184px\]/);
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

test("today's practice values are derived from real student accuracy and level instead of hardcoded examples", () => {
	assert.match(dashboard, /const practicePlan = useMemo\(\(\) => \{/);
	assert.match(dashboard, /analytics\?\.avgScore/);
	assert.match(dashboard, /analytics\?\.hasData/);
	assert.match(dashboard, /userLevel === 'LEVEL1'/);
	assert.match(dashboard, /userLevel === 'LEVEL3'/);
	assert.match(dashboard, /practiceQuestions,/);
	assert.match(dashboard, /vignetteSets,/);
	assert.match(dashboard, /essayPractice/);
	for (const label of ['Practice questions', 'Vignette sets', 'Essay practice', 'Start Practice']) {
		assert.ok(dashboard.includes(label), `${label} is preserved`);
	}
	assert.doesNotMatch(dashboard, />\s*30\s*</);
	assert.doesNotMatch(dashboard, />\s*2\s*</);
	assert.doesNotMatch(dashboard, />\s*1\s*</);
});

test('milestone, upcoming mock and lower dashboard cards use real data and soft navy/gold styling', () => {
	assert.match(dashboard, /const totalAttempts = analytics\?\.totalAttempts \|\| 0;/);
	assert.match(dashboard, /milestoneAchieved \? 'Milestone Achieved' : 'Next Milestone'/);
	assert.match(dashboard, /milestoneExceeded \? 'Target exceeded' : milestoneAchieved \? 'Target achieved' : 'Target in progress'/);
	assert.match(dashboard, /above your target/);
	assert.match(dashboard, /No upcoming mock exams scheduled\./);
	assert.match(dashboard, /Explore Mock Exams/);
	assert.doesNotMatch(dashboard, /linear-gradient\(135deg, #ca8a04, #b45309\)/);

	assert.match(dashboardCss, /\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*16px;/s);
	assert.match(dashboardCss, /\.student-dashboard-card\s*\{[^}]*padding:\s*18px;[^}]*border-radius:\s*14px;[^}]*transition:/s);
	assert.match(dashboardCss, /\.student-dashboard-card:hover\s*\{[^}]*transform:\s*translateY\(-2px\);/s);
	assert.match(dashboardCss, /\.student-dashboard-card-icon\s*\{[^}]*width:\s*40px;[^}]*height:\s*40px;[^}]*border-radius:\s*12px;/s);
	assert.match(dashboardCss, /\.student-dashboard-primary-action\.ant-btn\s*\{[^}]*border-radius:\s*10px;/s);
	assert.match(dashboardCss, /@media \(max-width: 1199px\)[\s\S]*\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s);
	assert.match(dashboardCss, /@media \(max-width: 1279px\)[\s\S]*\.student-dashboard-stats\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s);
	assert.match(dashboardCss, /@media \(max-width: 767px\)[\s\S]*\.student-dashboard-stats,\s*\.student-dashboard-sections\s*\{[^}]*grid-template-columns:\s*1fr;/s);
	assert.match(dashboard, /Score Trend/);
	assert.doesNotMatch(dashboard, /weeklyProgress/);
});
