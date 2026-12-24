import { sweepExamLifecycle } from './examLifecycle.js';

let timer = null;
let running = false;

export async function runExamLifecycleSweep(prisma, options = {}) {
	if (running) return { skipped: true };
	running = true;
	try {
		const summary = await sweepExamLifecycle(prisma, options);
		if (summary.expiredAttempts || summary.terminalAttempts || summary.expiredMocks || summary.reconciledMocks || summary.masterSchedulesClosed) {
			console.log('[exam-lifecycle] sweep', JSON.stringify({ ...summary, at: new Date().toISOString() }));
		}
		return summary;
	} catch (error) {
		console.error('[exam-lifecycle] sweep failed:', error?.message || error);
		return { error: error?.message || String(error) };
	} finally {
		running = false;
	}
}

/**
 * Recurring, restart-safe lifecycle expiry. It starts after server bootstrap
 * and relies only on persisted database deadlines, so container restarts or
 * deployments simply resume the sweep.
 */
export function initExamLifecycleWorker(prisma, {
	intervalMs = Number(process.env.EXAM_LIFECYCLE_SWEEP_MS ?? 30000)
} = {}) {
	if (timer) return timer;
	const safeInterval = Number.isFinite(intervalMs) && intervalMs >= 5000 ? intervalMs : 30000;
	timer = setInterval(() => {
		runExamLifecycleSweep(prisma).catch(() => {});
	}, safeInterval);
	timer.unref?.();
	runExamLifecycleSweep(prisma).catch(() => {});
	return timer;
}

export function stopExamLifecycleWorker() {
	if (timer) clearInterval(timer);
	timer = null;
}
