import { formatDate, parseDateValue } from './dateFormat.js';

const STORAGE_PREFIX = 'milven.examDate.';

function storageKey(userId) {
	return `${STORAGE_PREFIX}${userId || 'student'}`;
}

export function formatExamDateValue(value) {
	if (!value) return '';
	if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
	const date = parseDateValue(value);
	if (!date) return '';
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function readExamDate(userId) {
	if (typeof window === 'undefined') return null;
	try {
		const value = window.localStorage.getItem(storageKey(userId));
		return value && parseDateValue(value) ? value : null;
	} catch {
		return null;
	}
}

export function writeExamDate(userId, value) {
	if (typeof window === 'undefined') return false;
	try {
		const normalized = formatExamDateValue(value);
		if (!normalized || !parseDateValue(normalized)) window.localStorage.removeItem(storageKey(userId));
		else window.localStorage.setItem(storageKey(userId), normalized);
		return true;
	} catch {
		return false;
	}
}

export function getExamCountdown(value, now = new Date()) {
	const date = parseDateValue(value);
	if (!date) return null;
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const examDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	const daysRemaining = Math.round((examDay.getTime() - today.getTime()) / 86400000);
	return {
		date,
		dateLabel: formatDate(date),
		daysRemaining,
		past: daysRemaining < 0,
		today: daysRemaining === 0
	};
}

export function getExamDateRecommendation(daysRemaining, weakestAreaName = 'your weakest volume') {
	if (daysRemaining == null) return 'Set your examination date to receive a preparation countdown.';
	if (daysRemaining < 0) return 'Your saved examination date has passed. Update it to keep your preparation plan current.';
	if (daysRemaining === 0) return 'Examination day is today. Focus on review and rest.';
	if (daysRemaining <= 14) return `Exam in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}: prioritise high-yield review and timed practice in ${weakestAreaName}.`;
	if (daysRemaining <= 45) return `${daysRemaining} days remaining: balance mock practice with targeted review of ${weakestAreaName}.`;
	return `${daysRemaining} days remaining: build consistent practice and review ${weakestAreaName} early.`;
}
