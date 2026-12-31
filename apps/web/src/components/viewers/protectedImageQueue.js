export const MAX_CONCURRENT_PROTECTED_IMAGES = 6;

let activeProtectedImageRequests = 0;
const protectedImageQueue = [];

function pumpProtectedImageQueue() {
	while (activeProtectedImageRequests < MAX_CONCURRENT_PROTECTED_IMAGES && protectedImageQueue.length) {
		const entry = protectedImageQueue.shift();
		if (entry.cancelled) continue;
		activeProtectedImageRequests += 1;
		entry.releaseAbort?.();
		entry.resolve(true);
	}
}

/**
 * Wait for one of the shared protected-image request slots. Resolves true when
 * a slot is granted and false if the request is aborted while waiting. Every
 * true result MUST be paired with releaseProtectedImageSlot().
 */
export function acquireProtectedImageSlot(signal) {
	return new Promise(resolve => {
		if (signal?.aborted) { resolve(false); return; }
		const entry = { resolve, cancelled: false };
		const onAbort = () => {
			entry.cancelled = true;
			const index = protectedImageQueue.indexOf(entry);
			if (index >= 0) protectedImageQueue.splice(index, 1);
			resolve(false);
		};
		signal?.addEventListener('abort', onAbort, { once: true });
		entry.releaseAbort = () => signal?.removeEventListener('abort', onAbort);
		protectedImageQueue.push(entry);
		pumpProtectedImageQueue();
	});
}

export function releaseProtectedImageSlot() {
	activeProtectedImageRequests = Math.max(0, activeProtectedImageRequests - 1);
	pumpProtectedImageQueue();
}

export function getProtectedImageQueueState() {
	return { active: activeProtectedImageRequests, queued: protectedImageQueue.length };
}
