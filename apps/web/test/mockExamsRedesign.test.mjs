import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/pages/student/StudentMockExams.jsx');
const milvenPage = read('../src/pages/student/StudentMilvenMocks.jsx');
const scoreGrid = read('../src/components/exam/MockExamScoreGrid.jsx');
const css = read('../src/pages/student/mock-exams.css');
const app = read('../src/App.jsx');

test('Mock Exams uses a compact header with zero outer page padding above it', () => {
	assert.match(page, /className="mock-exams-page"/);
	assert.match(page, /className="mock-exams-header"/);
	assert.match(page, /className="mock-exams-eyebrow"/);
	assert.match(page, /className="mock-exams-title">Mock Exams/);
	assert.match(page, /className="mock-exams-description"/);
	assert.match(page, /className="mock-exams-new-btn"/);
	assert.match(page, /New Mock Exam/);
	assert.match(css, /\.mock-exams-header\s*\{[^}]*min-height:\s*86px;[^}]*padding:\s*12px 14px;[^}]*border-radius:\s*10px;/s);
	assert.match(css, /\.mock-exams-title\s*\{[^}]*margin:\s*4px 0 0 !important;[^}]*font-size:\s*22px !important;/s);
	assert.match(css, /\.mock-exams-description\s*\{[^}]*margin-top:\s*6px;[^}]*font-size:\s*12\.5px;/s);
	assert.match(css, /\.mock-exams-new-btn\.ant-btn\s*\{[^}]*height:\s*34px;/s);
	assert.match(app, /const isMockExamsPage = \/\^\\\/student\\\/\(\?:mock-exams\|milven-mocks\)\\\/\?\$\/\.test\(location\.pathname\)/);
	assert.match(app, /isMockExamsPage \? \{ padding: 0, maxWidth: '100%', width: '100%' \}/);
});

test('filter toolbar supports status filters, search and date sorting in one desktop row', () => {
	assert.match(page, /className="mock-exams-toolbar"/);
	assert.match(page, /FILTER_OPTIONS/);
	for (const label of ['All', 'Pending', 'In Progress', 'Completed', 'Cancelled']) {
		assert.ok(page.includes(`label: '${label}'`), label);
	}
	assert.match(page, /matchesStatusFilter/);
	assert.match(page, /statusFilter/);
	assert.match(page, /searchQuery/);
	assert.match(page, /sortOrder/);
	assert.match(page, /placeholder="Search mock exams\.\.\."/);
	assert.match(page, /label: 'Newest first'/);
	assert.match(page, /label: 'Oldest first'/);
	assert.match(page, /new Date\(a\?\.createdAt \|\| 0\)\.getTime\(\)/);
	assert.match(page, /sortOrder === 'oldest' \? timeA - timeB : timeB - timeA/);
	assert.match(page, /No mock exams match your filters\./);
	assert.match(page, /Clear filters/);
	assert.match(css, /\.mock-exams-page\s*\{[^}]*gap:\s*12px;/s);
	assert.match(css, /\.mock-filter-tabs\s*\{[^}]*height:\s*34px;/s);
	assert.match(css, /\.mock-exams-search\.ant-input-affix-wrapper\s*\{[^}]*height:\s*34px;/s);
	assert.match(css, /\.mock-exams-sort \.ant-select-selector\s*\{[^}]*height:\s*34px !important;/s);
	assert.match(css, /@media \(min-width: 900px\)\s*\{[\s\S]*\.mock-exams-toolbar\s*\{[^}]*flex-wrap:\s*nowrap;/);
});

test('completed cards render aligned Overall, Session 1 and Session 2 score columns with bars and buttons', () => {
	assert.match(page, /mock\.status === 'COMPLETED' && \([\s\S]*<MockExamScoreGrid mock=\{mock\} isSingleSession=\{isSingleSession\} \/>/);
	assert.match(scoreGrid, /function ScoreColumn/);
	assert.match(scoreGrid, /className="mock-score-bar"/);
	assert.match(scoreGrid, /role="progressbar"/);
	assert.match(scoreGrid, /style=\{\{ width: `\$\{fillWidth\}%` \}\}/);
	assert.match(scoreGrid, /label="Session 1"/);
	assert.match(scoreGrid, /label="Session 2"/);
	assert.match(scoreGrid, /label="Overall Score"/);
	assert.match(scoreGrid, /Session 1 Results/);
	assert.match(scoreGrid, /Session 2 Results/);
	assert.match(scoreGrid, /Full Exam Results/);
	assert.doesNotMatch(scoreGrid, /Whole Exam Results/);
	assert.match(
		scoreGrid,
		/<ScoreColumn label="Overall Score"[^>]*\/>[\s\S]*<ScoreColumn label="Session 1"[^>]*\/>[\s\S]*\{!isSingleSession && \([\s\S]*<ScoreColumn label="Session 2"/
	);
	assert.match(scoreGrid, /getPerformanceTone\(numeric \?\? 0\)/);
	assert.match(scoreGrid, /mock-score-tone--\$\{tone\}/);
	assert.match(css, /\.mock-score-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);/s);
	assert.match(css, /\.mock-score-grid--single\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/s);
	assert.match(css, /\.mock-score-label\s*\{[^}]*font-size:\s*12\.5px;/s);
	assert.match(css, /\.mock-score-value\s*\{[^}]*margin-top:\s*4px;[^}]*font-size:\s*24px;/s);
	assert.match(css, /\.mock-score-bar\s*\{[^}]*height:\s*5px;[^}]*margin-top:\s*6px;/s);
	assert.match(css, /\.mock-score-action\s*\{[^}]*min-height:\s*34px;[^}]*margin-top:\s*8px;/s);
	assert.match(css, /\.mock-score-btn\.ant-btn\s*\{[^}]*height:\s*34px !important;/s);
	assert.match(css, /\.mock-score-btn--whole\.ant-btn\s*\{[^}]*background:\s*#102540 !important;/s);
	assert.match(css, /\.mock-score-tone--red\s*\{[^}]*--mock-tone-fill:\s*hsl\(var\(--destructive\)\);/s);
	assert.match(css, /\.mock-score-tone--amber\s*\{[^}]*--mock-tone-fill:\s*hsl\(var\(--accent\)\);/s);
	assert.match(css, /\.mock-score-tone--green\s*\{[^}]*--mock-tone-fill:\s*#16a34a;/s);
});

test('card dimensions, spacing, typography and compact surfaces match the target scale', () => {
	assert.match(css, /\.mock-exam-card\.ant-card\s*\{[^}]*border-radius:\s*10px !important;[^}]*box-shadow:\s*0 1px 2px rgba\(16, 37, 64, 0\.045\) !important;/s);
	assert.match(css, /\.mock-exam-card-header\s*\{[^}]*min-height:\s*46px;[^}]*padding:\s*5px 12px;/s);
	assert.match(css, /\.mock-exam-card-body\s*\{[^}]*padding:\s*12px;/s);
	assert.match(css, /\.mock-exam-list\s*\{[^}]*gap:\s*10px;/s);
	assert.match(css, /\.mock-exam-card-title\s*\{[^}]*font-size:\s*16px;/s);
	assert.match(css, /\.mock-exam-card-meta\s*\{[^}]*font-size:\s*12px;/s);
	assert.match(css, /\.mock-exam-card--cancelled \.mock-exam-card-header\s*\{[^}]*min-height:\s*54px;[^}]*border-bottom:\s*0;/s);
	assert.match(page, /mock\.status !== 'COMPLETED' && mock\.status !== 'CANCELLED' && \(/);
	assert.match(page, /mock\.status === 'COMPLETED' && \(/);
	assert.doesNotMatch(page, /CompactSessionTimeline[\s\S]{0,200}COMPLETED/);
});

test('redundant level labels are removed while course context remains available', () => {
	assert.match(page, /const identity = getMockExamCardIdentity\(mock\)/);
	assert.match(page, /identity\.metaPrefix/);
	assert.match(page, /const metaDate = `\$\{mock\.isScheduled \? 'Scheduled' : 'Created'\} \$\{formatDate\(mock\.createdAt\)\}`/);
	assert.doesNotMatch(page, /\{mock\.course\?\.level\}\s*·/);
	assert.match(milvenPage, /const identity = getMockExamCardIdentity\(mock\)/);
	assert.match(milvenPage, /identity\.metaPrefix/);
	assert.match(milvenPage, /Assigned \$\{formatDate\(mock\.createdAt\)\}/);
	assert.doesNotMatch(milvenPage, /\{mock\.course\?\.level\}\s*·/);
});

test('Milven Mock Exams reuses the compact header, card surfaces and completed score grid', () => {
	assert.match(milvenPage, /className="mock-exams-page"/);
	assert.match(milvenPage, /className="mock-exams-header"/);
	assert.match(milvenPage, /className="mock-exam-list"/);
	assert.match(milvenPage, /className="mock-exam-card/);
	assert.match(milvenPage, /<MockExamScoreGrid mock=\{mock\} \/>/);
	assert.match(milvenPage, /import '\.\/mock-exams\.css'/);
});
