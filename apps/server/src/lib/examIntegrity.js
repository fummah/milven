export const TECHNICAL_EVENT_TYPES = new Set([
	'CONNECTIVITY_OFFLINE',
	'CONNECTIVITY_RESTORED',
	'FULLSCREEN_UNSUPPORTED',
	'CONTEXT_MENU_BLOCKED',
	'TECHNICAL_INTERRUPTION'
]);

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

export const INTEGRITY_STATUS_LABELS = {
	CLEAN: 'No violations detected',
	WARNING_ISSUED: 'Warning issued',
	FLAGGED: 'Flagged for review',
	REVIEWED: 'Reviewed',
	TERMINATED: 'Terminated'
};

export function isTechnicalEvent(eventType, classification) {
	return classification === 'TECHNICAL' || TECHNICAL_EVENT_TYPES.has(eventType);
}

export function determineIntegrityAction({ warningNumber, policy }) {
	const maxWarnings = Math.max(1, Number(policy?.maxWarnings) || 3);
	const actionOnMax = policy?.actionOnMaxWarnings || 'FLAG_REVIEW';
	if (warningNumber >= maxWarnings) {
		if (policy?.autoSubmitOnViolations || actionOnMax === 'AUTO_SUBMIT') return 'AUTO_SUBMIT';
		if (actionOnMax === 'TERMINATE') return 'TERMINATION';
		if (actionOnMax === 'FLAG_REVIEW' || policy?.flagRepeatedViolations !== false) return 'FLAG_FOR_REVIEW';
		return 'FINAL_WARNING';
	}
	if (warningNumber === maxWarnings - 1 && maxWarnings > 1) return 'FINAL_WARNING';
	return 'WARNING_ONLY';
}

export function summarizeIntegrity(attempt, events = [], policy = null) {
	const safeEvents = Array.isArray(events) ? events : [];
	const warningEvents = safeEvents.filter(event => event?.warningNumber != null);
	const warningCount = Math.max(Number(attempt?.integrityWarningCount) || 0, warningEvents.length);
	const maxWarnings = Math.max(1, Number(policy?.maxWarnings) || 3);
	const tabVisibilityChanges = safeEvents.filter(event => event.eventType === 'TAB_SWITCH').length;
	const fullscreenExits = safeEvents.filter(event => event.eventType === 'FULLSCREEN_EXIT').length;
	const focusLossEvents = safeEvents.filter(event => event.eventType === 'WINDOW_BLUR').length;
	const pageLeaveEvents = safeEvents.filter(event => event.eventType === 'PAGE_LEAVE').length;
	const technicalInterruptions = safeEvents.filter(event => isTechnicalEvent(event.eventType, event.classification)).length;
	const totalTimeAwaySec = safeEvents.reduce((sum, event) => sum + Math.max(0, Number(event.durationSec) || 0), 0);
	const pendingReviewEvents = safeEvents.filter(event => event.reviewStatus === 'PENDING_REVIEW').length;

	let status = attempt?.integrityStatus || 'CLEAN';
	if (status === 'TERMINATED') status = 'TERMINATED';
	else if (attempt?.integrityReviewedAt) status = 'REVIEWED';
	else if (attempt?.integrityFlagged || status === 'FLAGGED') status = 'FLAGGED';
	else if (warningCount > 0 || status === 'WARNING_ISSUED') status = 'WARNING_ISSUED';
	else status = 'CLEAN';

	return {
		status,
		statusLabel: INTEGRITY_STATUS_LABELS[status] || status,
		warningCount,
		maxWarnings,
		remainingWarnings: Math.max(0, maxWarnings - warningCount),
		flagged: Boolean(status === 'FLAGGED' || status === 'TERMINATED' || (attempt?.integrityFlagged && !attempt?.integrityReviewedAt)),
		reviewedAt: attempt?.integrityReviewedAt || null,
		reviewedById: attempt?.integrityReviewedById || null,
		reviewNotes: attempt?.integrityReviewNotes || '',
		tabVisibilityChanges,
		fullscreenExits,
		focusLossEvents,
		pageLeaveEvents,
		totalTimeAwaySec,
		technicalInterruptions,
		pendingReviewEvents,
		events: safeEvents
	};
}

export function sanitizeSecureAttemptForStudent(attempt) {
	if (!attempt || !Array.isArray(attempt.answers)) return attempt;
	const clone = { ...attempt, answers: attempt.answers.map(answer => {
		const { isCorrect, ...answerRest } = answer || {};
		let safeAnswer = answerRest;
		if (!answerRest.question) return safeAnswer;
		const question = { ...answerRest.question };
		for (const key of [
			'workedSolution',
			'correctAnswerExplanation',
			'incorrectOptionsExplanation',
			'commonMistake',
			'questionGuidelines',
			'output',
			'conceptsTested'
		]) {
			if (key in question) question[key] = null;
		}
		if (answerRest.selectedOption && typeof answerRest.selectedOption === 'object') {
			const { isCorrect: _selectedOptionCorrect, ...safeSelectedOption } = answerRest.selectedOption;
			safeAnswer = { ...safeAnswer, selectedOption: safeSelectedOption };
		}
		if (Array.isArray(question.options)) {
			question.options = question.options.map(option => {
				if (!option || typeof option !== 'object') return option;
				const { isCorrect: _optionCorrect, ...optionRest } = option;
				return optionRest;
			});
		}
		return { ...safeAnswer, question };
	}) };
	return clone;
}

export async function hasActiveSecureExamAttempt(prisma, userId, now = new Date()) {
	if (!userId) return null;
	try {
		const activeAttempt = await prisma.examAttempt.findFirst({
			where: {
				userId,
				status: 'IN_PROGRESS',
				secureMode: true,
				OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }]
			},
			select: { id: true, examId: true, deadlineAt: true }
		});
		if (activeAttempt) return { type: 'attempt', id: activeAttempt.id, examId: activeAttempt.examId, deadlineAt: activeAttempt.deadlineAt };
		const activeBreak = await prisma.mockExam.findFirst({
			where: {
				userId,
				status: 'BREAK',
				breakEndsAt: { gt: now }
			},
			select: { id: true, session1ExamId: true, session2ExamId: true, breakEndsAt: true }
		});
		if (activeBreak) return { type: 'break', id: activeBreak.id, mockExamId: activeBreak.id, breakEndsAt: activeBreak.breakEndsAt };
		return null;
	} catch {
		return null;
	}
}
