export const EXAM_SECURITY_ACTION_OPTIONS = [
	{ value: 'WARN_ONLY', label: 'Warning only' },
	{ value: 'FLAG_REVIEW', label: 'Flag for administrator review' },
	{ value: 'AUTO_SUBMIT', label: 'Automatic submission' },
	{ value: 'TERMINATE', label: 'Examination termination' }
];

const BASE_POLICY = {
	secureExamMode: true,
	requireFullscreen: true,
	detectTabSwitch: true,
	detectFocusLoss: true,
	restrictCopy: true,
	restrictPaste: true,
	restrictLearningMaterials: true,
	restrictSimultaneousAttempts: true,
	maxWarnings: 3,
	monitorSessionBreaks: true,
	autoSubmitOnViolations: false,
	flagRepeatedViolations: true,
	actionOnMaxWarnings: 'FLAG_REVIEW',
	allowEarlySession2: true,
	webcamMonitoring: false,
	screenRecording: false
};

export const DEFAULT_EXAM_SECURITY_CONFIG = {
	formal: { ...BASE_POLICY },
	mock: { ...BASE_POLICY },
	practice: { ...BASE_POLICY, monitorSessionBreaks: false }
};

export const SECURITY_POLICY_CATEGORY_LABELS = {
	formal: 'Formal / Administrator-created examinations',
	mock: 'Mock examinations',
	practice: 'Practice examinations'
};

export const INTEGRITY_EVENT_LABELS = {
	TAB_SWITCH: 'Tab switch or window minimised',
	FULLSCREEN_EXIT: 'Full-screen mode exited',
	WINDOW_BLUR: 'Examination window lost focus',
	PAGE_LEAVE: 'Attempted to leave or refresh the examination',
	DUPLICATE_ATTEMPT: 'Examination opened in another tab or window',
	COPY_BLOCKED: 'Copying examination content is restricted',
	PASTE_BLOCKED: 'Pasting external answers is restricted',
	PRINT_BLOCKED: 'Printing examination content is restricted',
	NAVIGATION_ATTEMPT: 'Blocked navigation away from the examination',
	CONTEXT_MENU_BLOCKED: 'Context menu restricted on examination content',
	CONNECTIVITY_OFFLINE: 'Internet connection interrupted',
	CONNECTIVITY_RESTORED: 'Internet connection restored',
	FULLSCREEN_UNSUPPORTED: 'Full-screen mode is not supported by this browser',
	TECHNICAL_INTERRUPTION: 'Technical interruption recorded'
};

export const INTEGRITY_CLASSIFICATION_LABELS = {
	CONFIRMED_VISIBILITY: 'Confirmed page visibility / mode change',
	POSSIBLE_FOCUS: 'Possible focus-loss event',
	TECHNICAL: 'Technical interruption'
};

export const INTEGRITY_ACTION_LABELS = {
	WARNING_ONLY: 'Warning only',
	FINAL_WARNING: 'Final warning',
	FLAG_FOR_REVIEW: 'Flagged for administrator review',
	AUTO_SUBMIT: 'Automatic submission triggered',
	TERMINATION: 'Examination terminated',
	LOGGED: 'Logged for information'
};

export function mergeExamSecurityConfig(saved) {
	const input = saved && typeof saved === 'object' ? saved : {};
	const result = {};
	for (const category of ['practice', 'mock', 'formal']) {
		const fallback = DEFAULT_EXAM_SECURITY_CONFIG[category];
		const raw = input[category] && typeof input[category] === 'object' ? input[category] : {};
		const next = { ...fallback };
		for (const key of Object.keys(fallback)) {
			if (typeof raw[key] === 'boolean' && key !== 'webcamMonitoring' && key !== 'screenRecording') next[key] = raw[key];
		}
		const max = Number(raw.maxWarnings);
		next.maxWarnings = Number.isFinite(max) ? Math.max(1, Math.min(10, Math.round(max))) : fallback.maxWarnings;
		if (EXAM_SECURITY_ACTION_OPTIONS.some(option => option.value === raw.actionOnMaxWarnings)) {
			next.actionOnMaxWarnings = raw.actionOnMaxWarnings;
		}
		next.webcamMonitoring = false;
		next.screenRecording = false;
		result[category] = next;
	}
	return result;
}

export function getSecurityPolicyForCategory(config, category) {
	const merged = mergeExamSecurityConfig(config);
	return merged[category] || merged.formal;
}

export const EXAM_SECURITY_RULES = [
	'This is a secure examination. Full-screen mode is required where supported and enabled by the examination policy.',
	'Do not open other browser tabs, applications, websites or study materials during the examination.',
	'Switching tabs or windows, leaving full-screen mode, refreshing, blocking navigation, copying question content, pasting external answers or attempting to print may be recorded as integrity events.',
	'Integrity warnings are shown above the examination. The examination timer continues running while a warning is displayed.',
	'Repeated or serious violations may result in a final warning, flagging for administrator review, automatic submission or examination termination according to the configured policy.',
	'For mock examinations with two sessions, a scheduled break runs between sessions. Session 1 answers are locked during the break and Session 2 cannot be previewed before it starts.',
	'Only examination attempt metadata and integrity events (such as tab changes, focus loss, full-screen exits and time away) are recorded. Browser tab contents, browsing history and unrelated personal data are never collected.',
	'If you experience a technical problem or need an accessibility accommodation, contact examination support immediately. Do not attempt to bypass browser or operating-system restrictions.'
];
