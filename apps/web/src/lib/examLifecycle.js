export const TERMINAL_MOCK_STATUSES = [
	'COMPLETED',
	'CANCELLED',
	'EXPIRED',
	'CLOSED',
	'TERMINATED',
	'FAILED'
];

export const TERMINAL_ATTEMPT_STATUSES = [
	'SUBMITTED',
	'EXPIRED',
	'CLOSED',
	'TERMINATED',
	'CANCELLED',
	'FAILED'
];

export const MOCK_STATUS_LABELS = {
	SCHEDULED: 'Scheduled',
	PENDING: 'Pending',
	SESSION1: 'Session 1',
	BREAK: 'On Break',
	SESSION2: 'Session 2',
	IN_PROGRESS: 'In Progress',
	COMPLETED: 'Completed',
	CANCELLED: 'Cancelled',
	EXPIRED: 'Expired',
	CLOSED: 'Closed',
	TERMINATED: 'Terminated',
	FAILED: 'Failed'
};

export function isTerminalMockStatus(status) {
	return TERMINAL_MOCK_STATUSES.includes(String(status || '').toUpperCase());
}

export function isTerminalAttemptStatus(status) {
	return TERMINAL_ATTEMPT_STATUSES.includes(String(status || '').toUpperCase());
}

export function getMockStatusLabel(status) {
	const key = String(status || '').toUpperCase();
	return MOCK_STATUS_LABELS[key] || key || 'Pending';
}

export function formatRemainingTime(seconds) {
	const value = Number(seconds);
	if (!Number.isFinite(value) || value <= 0) return '0m 00s';
	const total = Math.floor(value);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const secs = total % 60;
	if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
	return `${minutes}m ${String(secs).padStart(2, '0')}s`;
}

export function extractActiveConflict(error) {
	const data = error?.response?.data;
	if (data?.code === 'ACTIVE_EXAM_CONFLICT' && data?.conflict) return data.conflict;
	if (error?.code === 'ACTIVE_EXAM_CONFLICT' && error?.conflict) return error.conflict;
	return null;
}

export function getResumePath(conflict) {
	if (!conflict) return '/student/exams';
	if (conflict.resumePath) return conflict.resumePath;
	if (conflict.mockExamId && conflict.attemptId) {
		return `/student/exam/${conflict.attemptId}?mode=mock&mockExamId=${conflict.mockExamId}&session=${conflict.session || 1}`;
	}
	if (conflict.attemptId) return `/student/exam/${conflict.attemptId}`;
	return '/student/exams';
}
