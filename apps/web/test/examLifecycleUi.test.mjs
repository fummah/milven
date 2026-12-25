import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const adminPage = read('../src/pages/admin/AdminMockExams.jsx');
const adminDetails = read('../src/pages/admin/AdminMockExamDetails.jsx');
const adminApp = read('../src/App.jsx');
const conflictModal = read('../src/components/exam/ActiveExamConflictModal.jsx');
const lifecycle = read('../src/lib/examLifecycle.js');
const studentMocks = read('../src/pages/student/StudentMockExams.jsx');
const milvenMocks = read('../src/pages/student/StudentMilvenMocks.jsx');
const practicePage = read('../src/pages/student/StudentExams.jsx');
const examTake = read('../src/pages/ExamTake.jsx');

test('central frontend lifecycle covers every canonical status and remaining time formatting', () => {
	for (const status of [
		'SCHEDULED', 'PENDING', 'SESSION1', 'BREAK', 'SESSION2', 'IN_PROGRESS',
		'COMPLETED', 'CANCELLED', 'EXPIRED', 'CLOSED', 'TERMINATED', 'FAILED'
	]) {
		assert.ok(lifecycle.includes(`${status}:`), `status label exists: ${status}`);
	}
	for (const status of ['COMPLETED', 'CANCELLED', 'EXPIRED', 'CLOSED', 'TERMINATED', 'FAILED']) {
		assert.ok(lifecycle.includes(`'${status}'`), `terminal mock status: ${status}`);
	}
	assert.match(lifecycle, /export function formatRemainingTime/);
	assert.match(lifecycle, /export function extractActiveConflict/);
	assert.match(lifecycle, /ACTIVE_EXAM_CONFLICT/);
});

test('rich active-exam conflict dialog shows status, remaining time and Cancel/Resume controls', () => {
	assert.match(conflictModal, /from '\.\.\/\.\.\/lib\/examLifecycle\.js'/);
	assert.match(conflictModal, /getMockStatusLabel\(status\)/);
	assert.match(conflictModal, /formatRemainingTime\(remaining\)/);
	assert.match(conflictModal, /Remaining time/);
	assert.match(conflictModal, /Cancel Exam/);
	assert.match(conflictModal, /Resume Exam/);
	assert.match(conflictModal, /api\.post\(`\/api\/exams\/mock\/\$\{conflict\.mockExamId\}\/cancel`\)/);
	assert.match(conflictModal, /navigate\(getResumePath\(conflict\)\)/);
	assert.match(conflictModal, /conflict\.canCancel !== false/);
	assert.match(conflictModal, /conflict\.canResume !== false/);
});

test('student mock, Milven mock and practice surfaces use the conflict dialog and terminal statuses', () => {
	for (const source of [studentMocks, milvenMocks, practicePage]) {
		assert.match(source, /ActiveExamConflictModal/);
		assert.match(source, /extractActiveConflict/);
	}
	assert.match(studentMocks, /SCHEDULED: \{/);
	assert.match(studentMocks, /EXPIRED: \{/);
	assert.match(studentMocks, /CLOSED: \{/);
	assert.match(studentMocks, /TERMINATED: \{/);
	assert.match(studentMocks, /FAILED: \{/);
	assert.match(studentMocks, /!isTerminalMockStatus\(mock\.status\)/);
	assert.match(milvenMocks, /SCHEDULED: \{/);
	assert.match(milvenMocks, /!isTerminalMockStatus\(mock\.status\)/);
	assert.match(milvenMocks, /Continue Exam/);
	assert.match(practicePage, /isTerminalAttemptStatus/);
	assert.match(examTake, /isTerminalAttemptStatus\(attempt\?\.status\)/);
});

test('failed attempt loading clears the spinner and shows a meaningful retryable error', () => {
	assert.match(examTake, /const \[loadError, setLoadError\] = useState\(''\)/);
	assert.match(examTake, /const \[loadRetryKey, setLoadRetryKey\] = useState\(0\)/);
	assert.match(examTake, /catch \(err\) \{[\s\S]*?setLoadError\(errorMessage\)[\s\S]*?setAttempt\(null\)/);
	assert.match(examTake, /if \(!attempt && loadError\)/);
	assert.match(examTake, /if \(!attempt\) \{/);
	assert.match(examTake, /Unable to load examination/);
	assert.match(examTake, /Retry/);
	assert.match(examTake, /setLoadRetryKey\(key => key \+ 1\)/);
	assert.match(examTake, /Back to Exams/);
});

test('admin scheduled mock exams have clickable navy/gold summary filters, actions and details with per-student controls', () => {
	assert.match(adminPage, /\/api\/exams\/mock\/scheduled\/exams/);
	assert.match(adminPage, /SUMMARY_CARDS/);
	assert.match(adminPage, /onClick=\{\(\) => setFilterStatus\(card\.key\)\}/);
	assert.match(adminPage, /#102540/);
	assert.match(adminPage, /#d4a72c/);
	assert.match(adminPage, /filterStatus/);
	assert.match(adminPage, /action === 'close' \? 'close' : 'cancel'/);
	assert.match(adminPage, /scheduled\/exams\/\$\{schedule\.id\}\/\$\{endpoint\}/);
	assert.match(adminPage, /student assignment/);
	assert.match(adminPage, /navigate\(`\/admin\/mock-exams\/\$\{record\.id\}`\)/);
	assert.match(adminPage, /Filter: \{selectedCard\.title\}/);
	assert.match(adminDetails, /\/api\/exams\/mock\/scheduled\/exams\/\$\{scheduleId\}/);
	assert.match(adminDetails, /Student Attempts/);
	assert.match(adminDetails, /force-submit/);
	assert.match(adminDetails, /runAssignmentAction\(record, 'close'\)/);
	assert.match(adminDetails, /runAssignmentAction\(record, 'cancel'\)/);
	assert.match(adminDetails, /runMasterAction\('close'\)/);
	assert.match(adminDetails, /runMasterAction\('cancel'\)/);
	assert.match(adminDetails, /affectedStudentCount/);
	assert.match(adminDetails, /affected student assignment/);
	assert.match(adminDetails, /Other students are unaffected/);
	assert.match(adminApp, /import AdminMockExamDetails/);
	assert.match(adminApp, /path="mock-exams\/:scheduleId" element=\{<AdminMockExamDetails \/>\}/);
});
