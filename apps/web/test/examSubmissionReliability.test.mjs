import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getExamPortalContainer } from '../src/lib/examPortal.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const examTake = read('../src/pages/ExamTake.jsx');
const secureLayout = read('../src/components/exam/SecureExamLayout.jsx');
const warningModal = read('../src/components/exam/ExamIntegrityWarningModal.jsx');
const conflictModal = read('../src/components/exam/ActiveExamConflictModal.jsx');
const milvenNotes = read('../src/components/MilvenNotesButton.jsx');
const main = read('../src/main.jsx');
const portal = read('../src/lib/examPortal.js');
const serverLifecycle = read('../../server/src/lib/examLifecycle.js');

test('examination portals resolve inside the active fullscreen element or secure exam root', () => {
	const examRoot = { appendChild() {} };
	const fullscreenRoot = { appendChild() {}, contains(node) { return node === examRoot; } };
	const previousDocument = globalThis.document;
	try {
		globalThis.document = {
			fullscreenElement: fullscreenRoot,
			webkitFullscreenElement: null,
			body: { appendChild() {} },
			querySelector(selector) { return selector === '[data-exam-portal-root="true"]' ? examRoot : null; }
		};
		assert.equal(getExamPortalContainer(), examRoot);
		globalThis.document.fullscreenElement = null;
		assert.equal(getExamPortalContainer(), examRoot);
	} finally {
		if (previousDocument === undefined) delete globalThis.document;
		else globalThis.document = previousDocument;
	}
	assert.match(portal, /document\.fullscreenElement/);
	assert.match(portal, /document\.webkitFullscreenElement/);
	assert.match(portal, /\[data-exam-portal-root="true"\]/);
	assert.match(secureLayout, /getPopupContainer=\{\(\) => getExamPortalContainer\(\)\}/);
	assert.match(secureLayout, /data-exam-portal-root="true"/);
	assert.match(main, /message\.config\(\{ getContainer: \(\) => getExamPortalContainer\(\) \}\)/);
});

test('all examination dialogs and drawers portal into the fullscreen examination root', () => {
	for (const source of [examTake, warningModal, conflictModal]) {
		assert.match(source, /getContainer=\{getExamPortalContainer\}|\|\| getExamPortalContainer\(\)/);
	}
	assert.match(examTake, /<Modal[\s\S]*?getContainer=\{\(\) => submitPortalContainerRef\.current \|\| getExamPortalContainer\(\)\}/);
	assert.match(examTake, /<Drawer[\s\S]*?getContainer=\{getExamPortalContainer\}/);
	assert.match(warningModal, /getContainer=\{getExamPortalContainer\}/);
	assert.match(conflictModal, /getContainer=\{getExamPortalContainer\}/);
	assert.equal((milvenNotes.match(/getContainer=\{getExamPortalContainer\}/g) || []).length, 2);
});

test('Session 2 does not inherit the Session 1 submit lock and resets attempt state on resume', () => {
	assert.equal((examTake.match(/const submitRef = useRef\(false\)/g) || []).length, 1);
	assert.match(examTake, /submitRef\.current = false;[\s\S]*?setAttempt\(null\);[\s\S]*?\/api\/exams\/attempts\/\$\{attemptId\}/);
	assert.match(examTake, /setConstructedDrafts\(\{\}\);/);
	assert.match(examTake, /answerSavePromisesRef\.current\.clear\(\);/);
	assert.match(examTake, /setSubmitConfirmOpen\(false\);/);
	assert.match(examTake, /const \[submitting, setSubmitting\] = useState\(false\)/);
});

test('Submit Exam opens a fullscreen-safe confirmation and uses retryable submission state', () => {
	assert.match(examTake, /onClick=\{openSubmitConfirmation\}/);
	assert.match(examTake, /const openSubmitConfirmation = \(\) => \{[\s\S]*?document\.fullscreenElement[\s\S]*?getExamPortalContainer\(activeFullscreenElement\)/);
	assert.match(examTake, /title="Submit Examination\?"/);
	assert.match(examTake, /okText="Submit Exam"/);
	assert.match(examTake, /onOk=\{confirmSubmit\}/);
	assert.match(examTake, /disabled=\{timeUp \|\| submitting\}/);
	assert.match(examTake, /setSubmitConfirmOpen\(false\);[\s\S]*?submit\(\);/);
});

test('submission saves outstanding answers, finalises mock sessions and redirects to Full Exam Results', () => {
	assert.match(examTake, /const waitForPendingAnswerSaves = async \(timeoutMs = 15000\) =>/);
	assert.match(examTake, /const draftsSaved = await saveAllConstructedDrafts\(\);/);
	assert.match(examTake, /api\.post\(`\/api\/exams\/attempts\/\$\{attemptId\}\/submit`\)/);
	assert.match(examTake, /resolvedSession[\s\S]*?api\.post\(`\/api\/exams\/mock\/\$\{encodeURIComponent\(resolvedMockId\)\}\/complete-session`/);
	assert.match(examTake, /navigate\(getWholeExamResultsPath\(resolvedMockId\), \{ replace: true \}\)/);
	assert.match(examTake, /performSubmission\(\{ automatic: true \}\)/);
	assert.match(examTake, /setAutoSubmitRetryKey\(key => key \+ 1\)/);
	assert.match(examTake, /questionId,\s*\n\s*selectedOptionId: optionId/);
	assert.doesNotMatch(examTake, /selectedOptionId:.*questionNumber/);
});

test('backend submit finalisation reconciles mock lifecycle and retries remain idempotent', () => {
	assert.match(serverLifecycle, /if \(parentMock\) await reconcileMockStateInTx\(tx, parentMock\.id, \{ now \}\);/);
	assert.match(serverLifecycle, /if \(attempt\.status !== ATTEMPT_STATUS\.IN_PROGRESS\) \{[\s\S]*?reconcileMockStateInTx/);
	assert.match(serverLifecycle, /if \(mock\.status === MOCK_STATUS\.COMPLETED\) return \{ mock, alreadyCompleted: true \};/);
	assert.match(serverLifecycle, /if \(session === 1 && \[MOCK_STATUS\.BREAK, MOCK_STATUS\.SESSION2\]\.includes\(mock\.status\)\)/);
});
