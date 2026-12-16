export const ADMIN_ASSIGNMENT_LABEL = 'Admin';

/**
 * Student-facing examiner label: never expose an administrator's email address.
 */
export function getAssignedByLabel(mock) {
	if (!mock) return null;
	return mock.scheduledBy || mock.scheduledById || mock.isScheduled
		? ADMIN_ASSIGNMENT_LABEL
		: null;
}
