import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/pages/student/WholeExamResult.jsx');
const css = read('../src/pages/student/whole-exam-results.css');
const reviewList = read('../src/components/exam/ExamReviewList.jsx');
const breakdown = read('../src/components/exam/PerformanceBreakdown.jsx');
const app = read('../src/App.jsx');
const layout = read('../src/pages/student/StudentLayout.jsx');

test('Full Exam Results uses the mock examination ID route and collapses the student sidebar', () => {
	assert.match(app, /import \{ WholeExamResult \} from '\.\/pages\/student\/WholeExamResult\.jsx'/);
	assert.match(app, /<Route path="mock-exams\/:mockExamId\/results" element=\{<WholeExamResult \/>\} \/>/);
	assert.ok(layout.includes('isExamResultPath'));
	assert.ok(layout.includes('mock-exams\\/[^/]+\\/results'));
	assert.ok(layout.includes('exams\\/result'));
});

test('combined results page uses the existing mock summary and per-session result endpoints', () => {
	assert.match(page, /api\.get\(`\/api\/exams\/mock\/\$\{mockExamId\}`\)/);
	assert.match(page, /getSubmittedAttemptId\(loadedMock, 1\)/);
	assert.match(page, /getSubmittedAttemptId\(loadedMock, 2\)/);
	assert.match(page, /api\.get\(`\/api\/exams\/attempts\/\$\{attemptId\}`\)/);
	assert.match(page, /api\.get\(`\/api\/exams\/attempts\/\$\{attemptId\}\/analytics`\)/);
	assert.match(page, /loadedMock\.status !== 'COMPLETED'/);
	assert.match(page, /isSingleSessionMock\(loadedMock\)/);
	assert.match(page, /attempt\.status !== 'SUBMITTED'/);
	assert.match(page, /Full Exam Results are available after the mock examination is completed\./);
	assert.match(page, /Full Exam Results are available for multi-session mock examinations\./);
	assert.match(page, /Loading full exam results\.\.\./);
});

test('combined header includes the title, Back button, authoritative score and session scores', () => {
	assert.match(page, /Full Exam Results/);
	assert.doesNotMatch(page, /Whole Exam Results/);
	assert.match(page, /exam-result-back-btn/);
	assert.match(page, /<ArrowLeft size=\{15\} strokeWidth=\{2\.2\} aria-hidden="true" \/>/);
	assert.match(page, /const backButton = \(/);
	assert.match(page, /\{backButton\}/);
	assert.match(page, /resolveMockExamScores/);
	assert.match(page, /formatScoreValue\(overallScore\)/);
	assert.match(page, /Session 1 Score/);
	assert.match(page, /Session 2 Score/);
	assert.match(page, /Combined mock examination score/);
	assert.match(page, /mock\.title/);
	assert.match(page, /const listingPath = mock\?\.isScheduled \? '\/student\/milven-mocks' : '\/student\/mock-exams'/);
	assert.match(page, /navigate\(listingPath\)/);
	assert.match(page, /Back to Mock Exams/);
});

test('combined overview displays all required metrics without treating pending points as zero', () => {
	for (const label of ['Total Questions', 'Correct / Incorrect', 'Total Earned Points', 'Total Available Points']) {
		assert.ok(page.includes(label), label);
	}
	assert.match(page, /value: combinedPending \? 'Pending' : combinedMetrics\.earnedMarks/);
	assert.match(page, /const overallScore = combinedPending\s*\? null/);
	assert.match(page, /pending points are not shown as zero/i);
	assert.match(page, /Some constructed responses are still awaiting marking/);
	assert.match(page, /Continue Self-Marking/);
	assert.match(page, /selfMark=1/);
	assert.match(page, /combinedMetrics\.totalQuestions/);
	assert.match(page, /combinedMetrics\.objectiveCorrect/);
	assert.match(page, /combinedMetrics\.objectiveIncorrect/);
	assert.match(page, /combinedMetrics\.availableMarks/);
});

test('Session 1 and Session 2 score sections open individual session results and question review', () => {
	assert.match(page, /import \{ ArrowLeft, ArrowRight, ChartColumnIncreasing \} from 'lucide-react';/);
	assert.match(page, /function hasPendingSelfMark\(attempt\)/);
	assert.match(page, /function getSessionResultPath\(entry\)/);
	assert.match(page, /`\/student\/exams\/result\/\$\{attempt\.id\}\$\{hasPendingSelfMark\(attempt\) \? '\?selfMark=1' : ''\}`/);
	assert.match(page, /ariaLabel: 'View Session 1 results and question review'/);
	assert.match(page, /ariaLabel: 'View Session 2 results and question review'/);
	assert.equal((page.match(/label: 'View results'/g) || []).length, 2);
	assert.match(page, /navigate\(path, \{[\s\S]*mockExamId: mock\.id,[\s\S]*mockSession: session,[\s\S]*attemptId/s);
	assert.match(page, /className="whole-exam-metric whole-exam-metric--link"/);
	assert.match(page, /<ArrowRight size=\{13\} strokeWidth=\{2\} aria-hidden="true" \/>/);
	assert.match(css, /\.whole-exam-metric--link\s*\{[^}]*cursor:\s*pointer;[^}]*transition:\s*background-color 160ms ease, box-shadow 160ms ease;/s);
	assert.match(css, /\.whole-exam-metric--link:hover\s*\{[^}]*background:\s*#f8fbff;[^}]*box-shadow:\s*inset 0 0 0 1px rgba\(16, 37, 64, 0\.08\);/s);
	assert.match(css, /\.whole-exam-metric-action\s*\{[^}]*display:\s*inline-flex;[^}]*gap:\s*4px;/s);
	assert.match(css, /\.whole-exam-metric--link:hover \.whole-exam-metric-action svg,[\s\S]*?transform:\s*translateX\(2px\);/s);
});

test('combined page handles missed, cancelled, incomplete and unavailable sessions safely', () => {
	assert.match(page, /Session 2 was not attempted and is scored 0% under the existing missed-session rule\./);
	assert.match(page, /Session 2 was not attempted\. It is scored as 0% under the existing missed-session rule\./);
	assert.match(page, /Could not load this examination result\./);
	assert.match(page, /Full Exam Results unavailable/);
	assert.match(page, /sessionError\?\.response\?\.data\?\.error \|\| `Session \$\{session\} result is unavailable\.`/);
});

test('combined review aggregates analytics and renders both session reviews with filter tabs', () => {
	assert.match(page, /combinePerformanceTrees\(\[session1\.analytics \|\| \[\], session2\.analytics \|\| \[\]\]\)/);
	assert.match(page, /<PerformanceBreakdown tree=\{combinedTree\} \/>/);
	assert.match(page, /!combinedPending && combinedTree\.length > 0/);
	assert.match(page, /const \[sessionFilter, setSessionFilter\] = useState\('all'\)/);
	for (const label of ['All Questions', 'Session 1', 'Session 2']) {
		assert.ok(page.includes(`label: '${label}'`), label);
	}
	assert.match(page, /role="tablist"/);
	assert.match(page, /role="tab"/);
	assert.match(page, /aria-selected=\{active\}/);
	assert.match(page, /Session 1 Question Review/);
	assert.match(page, /Session 2 Question Review/);
	assert.match(page, /<ExamReviewList answers=\{answers\} aiHints=\{aiHints\} \/>/);
	assert.match(page, /api\.post\(`\/api\/exams\/attempts\/\$\{entry\.attemptId\}\/hints`\)/);
});

test('shared review list preserves case studies, explanations, AI help, Milven Notes and revision list actions', () => {
	assert.match(reviewList, /export function groupAnswersByCaseStudy/);
	assert.match(reviewList, /Case Study \{group\.caseStudyNum\}/);
	assert.match(reviewList, /<AIHelpPanel/);
	assert.match(reviewList, /<MilvenNotesButton/);
	assert.match(reviewList, /ReviewDetails/);
	assert.match(reviewList, /api\.post\('\/api\/exams\/revision', \{ questionId, priority: 2 \}\)/);
	assert.match(reviewList, /correctAnswerExplanation/);
	assert.match(reviewList, /workedSolution/);
	assert.match(reviewList, /traceSection/);
	assert.match(reviewList, /tracePage/);
	assert.match(reviewList, /Points: \{marksAwarded\} \/ \{maxMarks\}/);
	assert.match(reviewList, /Awaiting marking/);
});

test('performance breakdown supports concept rows when concept analytics are available', () => {
	assert.match(breakdown, /expandedTopics/);
	assert.match(breakdown, /topicConcepts/);
	assert.match(breakdown, /level="concept"/);
	assert.match(breakdown, /performance-breakdown-children--concepts/);
	assert.match(css, /\.whole-exam-metrics\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s);
	assert.match(css, /@media \(min-width: 640px\)[\s\S]*repeat\(3,/);
	assert.match(css, /@media \(min-width: 1024px\)[\s\S]*repeat\(6,/);
	assert.match(css, /\.whole-exam-filter-tab\.is-active\s*\{[^}]*background:\s*#102540;/s);
});
