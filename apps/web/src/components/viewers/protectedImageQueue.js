export const MAX_CONCURRENT_PROTECTED_IMAGES = 6;

let activeProtectedImageRequests = 0;
const protectedImagePriorityQueue = [];
const protectedImageQueue = [];

function pumpProtectedImageQueue() {
	while (activeProtectedImageRequests < MAX_CONCURRENT_PROTECTED_IMAGES) {
		const entry = protectedImagePriorityQueue.shift() || protectedImageQueue.shift();
		if (!entry) break;
		if (entry.cancelled) continue;
		activeProtectedImageRequests += 1;
		entry.releaseAbort?.();
		entry.resolve(true);
	}
}

function removeFromQueues(entry) {
	for (const queue of [protectedImagePriorityQueue, protectedImageQueue]) {
		const index = queue.indexOf(entry);
		if (index >= 0) queue.splice(index, 1);
	}
}

/**
 * Wait for one of the shared protected-image request slots. Resolves true when
 * a slot is granted and false if the request is aborted while waiting. Main
 * document pages pass priority=true so thumbnails never delay the page image.
 */
export function acquireProtectedImageSlot(signal, priority = false) {
	return new Promise(resolve => {
		if (signal?.aborted) { resolve(false); return; }
		const entry = { resolve, cancelled: false };
		const onAbort = () => {
			entry.cancelled = true;
			removeFromQueues(entry);
			resolve(false);
		};
		signal?.addEventListener('abort', onAbort, { once: true });
		entry.releaseAbort = () => signal?.removeEventListener('abort', onAbort);
		(priority ? protectedImagePriorityQueue : protectedImageQueue).push(entry);
		pumpProtectedImageQueue();
	});
}

export function releaseProtectedImageSlot() {
	activeProtectedImageRequests = Math.max(0, activeProtectedImageRequests - 1);
	pumpProtectedImageQueue();
}

export function getProtectedImageQueueState() {
	return {
		active: activeProtectedImageRequests,
		queued: protectedImagePriorityQueue.length + protectedImageQueue.length,
		priorityQueued: protectedImagePriorityQueue.length
	};
}
