import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

const layout = read('../src/components/exam/SecureExamLayout.jsx');
const securityCss = read('../src/components/exam/exam-security.css');
const hook = read('../src/hooks/useExamIntegrity.js');
const warningModal = read('../src/components/exam/ExamIntegrityWarningModal.jsx');
const breakScreen = read('../src/components/exam/ExamBreakScreen.jsx');
const examTake = read('../src/pages/ExamTake.jsx');
const instructions = read('../src/components/exam/ExamInstructions.jsx');
const app = read('../src/App.jsx');
const studentLayout = read('../src/pages/student/StudentLayout.jsx');
const main = read('../src/main.jsx');
const context = read('../src/contexts/ExamSecurityContext.jsx');
const policy = read('../src/lib/examSecurity.js');
const gradeDrawer = read('../src/components/GradeAttemptDrawer.jsx');
const adminSettings = read('../src/pages/admin/AdminSettings.jsx');
const layersCss = read('../src/styles/layers.css');
const indexCss = read('../src/index.css');
const theme = read('../src/lib/theme.js');

test('SecureExamLayout, context and app chrome hide header, sidebar and external navigation', () => {
	assert.match(context, /export function ExamSecurityProvider/);
	assert.match(context, /export function useExamSecurity/);
	assert.match(main, /<ExamSecurityProvider>/);
	assert.match(layout, /export function SecureExamLayout/);
	assert.match(layout, /setSecureExamActive\(true\)/);
	assert.match(layout, /document\.body\.classList\.add\('secure-exam-active'\)/);
	assert.match(layout, /document\.documentElement\.style\.setProperty\('--milven-global-header-height', '0px'\)/);
	assert.match(app, /const \{ secureExamActive \} = useExamSecurity\(\);/);
	assert.match(app, /!isFullScreenViewer && !secureExamActive && <PublicHeader/);
	assert.match(app, /!isFullScreenViewer && !secureExamActive && \(location\.pathname\.startsWith\('\/admin'\)/);
	assert.match(studentLayout, /const \{ secureExamActive \} = useExamSecurity\(\);/);
	assert.match(studentLayout, /\{!isMobile && !secureExamActive && \(/);
	assert.match(studentLayout, /padding: secureExamActive \? 0/);
	assert.match(securityCss, /body\.secure-exam-active \.ant-layout-header\.milven-global-header/);
	assert.match(securityCss, /body\.secure-exam-active \.milven-student-sider/);
	assert.match(securityCss, /\.secure-exam-layout \.exam-toolbar\s*\{\s*top:\s*0 !important;/s);
	assert.match(examTake, /<SecureExamLayout active=\{secureLayoutActive\}>/);
	assert.match(examTake, /max-w-none/);
	assert.match(examTake, /exam-toolbar-progress/);
	assert.match(examTake, /aria-label="Calculator"/);
	assert.match(examTake, /aria-label=\{timeUp \? "Time's up" : 'Submit Exam'\}/);
	assert.match(examTake, /className="exam-emergency-exit-btn"/);
});

test('full-screen API compatibility, request, exit monitoring and warning cover are implemented', () => {
	assert.match(hook, /document\.documentElement\?\.requestFullscreen \|\| document\.documentElement\?\.webkitRequestFullscreen/);
	assert.match(hook, /const requestFullscreen = useCallback\(async \(\) => \{/);
	assert.match(hook, /await request\.call\(element, \{ navigationUI: 'hide' \}\)/);
	assert.match(hook, /request\.call\(element\)/);
	assert.match(hook, /const exitFullscreen = useCallback\(async \(\) => \{/);
	assert.match(hook, /fullscreenchange/);
	assert.match(hook, /webkitfullscreenchange/);
	assert.match(hook, /openIncident\('FULLSCREEN_EXIT'/);
	assert.match(examTake, /if \(activePolicy\?\.requireFullscreen\) \{[\s\S]*?await integrity\.requestFullscreen\(\)/);
	assert.match(examTake, /Full-screen mode is required for this examination/);
	assert.match(examTake, /fullscreenSupported=\{integrity\.fullscreenSupported\}/);
	assert.match(examTake, /<ExamIntegrityWarningModal/);
	assert.match(warningModal, /maskClosable=\{false\}/);
	assert.match(warningModal, /keyboard=\{false\}/);
	assert.match(warningModal, /Return to Examination/);
	assert.match(warningModal, /The examination timer is still running\./);
	assert.match(warningModal, /warning\.requiresFullscreen/);
	assert.match(indexCss, /--z-exam-warning:\s*2200;/);
	assert.match(theme, /examWarning:\s*2200/);
	assert.match(layersCss, /\.exam-integrity-warning-modal \.ant-modal-mask,[\s\S]*?z-index:\s*var\(--z-exam-warning\) !important;/s);
});

test('useExamIntegrity monitors visibility, focus, full-screen, unload, connectivity and deduplicates incidents', () => {
	for (const eventName of ['visibilitychange', 'blur', 'focus', 'fullscreenchange', 'beforeunload', 'pagehide', 'online', 'offline', 'popstate']) {
		assert.ok(hook.includes(`'${eventName}'`), `listener ${eventName}`);
	}
	assert.match(hook, /document\.visibilityState === 'hidden' \|\| document\.hidden/);
	assert.match(hook, /document\.visibilityState === 'hidden'/);
	assert.match(hook, /EXTENDED_ABSENCE_SECONDS = 30/);
	assert.match(hook, /DEDUPE_WINDOW_MS = 2500/);
	assert.match(hook, /INCIDENT_PRIORITY/);
	assert.match(hook, /openIncident\('TAB_SWITCH', 'CONFIRMED_VISIBILITY'/);
	assert.match(hook, /openIncident\('FULLSCREEN_EXIT', 'CONFIRMED_VISIBILITY'/);
	assert.match(hook, /openIncident\('WINDOW_BLUR', 'POSSIBLE_FOCUS'/);
	assert.match(hook, /openIncident\('PAGE_LEAVE', 'CONFIRMED_VISIBILITY'/);
	assert.match(hook, /secondaryEvents/);
	assert.match(hook, /durationSec/);
	assert.match(hook, /extended: true/);
	assert.match(hook, /event\.preventDefault\(\);\s*event\.returnValue = '';/);
	assert.match(hook, /CONNECTIVITY_OFFLINE/);
	assert.match(hook, /CONNECTIVITY_RESTORED/);
	assert.match(hook, /classification: 'TECHNICAL'/);
	assert.match(hook, /pendingQueueRef\.current\.push/);
	assert.match(hook, /Navigator|navigator\.onLine/);
	assert.match(hook, /navigator\.onLine === false/);
	assert.match(hook, /sendBeacon|keepalive: true/);
	assert.match(hook, /clientSessionIdRef/);
	assert.match(hook, /claimLocalTabLock/);
	assert.match(hook, /activeSessionId|DUPLICATE_ATTEMPT/);
});

test('restricted navigation, clipboard, printing and server-side lockdown are enforced', () => {
	assert.match(hook, /window\.history\.pushState\(\{ \.\.\.\(window\.history\.state \|\| \{\}\), __milvenExamGuard: true \}/);
	assert.match(hook, /openIncident\('NAVIGATION_ATTEMPT'/);
	assert.match(hook, /policyRef\.current\?\.restrictCopy/);
	assert.match(hook, /openIncident\('COPY_BLOCKED'/);
	assert.match(hook, /openIncident\('PASTE_BLOCKED'/);
	assert.match(hook, /openIncident\('PRINT_BLOCKED'/);
	assert.match(hook, /CONTEXT_MENU_BLOCKED/);
	assert.match(hook, /handleDragStart/);
	assert.match(hook, /keydown/);
	assert.match(hook, /key === 'p'/);
	assert.match(hook, /preventDefault\(\)/);
	assert.match(securityCss, /body\.secure-exam-active \.secure-exam-layout/);
	assert.match(securityCss, /Printing is disabled during a secure Milven examination/);
	assert.match(securityCss, /user-select: none/);
	assert.match(examTake, /api\.get\(`\/api\/exams\/attempts\/\$\{attemptId\}\?secure=1`\)/);
	assert.match(examTake, /setAttempt\(fresh\.data\.attempt\)/);
	// Practice mode remains untouched as normal study mode.
	assert.match(examTake, /const examModeRoute = isMockExam \|\| mode === 'exam' \|\| mode === 'mock';/);
	assert.match(examTake, /if \(mode === 'practice'\) \{/);
	assert.match(examTake, /if \(selectedMode === 'exam'\) \{[\s\S]*?setShowInstructions\(true\)/);
});

test('pre-exam instructions include rules, disclosure and acknowledgement gate', () => {
	assert.match(instructions, /EXAM_SECURITY_RULES/);
	assert.match(instructions, /Secure Exam Mode &amp; Integrity Monitoring/);
	assert.match(instructions, /Examination rules/);
	assert.match(instructions, /What is monitored and recorded/);
	assert.match(instructions, /does <strong>not<\/strong> collect/);
	assert.match(instructions, /webcam or/);
	assert.match(instructions, /browser tabs, browsing history/);
	assert.match(instructions, /Full-screen mode is not available in this browser/);
	assert.match(instructions, /const \[acknowledged, setAcknowledged\] = useState\(false\)/);
	assert.match(instructions, /disabled=\{!acknowledged\}/);
	assert.match(instructions, /onClick=\{onBegin\}/);
	assert.ok(examTake.indexOf('beginError={beginError}') > -1);
});

test('integrity warning modal displays event, warning counts, rules and configurable actions', () => {
	for (const text of [
		'Detected integrity event',
		'Classification',
		'Warnings',
		'Remaining permitted warnings',
		'Applicable examination rules',
		'Time away',
		'Return to Examination',
		'Final warning',
		'flagged for administrator review',
		'submitted automatically',
		'terminated'
	]) {
		assert.ok(warningModal.includes(text) || policy.includes(text), `warning modal includes ${text}`);
	}
	assert.match(warningModal, /warning\.label/);
	assert.match(warningModal, /warning\.maxWarnings/);
	assert.match(warningModal, /warning\.remainingWarnings/);
	assert.match(warningModal, /warning\.actionTaken/);
	assert.match(warningModal, /buttonLabel/);
	assert.match(policy, /WARN_ONLY/);
	assert.match(policy, /FLAG_REVIEW/);
	assert.match(policy, /AUTO_SUBMIT/);
	assert.match(policy, /TERMINATE/);
});

test('secure break screen shows saved Session 1, countdown, instructions, locked answers and Session 2 distribution', () => {
	for (const text of [
		'Session 1 Completed',
		'Your answers have been saved successfully.',
		'Scheduled break',
		'Break time remaining',
		'Break instructions',
		'You may leave your desk and rest.',
		'You may return before the break ends.',
		'Do not access study materials or other websites.',
		'Session 1 answers are locked.',
		'Proceed to Session 2',
		'Session 2 instructions',
		'Session 2 volume distribution'
	]) {
		assert.ok(breakScreen.includes(text), `break screen includes ${text}`);
	}
	assert.match(breakScreen, /formatCountdown/);
	assert.match(breakScreen, /buildSessionQuestionDistribution/);
	assert.match(breakScreen, /allowEarlySession2/);
	assert.match(breakScreen, /Integrity monitoring remains active during the break/);
	assert.match(breakScreen, /Session 2 questions remain locked/);
	assert.match(examTake, /<ExamBreakScreen/);
	assert.match(examTake, /showSession2Prompt/);
	assert.match(examTake, /breakEndsAt/);
	assert.match(examTake, /finishExpiredBreak/);
	assert.doesNotMatch(examTake, /Start Session 2/);
});

test('server-authoritative timer, deadlines and restart persistence are wired into the exam flow', () => {
	assert.match(examTake, /attempt\.deadlineAt/);
	assert.match(examTake, /serverClockOffsetRef\.current/);
	assert.match(examTake, /syncServerClock/);
	assert.match(examTake, /const remainingSec = useMemo\(\(\) => \{[\s\S]*?attempt\.deadlineAt[\s\S]*?serverClockOffsetRef\.current/s);
	assert.match(examTake, /breakStarts|breakStartedAt|breakEndsAt/);
	assert.match(examTake, /complete-session/);
	assert.match(examTake, /serverTime/);
	assert.match(examTake, /api\.post\(`\/api\/exams\/attempts\/\$\{attemptId\}\/submit`\)/);
});

test('admin exam integrity panel and configurable security settings are present', () => {
	assert.match(gradeDrawer, /Exam Integrity/);
	assert.match(gradeDrawer, /Tab visibility changes/);
	assert.match(gradeDrawer, /Full-screen exits/);
	assert.match(gradeDrawer, /Focus-loss events/);
	assert.match(gradeDrawer, /Total recorded time away/);
	assert.match(gradeDrawer, /Technical interruptions/);
	assert.match(gradeDrawer, /Warning history/);
	assert.match(gradeDrawer, /Final examination status/);
	assert.match(gradeDrawer, /Administrator review notes/);
	assert.match(gradeDrawer, /api\.patch\(`\/api\/exams\/attempts\/\$\{attempt\.id\}\/integrity\/review`/);
	assert.match(gradeDrawer, /saveIntegrityReview\('REVIEWED'\)/);
	assert.match(gradeDrawer, /saveIntegrityReview\('FLAGGED'\)/);
	assert.match(gradeDrawer, /does not automatically change academic points/i);
	assert.match(adminSettings, /key: 'exam-security'/);
	assert.match(adminSettings, /SECURITY_TOGGLE_FIELDS/);
	for (const label of [
		'Secure Exam Mode', 'Require full-screen', 'Detect tab switching', 'Detect window focus loss',
		'Restrict question copying', 'Restrict external answer pasting', 'Restrict learning materials',
		'Restrict simultaneous attempts', 'Monitor session breaks', 'Automatic submission on violations',
		'Flag repeated violations', 'Maximum warnings', 'Webcam monitoring', 'Screen recording'
	]) {
		assert.ok(adminSettings.includes(label) || policy.includes(label), `security setting ${label}`);
	}
	for (const category of ['practice', 'mock', 'formal']) {
		assert.match(policy, new RegExp(`${category}:`));
	}
	assert.match(adminSettings, /'exam\.security': securityConfig/);
	assert.match(policy, /maxWarnings: 3/);
	assert.match(policy, /webcamMonitoring: false/);
	assert.match(policy, /screenRecording: false/);
});
