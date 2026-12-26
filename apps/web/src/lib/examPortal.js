/**
 * Resolve the DOM container used by examination dialogs, drawers, popups and
 * notifications. During Secure Exam Mode the browser fullscreen element must
 * contain the portal or the overlay is hidden from the candidate.
 */
export function getActiveFullscreenElement() {
	if (typeof document === 'undefined') return null;
	return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
}

export function getExamPortalContainer(fullscreenElement = getActiveFullscreenElement()) {
	if (typeof document === 'undefined') return undefined;
	const examRoot = document.querySelector('[data-exam-portal-root="true"]');
	if (examRoot) {
		if (!fullscreenElement) return examRoot;
		if (fullscreenElement === examRoot || fullscreenElement.contains(examRoot) || examRoot.contains(fullscreenElement)) {
			return examRoot;
		}
	}
	if (fullscreenElement && typeof fullscreenElement.appendChild === 'function') return fullscreenElement;
	return examRoot || document.body;
}
