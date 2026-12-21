import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, API_URL } from '../lib/api.js';
import {
	DEFAULT_EXAM_SECURITY_CONFIG,
	INTEGRITY_EVENT_LABELS
} from '../lib/examSecurity.js';

const EXTENDED_ABSENCE_SECONDS = 30;
const DEDUPE_WINDOW_MS = 2500;
const TAB_LOCK_STALE_MS = 9000;
const HEARTBEAT_INTERVAL_MS = 10000;
const RELATED_INCIDENT_TYPES = new Set(['TAB_SWITCH', 'FULLSCREEN_EXIT', 'WINDOW_BLUR', 'PAGE_LEAVE', 'DUPLICATE_ATTEMPT']);
const INCIDENT_PRIORITY = {
	DUPLICATE_ATTEMPT: 100,
	PAGE_LEAVE: 90,
	TAB_SWITCH: 80,
	FULLSCREEN_EXIT: 70,
	WINDOW_BLUR: 60,
	COPY_BLOCKED: 50,
	PASTE_BLOCKED: 50,
	PRINT_BLOCKED: 50,
	NAVIGATION_ATTEMPT: 45,
	CONTEXT_MENU_BLOCKED: 10,
	CONNECTIVITY_OFFLINE: 5,
	CONNECTIVITY_RESTORED: 5,
	FULLSCREEN_UNSUPPORTED: 5,
	TECHNICAL_INTERRUPTION: 5
};

function makeId(prefix = 'milven') {
	try {
		if (typeof crypto !== 'undefined' && crypto.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
	} catch { /* fall through */ }
	return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateClientSessionId(attemptId) {
	if (typeof window === 'undefined') return `ssr-${attemptId}`;
	const key = `milven-exam-session:${attemptId}`;
	try {
		let existing = window.sessionStorage.getItem(key);
		if (!existing) {
			existing = makeId('session');
			window.sessionStorage.setItem(key, existing);
		}
		return existing;
	} catch {
		return makeId('session');
	}
}

function readTabLock(attemptId) {
	try {
		const raw = window.localStorage.getItem(`milven-exam-tab:${attemptId}`);
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

function writeTabLock(attemptId, payload) {
	try {
		window.localStorage.setItem(`milven-exam-tab:${attemptId}`, JSON.stringify(payload));
	} catch { /* storage may be unavailable */ }
}

function clearTabLock(attemptId, tabId) {
	try {
		const current = readTabLock(attemptId);
		if (!current || current.tabId === tabId) window.localStorage.removeItem(`milven-exam-tab:${attemptId}`);
	} catch { /* ignore */ }
}

function isFullscreenNow() {
	if (typeof document === 'undefined') return false;
	return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function selectionIsExamContent() {
	if (typeof window === 'undefined') return false;
	try {
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0) return false;
		const node = selection.anchorNode;
		const element = node?.nodeType === 1 ? node : node?.parentElement;
		if (!element) return false;
		if (element.closest('input, textarea, [contenteditable="true"], .rich-editor')) return false;
		return Boolean(element.closest('.secure-exam-layout .exam-paper, .secure-exam-layout .exam-question-card, .secure-exam-layout .exam-vignette-card'));
	} catch {
		return false;
	}
}

function editableTarget(target) {
	const element = target instanceof Element ? target : null;
	return Boolean(element?.closest('input, textarea, [contenteditable="true"], .rich-editor'));
}

/**
 * Reusable examination integrity monitor.
 *
 * It records confirmed visibility/full-screen events, possible focus-loss
 * events and technical connectivity interruptions through an authenticated,
 * validated and rate-limited backend endpoint. Overlapping browser events are
 * merged so a single tab switch produces one warning, and warning counts are
 * restored from the server across refreshes/reconnects.
 */
export function useExamIntegrity({
	attemptId,
	active = false,
	secure = false,
	policy: policyProp = null,
	session = null,
	mode = 'exam',
	allowUnload = false,
	onAction,
	onAttemptSync,
	onStateChange
}) {
	const fallbackPolicy = DEFAULT_EXAM_SECURITY_CONFIG.formal;
	const suppliedPolicy = policyProp || fallbackPolicy;
	const [serverPolicy, setServerPolicy] = useState(null);
	const policy = serverPolicy || suppliedPolicy;
	const [state, setState] = useState({
		warningCount: 0,
		maxWarnings: Number(policy?.maxWarnings) || 3,
		remainingWarnings: Number(policy?.maxWarnings) || 3,
		integrityStatus: 'CLEAN',
		flagged: false,
		deadlineAt: null,
		serverTime: null,
		attemptStatus: null,
		breakEndsAt: null,
		mockExamStatus: null,
		tabVisibilityChanges: 0,
		fullscreenExits: 0,
		focusLossEvents: 0,
		totalTimeAwaySec: 0,
		technicalInterruptions: 0
	});
	const [warning, setWarning] = useState(null);
	const [fullscreenSupported, setFullscreenSupported] = useState(() => (
		typeof document !== 'undefined'
		&& Boolean(document.documentElement?.requestFullscreen || document.documentElement?.webkitRequestFullscreen)
	));
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [fullscreenError, setFullscreenError] = useState('');
	const [duplicateBlocked, setDuplicateBlocked] = useState(false);
	const [technicalNotice, setTechnicalNotice] = useState(null);
	const [ready, setReady] = useState(false);

	const policyRef = useRef(policy);
	policyRef.current = policy;
	const stateRef = useRef(state);
	stateRef.current = state;
	const activeRef = useRef(active);
	activeRef.current = active;
	const secureRef = useRef(secure);
	secureRef.current = secure;
	const sessionRef = useRef(session);
	sessionRef.current = session;
	const modeRef = useRef(mode);
	modeRef.current = mode;
	const allowUnloadRef = useRef(allowUnload);
	allowUnloadRef.current = allowUnload;
	const onActionRef = useRef(onAction);
	onActionRef.current = onAction;
	const onAttemptSyncRef = useRef(onAttemptSync);
	onAttemptSyncRef.current = onAttemptSync;
	const onStateChangeRef = useRef(onStateChange);
	onStateChangeRef.current = onStateChange;
	const fullscreenSupportedRef = useRef(fullscreenSupported);
	fullscreenSupportedRef.current = fullscreenSupported;
	const warningRef = useRef(warning);
	warningRef.current = warning;
	const acknowledgedRef = useRef(0);
	const clientSessionIdRef = useRef(attemptId ? getOrCreateClientSessionId(attemptId) : 'no-attempt');
	const tabIdRef = useRef(makeId('tab'));
	const allowEventsRef = useRef(false);
	const heartbeatTimerRef = useRef(null);
	const lockTimerRef = useRef(null);
	const pendingQueueRef = useRef([]);
	const incidentRef = useRef(null);
	const incidentTimerRef = useRef(null);
	const lastSentRef = useRef({ at: 0, type: null });
	const hiddenAtRef = useRef(null);
	const blurAtRef = useRef(null);
	const lastContextMenuAtRef = useRef(0);
	const eventCounterRef = useRef(0);
	const queueAtRef = useRef(0);
	const fullscreenUnsupportedRecordedRef = useRef(false);
	const lifecycleRegisteredRef = useRef(false);

	useEffect(() => {
		if (!attemptId) return;
		clientSessionIdRef.current = getOrCreateClientSessionId(attemptId);
	}, [attemptId]);

	const syncStateFromPayload = useCallback((data, { initial = false } = {}) => {
		if (!data) return;
		if (data.policy) setServerPolicy(data.policy);
		const integrity = data.summary || data.integrity;
		const attemptData = data.attempt || null;
		if (integrity) {
			setState(prev => {
				const warningCount = Number.isFinite(Number(integrity.warningCount)) ? Number(integrity.warningCount) : prev.warningCount;
				const maxWarnings = Number.isFinite(Number(integrity.maxWarnings)) ? Number(integrity.maxWarnings) : (Number(policyRef.current?.maxWarnings) || prev.maxWarnings);
				const next = {
					...prev,
					warningCount,
					maxWarnings,
					remainingWarnings: Number.isFinite(Number(integrity.remainingWarnings)) ? Number(integrity.remainingWarnings) : Math.max(0, maxWarnings - warningCount),
					integrityStatus: integrity.status || prev.integrityStatus,
					flagged: Boolean(integrity.flagged ?? prev.flagged),
					tabVisibilityChanges: Number.isFinite(Number(integrity.tabVisibilityChanges)) ? Number(integrity.tabVisibilityChanges) : prev.tabVisibilityChanges,
					fullscreenExits: Number.isFinite(Number(integrity.fullscreenExits)) ? Number(integrity.fullscreenExits) : prev.fullscreenExits,
					focusLossEvents: Number.isFinite(Number(integrity.focusLossEvents)) ? Number(integrity.focusLossEvents) : prev.focusLossEvents,
					totalTimeAwaySec: Number.isFinite(Number(integrity.totalTimeAwaySec)) ? Number(integrity.totalTimeAwaySec) : prev.totalTimeAwaySec,
					technicalInterruptions: Number.isFinite(Number(integrity.technicalInterruptions)) ? Number(integrity.technicalInterruptions) : prev.technicalInterruptions,
					deadlineAt: attemptData?.deadlineAt || prev.deadlineAt,
					serverTime: data.serverTime || prev.serverTime,
					attemptStatus: attemptData?.status || prev.attemptStatus,
					breakEndsAt: attemptData?.breakEndsAt || prev.breakEndsAt,
					mockExamStatus: attemptData?.mockExamStatus || prev.mockExamStatus
				};
				onStateChangeRef.current?.(next);
				return next;
			});
			if (initial) acknowledgedRef.current = Math.max(acknowledgedRef.current, Number(integrity.warningCount) || 0);
		}
		if (attemptData) onAttemptSyncRef.current?.(attemptData);
	}, []);

	const buildWarningForEvent = useCallback((event, data) => {
		const integrity = data?.summary || data?.integrity || {};
		const fullPolicy = data?.policy || policyRef.current;
		const maxWarnings = Number.isFinite(Number(integrity.maxWarnings)) ? Number(integrity.maxWarnings) : (Number(fullPolicy?.maxWarnings) || 3);
		const warningNumber = Number(event?.warningNumber) || 0;
		const actionTaken = data?.action || event?.actionTaken || 'WARNING_ONLY';
		const requiresFullscreen = Boolean(fullPolicy?.requireFullscreen)
			&& fullscreenSupportedRef.current
			&& !isFullscreenNow();
		return {
			id: event?.id || makeId('warning'),
			eventType: event?.eventType || 'TECHNICAL_INTERRUPTION',
			label: INTEGRITY_EVENT_LABELS[event?.eventType] || 'Examination integrity event',
			classification: event?.classification || 'CONFIRMED_VISIBILITY',
			occurredAt: event?.occurredAt || new Date().toISOString(),
			durationSec: event?.durationSec ?? null,
			warningNumber,
			maxWarnings,
			remainingWarnings: Number.isFinite(Number(integrity.remainingWarnings)) ? Number(integrity.remainingWarnings) : Math.max(0, maxWarnings - warningNumber),
			actionTaken,
			status: integrity.status || data?.attempt?.integrityStatus || stateRef.current.integrityStatus,
			policy: fullPolicy,
			requiresFullscreen,
			blocking: false,
			metadata: event?.metadata || null
		};
	}, []);

	const postEventBatch = useCallback(async (events, { keepalive = false } = {}) => {
		if (!attemptId || !events?.length) return null;
		if (keepalive) {
			try {
				const token = localStorage.getItem('token') || '';
				fetch(`${API_URL}/api/exams/attempts/${attemptId}/integrity/events`, {
					method: 'POST',
					keepalive: true,
					headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
					body: JSON.stringify({ events })
				}).catch(() => {});
			} catch { /* keepalive is best effort during unload */ }
			return null;
		}
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			pendingQueueRef.current.push(...events);
			return null;
		}
		try {
			const res = await api.post(`/api/exams/attempts/${attemptId}/integrity/events`, { events });
			const data = res.data;
			syncStateFromPayload(data);
			const created = Array.isArray(data?.created) ? data.created : [];
			const warningEvent = [...created].reverse().find(event => event?.warningNumber != null);
			if (warningEvent && Number(warningEvent.warningNumber) > acknowledgedRef.current) {
				const warningObj = buildWarningForEvent(warningEvent, { ...data, summary: data.summary || data.integrity });
				setWarning(prev => prev || warningObj);
			}
			if (['AUTO_SUBMIT', 'TERMINATION'].includes(data?.action)) {
				onActionRef.current?.(data.action, data);
			}
			return data;
		} catch (error) {
			if (!error?.response) {
				pendingQueueRef.current.push(...events);
			} else if (error.response?.data?.code === 'DUPLICATE_ATTEMPT') {
				setDuplicateBlocked(true);
				setWarning(prev => prev || {
					id: makeId('duplicate'),
					eventType: 'DUPLICATE_ATTEMPT',
					label: INTEGRITY_EVENT_LABELS.DUPLICATE_ATTEMPT,
					classification: 'CONFIRMED_VISIBILITY',
					warningNumber: stateRef.current.warningCount,
					maxWarnings: stateRef.current.maxWarnings,
					remainingWarnings: stateRef.current.remainingWarnings,
					actionTaken: 'FLAG_FOR_REVIEW',
					policy: policyRef.current,
					requiresFullscreen: false,
					blocking: true
				});
			}
			return null;
		}
	}, [attemptId, buildWarningForEvent, syncStateFromPayload]);

	const flushPendingQueue = useCallback(async () => {
		if (!pendingQueueRef.current.length || typeof navigator !== 'undefined' && navigator.onLine === false) return;
		const batch = pendingQueueRef.current.splice(0, 20);
		const result = await postEventBatch(batch);
		if (!result) pendingQueueRef.current.unshift(...batch);
	}, [postEventBatch]);

	const sendTechnicalEvent = useCallback((eventType, metadata = {}, durationSec = undefined) => {
		if (eventType === 'CONNECTIVITY_OFFLINE') {
			setTechnicalNotice('Connection interrupted. Your examination timer is server-authoritative and keeps running. Your answers are kept locally; do not close this page.');
		} else if (eventType === 'CONNECTIVITY_RESTORED') {
			setTechnicalNotice('Connection restored. Examination state and warnings have been synchronised.');
			setTimeout(() => setTechnicalNotice(null), 5000);
		}
		const event = {
			clientEventId: `${tabIdRef.current}:${eventType}:${Date.now()}:${++eventCounterRef.current}`,
			eventType,
			classification: 'TECHNICAL',
			occurredAt: new Date().toISOString(),
			durationSec,
			session: sessionRef.current ? Number(sessionRef.current) : undefined,
			metadata
		};
		postEventBatch([event]);
	}, [postEventBatch]);

	const flushIncident = useCallback(({ durationSec = null, keepalive = false } = {}) => {
		if (incidentTimerRef.current) {
			clearTimeout(incidentTimerRef.current);
			incidentTimerRef.current = null;
		}
		const incident = incidentRef.current;
		if (!incident) return;
		incidentRef.current = null;
		const now = Date.now();
		const elapsed = Math.max(0, Math.round((now - incident.startedAt) / 1000));
		const duration = durationSec != null ? Math.max(0, Math.round(durationSec)) : elapsed;
		if (RELATED_INCIDENT_TYPES.has(incident.type) && lastSentRef.current.at && now - lastSentRef.current.at < DEDUPE_WINDOW_MS) {
			if (RELATED_INCIDENT_TYPES.has(lastSentRef.current.type)) return;
		}
		lastSentRef.current = { at: now, type: incident.type };
		const event = {
			clientEventId: `${tabIdRef.current}:${incident.type}:${incident.startedAt}:${++eventCounterRef.current}`,
			eventType: incident.type,
			classification: incident.classification,
			occurredAt: new Date(incident.startedAt).toISOString(),
			durationSec: duration > 0 ? duration : undefined,
			session: sessionRef.current ? Number(sessionRef.current) : undefined,
			metadata: {
				...(incident.metadata || {}),
				...(duration >= EXTENDED_ABSENCE_SECONDS ? { extended: true } : {})
			}
		};
		if (keepalive) {
			postEventBatch([event], { keepalive: true });
		} else {
			postEventBatch([event]);
		}
	}, [postEventBatch]);

	const openIncident = useCallback((type, classification, metadata = {}) => {
		const now = Date.now();
		const existing = incidentRef.current;
		if (existing) {
			const existingPriority = INCIDENT_PRIORITY[existing.type] || 0;
			const newPriority = INCIDENT_PRIORITY[type] || 0;
			if (newPriority > existingPriority) {
				existing.metadata = {
					...(existing.metadata || {}),
					secondaryEvents: [...new Set([...(existing.metadata?.secondaryEvents || []), existing.type])]
				};
				existing.type = type;
				existing.classification = classification;
			} else if (type !== existing.type) {
				existing.metadata = {
					...(existing.metadata || {}),
					secondaryEvents: [...new Set([...(existing.metadata?.secondaryEvents || []), type])]
				};
			}
			existing.metadata = { ...(existing.metadata || {}), ...metadata };
			return existing;
		}
		if (RELATED_INCIDENT_TYPES.has(type) && lastSentRef.current.at && now - lastSentRef.current.at < DEDUPE_WINDOW_MS && RELATED_INCIDENT_TYPES.has(lastSentRef.current.type)) {
			return null;
		}
		incidentRef.current = {
			type,
			classification,
			startedAt: now,
			metadata: { ...metadata }
		};
		return incidentRef.current;
	}, []);

	const requestFullscreen = useCallback(async () => {
		if (typeof document === 'undefined') return false;
		const element = document.documentElement;
		const request = element?.requestFullscreen || element?.webkitRequestFullscreen;
		if (!request) {
			setFullscreenSupported(false);
			fullscreenSupportedRef.current = false;
			return false;
		}
		try {
			await request.call(element, { navigationUI: 'hide' });
		} catch {
			try {
				await request.call(element);
			} catch {
				return false;
			}
		}
		const ok = isFullscreenNow();
		setIsFullscreen(ok);
		return ok;
	}, []);

	const exitFullscreen = useCallback(async () => {
		if (typeof document === 'undefined' || !isFullscreenNow()) return;
		const exit = document.exitFullscreen || document.webkitExitFullscreen;
		if (!exit) return;
		try { await exit.call(document); } catch { /* ignore */ }
		setIsFullscreen(false);
	}, []);

	const startHeartbeat = useCallback(() => {
		if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
		const tick = async () => {
			if (!activeRef.current || allowEventsRef.current || !attemptId) return;
			if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
			try {
				const res = await api.post(`/api/exams/attempts/${attemptId}/integrity/heartbeat`, {
					clientSessionId: clientSessionIdRef.current
				});
				syncStateFromPayload(res.data);
				if (res.data?.attempt?.status && res.data.attempt.status !== 'IN_PROGRESS' && res.data.attempt.mockExamStatus !== 'BREAK') {
					onActionRef.current?.('INACTIVE', res.data);
				}
			} catch (error) {
				if (error?.response?.status === 409 && error.response?.data?.code === 'DUPLICATE_ATTEMPT') {
					setDuplicateBlocked(true);
					setWarning(prev => prev || {
						id: makeId('duplicate'),
						eventType: 'DUPLICATE_ATTEMPT',
						label: INTEGRITY_EVENT_LABELS.DUPLICATE_ATTEMPT,
						classification: 'CONFIRMED_VISIBILITY',
						warningNumber: stateRef.current.warningCount,
						maxWarnings: stateRef.current.maxWarnings,
						remainingWarnings: stateRef.current.remainingWarnings,
						actionTaken: 'FLAG_FOR_REVIEW',
						policy: policyRef.current,
						requiresFullscreen: false,
						blocking: true
					});
				}
			}
		};
		tick();
		heartbeatTimerRef.current = setInterval(tick, HEARTBEAT_INTERVAL_MS);
	}, [attemptId, syncStateFromPayload]);

	const claimLocalTabLock = useCallback(() => {
		if (!attemptId) return true;
		const existing = readTabLock(attemptId);
		const now = Date.now();
		if (existing && existing.tabId !== tabIdRef.current && now - Number(existing.ts || 0) < TAB_LOCK_STALE_MS) {
			return false;
		}
		writeTabLock(attemptId, { tabId: tabIdRef.current, sessionId: clientSessionIdRef.current, ts: now });
		if (lockTimerRef.current) clearInterval(lockTimerRef.current);
		lockTimerRef.current = setInterval(() => {
			writeTabLock(attemptId, { tabId: tabIdRef.current, sessionId: clientSessionIdRef.current, ts: Date.now() });
		}, 2000);
		return true;
	}, [attemptId]);

	const showDuplicateWarning = useCallback(() => {
		setDuplicateBlocked(true);
		setWarning(prev => prev || {
			id: makeId('duplicate'),
			eventType: 'DUPLICATE_ATTEMPT',
			label: INTEGRITY_EVENT_LABELS.DUPLICATE_ATTEMPT,
			classification: 'CONFIRMED_VISIBILITY',
			warningNumber: stateRef.current.warningCount,
			maxWarnings: stateRef.current.maxWarnings,
			remainingWarnings: stateRef.current.remainingWarnings,
			actionTaken: 'FLAG_FOR_REVIEW',
			policy: policyRef.current,
			requiresFullscreen: false,
			blocking: true
		});
	}, []);

	const startSecureSession = useCallback(async ({ mode: requestedMode = modeRef.current, session: requestedSession = sessionRef.current } = {}) => {
		if (!attemptId) return { blocked: true };
		if (!claimLocalTabLock()) {
			showDuplicateWarning();
			postEventBatch([{
				clientEventId: `${tabIdRef.current}:DUPLICATE_ATTEMPT:${Date.now()}:${++eventCounterRef.current}`,
				eventType: 'DUPLICATE_ATTEMPT',
				classification: 'CONFIRMED_VISIBILITY',
				occurredAt: new Date().toISOString(),
				metadata: { reason: 'local_tab_lock' }
			}]).catch(() => {});
			return { blocked: true, code: 'DUPLICATE_ATTEMPT' };
		}
		try {
			const res = await api.post(`/api/exams/attempts/${attemptId}/integrity/start`, {
				clientSessionId: clientSessionIdRef.current,
				tabId: tabIdRef.current,
				mode: requestedMode || 'exam',
				session: requestedSession ? Number(requestedSession) : undefined
			});
			const data = res.data;
			syncStateFromPayload(data, { initial: true });
			setDuplicateBlocked(false);
			setReady(true);
			if (!fullscreenSupportedRef.current && data.policy?.requireFullscreen && !fullscreenUnsupportedRecordedRef.current) {
				fullscreenUnsupportedRecordedRef.current = true;
				sendTechnicalEvent('FULLSCREEN_UNSUPPORTED', { reason: 'Fullscreen API unavailable' });
				setTechnicalNotice('Full-screen mode is not supported by this browser. The examination continues in restricted secure mode with integrity monitoring.');
			}
			if (data.policy?.monitorSessionBreaks === false) { /* policy retained for break UI */ }
			return { ...data, blocked: false, secure: Boolean(data.secureMode) };
		} catch (error) {
			const data = error?.response?.data || {};
			if (data.code === 'DUPLICATE_ATTEMPT' || data.code === 'SIMULTANEOUS_ATTEMPT') {
				if (data.policy) setServerPolicy(data.policy);
				if (data.integrity) syncStateFromPayload({ summary: data.integrity, policy: data.policy }, { initial: false });
				showDuplicateWarning();
				return { blocked: true, code: data.code, error: data.error };
			}
			if (data.code === 'ATTEMPT_EXPIRED' || data.code === 'ATTEMPT_NOT_ACTIVE') {
				syncStateFromPayload(data, { initial: true });
				onActionRef.current?.(data.code === 'ATTEMPT_EXPIRED' ? 'EXPIRED' : 'INACTIVE', data);
				return { blocked: true, code: data.code, error: data.error };
			}
			throw error;
		}
	}, [attemptId, claimLocalTabLock, postEventBatch, sendTechnicalEvent, showDuplicateWarning, syncStateFromPayload]);

	const acknowledgeWarning = useCallback(async () => {
		const current = warningRef.current;
		if (!current) return true;
		if (current.eventType === 'DUPLICATE_ATTEMPT' || current.blocking) {
			setWarning(null);
			setDuplicateBlocked(false);
			const result = await startSecureSession({ mode: modeRef.current, session: sessionRef.current });
			return !result?.blocked;
		}
		if (current.requiresFullscreen && policyRef.current?.requireFullscreen && fullscreenSupportedRef.current) {
			const ok = await requestFullscreen();
			if (!ok) {
				setFullscreenError('Full-screen mode could not be restored. Click Return to Examination to try again. If your browser blocks full-screen, use the emergency exit option.');
				return false;
			}
		}
		setFullscreenError('');
		acknowledgedRef.current = Math.max(acknowledgedRef.current, Number(current.warningNumber) || 0);
		setWarning(null);
		return true;
	}, [requestFullscreen, startSecureSession]);

	const endSecureSession = useCallback(async () => {
		allowEventsRef.current = true;
		if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
		if (lockTimerRef.current) clearInterval(lockTimerRef.current);
		if (attemptId) clearTabLock(attemptId, tabIdRef.current);
		if (incidentTimerRef.current) clearTimeout(incidentTimerRef.current);
		incidentRef.current = null;
		await exitFullscreen();
		setReady(false);
	}, [attemptId, exitFullscreen]);

	const recordClientEvent = useCallback(async (eventType, metadata = {}, classification = 'CONFIRMED_VISIBILITY') => {
		if (!attemptId || !activeRef.current) return null;
		return postEventBatch([{
			clientEventId: `${tabIdRef.current}:${eventType}:${Date.now()}:${++eventCounterRef.current}`,
			eventType,
			classification,
			occurredAt: new Date().toISOString(),
			session: sessionRef.current ? Number(sessionRef.current) : undefined,
			metadata
		}]);
	}, [attemptId, postEventBatch]);

	const retryDuplicateCheck = useCallback(async () => {
		return acknowledgeWarning();
	}, [acknowledgeWarning]);

	// Listeners are installed only while an active secure examination is running.
	useEffect(() => {
		const monitoring = Boolean(active && secure && attemptId);
		if (!monitoring) {
			if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
			if (lockTimerRef.current) clearInterval(lockTimerRef.current);
			if (incidentTimerRef.current) clearTimeout(incidentTimerRef.current);
			incidentRef.current = null;
			return undefined;
		}

		allowEventsRef.current = false;
		lifecycleRegisteredRef.current = true;
		setIsFullscreen(isFullscreenNow());
		startHeartbeat();

		const scheduleIncidentFlush = (delay = 350, options = {}) => {
			if (incidentTimerRef.current) clearTimeout(incidentTimerRef.current);
			incidentTimerRef.current = setTimeout(() => {
				incidentTimerRef.current = null;
				flushIncident(options);
			}, delay);
		};

		const handleVisibilityChange = () => {
			if (typeof document === 'undefined') return;
			if (document.visibilityState === 'hidden' || document.hidden) {
				if (!activeRef.current || allowEventsRef.current || !policyRef.current?.detectTabSwitch) return;
				hiddenAtRef.current = Date.now();
				blurAtRef.current = null;
				openIncident('TAB_SWITCH', 'CONFIRMED_VISIBILITY', { hidden: true });
				if (incidentTimerRef.current) {
					clearTimeout(incidentTimerRef.current);
					incidentTimerRef.current = null;
				}
			} else if (hiddenAtRef.current) {
				const startedAt = hiddenAtRef.current;
				hiddenAtRef.current = null;
				const duration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
				if (incidentRef.current?.type === 'TAB_SWITCH' || incidentRef.current?.type === 'FULLSCREEN_EXIT') {
					flushIncident({ durationSec: duration });
				}
			}
		};

		const handleBlur = () => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.detectFocusLoss) return;
			if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
			blurAtRef.current = Date.now();
			openIncident('WINDOW_BLUR', 'POSSIBLE_FOCUS', { source: 'window.blur' });
		};

		const handleFocus = () => {
			if (!activeRef.current || allowEventsRef.current) return;
			const startedAt = blurAtRef.current;
			blurAtRef.current = null;
			if (!startedAt) return;
			const duration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
			if (incidentRef.current?.type === 'WINDOW_BLUR') {
				flushIncident({ durationSec: duration });
			}
		};

		const handleFullscreenChange = () => {
			const nowFullscreen = isFullscreenNow();
			setIsFullscreen(nowFullscreen);
			if (!nowFullscreen && activeRef.current && !allowEventsRef.current) {
				if (openIncident('FULLSCREEN_EXIT', 'CONFIRMED_VISIBILITY', { fullscreenSupported: fullscreenSupportedRef.current })) {
					scheduleIncidentFlush(320);
				}
			}
		};

		const handleBeforeUnload = event => {
			if (!activeRef.current || allowEventsRef.current || allowUnloadRef.current) return undefined;
			event.preventDefault();
			event.returnValue = '';
			if (incidentRef.current) flushIncident({ keepalive: true });
			openIncident('PAGE_LEAVE', 'CONFIRMED_VISIBILITY', { reason: 'beforeunload' });
			flushIncident({ keepalive: true });
			return '';
		};

		const handlePageHide = () => {
			if (!activeRef.current || allowEventsRef.current || allowUnloadRef.current) return;
			const startedAt = hiddenAtRef.current || blurAtRef.current;
			const duration = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : undefined;
			if (incidentRef.current) {
				flushIncident({ durationSec: duration, keepalive: true });
			} else {
				openIncident('PAGE_LEAVE', 'CONFIRMED_VISIBILITY', { reason: 'pagehide' });
				flushIncident({ durationSec: duration, keepalive: true });
			}
			if (attemptId) clearTabLock(attemptId, tabIdRef.current);
		};

		const handleOnline = () => {
			if (!activeRef.current) return;
			sendTechnicalEvent('CONNECTIVITY_RESTORED', { source: 'online' });
			flushPendingQueue();
			if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
			startHeartbeat();
		};

		const handleOffline = () => {
			if (!activeRef.current) return;
			sendTechnicalEvent('CONNECTIVITY_OFFLINE', { source: 'offline' });
		};

		const handleCopy = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictCopy) return;
			if (!selectionIsExamContent()) return;
			event.preventDefault();
			if (openIncident('COPY_BLOCKED', 'CONFIRMED_VISIBILITY', { action: 'copy' })) {
				scheduleIncidentFlush(250);
			}
		};

		const handleCut = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictCopy) return;
			if (!selectionIsExamContent()) return;
			event.preventDefault();
			if (openIncident('COPY_BLOCKED', 'CONFIRMED_VISIBILITY', { action: 'cut' })) {
				scheduleIncidentFlush(250);
			}
		};

		const handlePaste = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictPaste) return;
			const target = event.target instanceof Element ? event.target : null;
			if (target && !target.closest('.secure-exam-layout')) return;
			event.preventDefault();
			if (openIncident('PASTE_BLOCKED', 'CONFIRMED_VISIBILITY', { target: 'constructed_response' })) {
				scheduleIncidentFlush(250);
			}
		};

		const handleContextMenu = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictCopy) return;
			const target = event.target instanceof Element ? event.target : null;
			if (!target?.closest('.secure-exam-layout .exam-paper')) return;
			if (editableTarget(target)) return;
			event.preventDefault();
			const now = Date.now();
			if (now - lastContextMenuAtRef.current < 5000) return;
			lastContextMenuAtRef.current = now;
			sendTechnicalEvent('CONTEXT_MENU_BLOCKED', { action: 'contextmenu' });
		};

		const handlePrintAttempt = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictCopy) return;
			event.preventDefault();
			if (openIncident('PRINT_BLOCKED', 'CONFIRMED_VISIBILITY', { action: 'print' })) {
				scheduleIncidentFlush(250);
			}
		};

		const handleKeyDown = event => {
			if (!activeRef.current || allowEventsRef.current) return;
			const key = String(event.key || '').toLowerCase();
			if ((event.ctrlKey || event.metaKey) && key === 'p') {
				handlePrintAttempt(event);
			}
		};

		const handleDragStart = event => {
			if (!activeRef.current || allowEventsRef.current || !policyRef.current?.restrictCopy) return;
			const target = event.target instanceof Element ? event.target : null;
			if (target?.closest('.secure-exam-layout .exam-paper') && !editableTarget(target)) {
				event.preventDefault();
			}
		};

		const handlePopState = () => {
			if (!activeRef.current || allowEventsRef.current) return;
			// Keep the candidate on the secure exam page and record the navigation attempt.
			try {
				window.history.pushState({ ...(window.history.state || {}), __milvenExamGuard: true }, '', window.location.href);
			} catch { /* ignore */ }
			if (openIncident('NAVIGATION_ATTEMPT', 'CONFIRMED_VISIBILITY', { action: 'browser_back' })) {
				scheduleIncidentFlush(250);
			}
		};

		try {
			const guardState = { ...(window.history.state || {}), __milvenExamGuard: true };
			if (!window.history.state?.__milvenExamGuard) {
				window.history.pushState(guardState, '', window.location.href);
			}
		} catch { /* ignore */ }

		document.addEventListener('visibilitychange', handleVisibilityChange);
		window.addEventListener('blur', handleBlur);
		window.addEventListener('focus', handleFocus);
		document.addEventListener('fullscreenchange', handleFullscreenChange);
		document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
		window.addEventListener('beforeunload', handleBeforeUnload);
		window.addEventListener('pagehide', handlePageHide);
		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		document.addEventListener('copy', handleCopy, true);
		document.addEventListener('cut', handleCut, true);
		document.addEventListener('paste', handlePaste, true);
		document.addEventListener('contextmenu', handleContextMenu, true);
		document.addEventListener('keydown', handleKeyDown, true);
		document.addEventListener('dragstart', handleDragStart, true);
		window.addEventListener('popstate', handlePopState);
		window.addEventListener('beforeprint', handlePrintAttempt);

		return () => {
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			window.removeEventListener('blur', handleBlur);
			window.removeEventListener('focus', handleFocus);
			document.removeEventListener('fullscreenchange', handleFullscreenChange);
			document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
			window.removeEventListener('beforeunload', handleBeforeUnload);
			window.removeEventListener('pagehide', handlePageHide);
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('offline', handleOffline);
			document.removeEventListener('copy', handleCopy, true);
			document.removeEventListener('cut', handleCut, true);
			document.removeEventListener('paste', handlePaste, true);
			document.removeEventListener('contextmenu', handleContextMenu, true);
			document.removeEventListener('keydown', handleKeyDown, true);
			document.removeEventListener('dragstart', handleDragStart, true);
			window.removeEventListener('popstate', handlePopState);
			window.removeEventListener('beforeprint', handlePrintAttempt);
			if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
			if (lockTimerRef.current) clearInterval(lockTimerRef.current);
			if (incidentTimerRef.current) clearTimeout(incidentTimerRef.current);
			incidentRef.current = null;
			hiddenAtRef.current = null;
			blurAtRef.current = null;
			lifecycleRegisteredRef.current = false;
		};
	}, [active, secure, attemptId, flushIncident, flushPendingQueue, openIncident, sendTechnicalEvent, startHeartbeat]);

	useEffect(() => {
		if (!active && !secure) return undefined;
		return () => {
			if (attemptId) clearTabLock(attemptId, tabIdRef.current);
		};
	}, [active, secure, attemptId]);

	useEffect(() => {
		setState(prev => {
			const maxWarnings = Number(policy?.maxWarnings) || prev.maxWarnings || 3;
			return {
				...prev,
				maxWarnings,
				remainingWarnings: Math.max(0, maxWarnings - prev.warningCount)
			};
		});
	}, [policy?.maxWarnings]);

	return useMemo(() => ({
		policy,
		state,
		warning,
		warningCount: state.warningCount,
		maxWarnings: state.maxWarnings,
		remainingWarnings: state.remainingWarnings,
		integrityStatus: state.integrityStatus,
		flagged: state.flagged,
		deadlineAt: state.deadlineAt,
		serverTime: state.serverTime,
		attemptStatus: state.attemptStatus,
		breakEndsAt: state.breakEndsAt,
		fullscreenSupported,
		isFullscreen,
		fullscreenError,
		duplicateBlocked,
		technicalNotice,
		ready,
		requestFullscreen,
		exitFullscreen,
		startSecureSession,
		acknowledgeWarning,
		retryDuplicateCheck,
		endSecureSession,
		recordClientEvent,
		clearWarning: () => setWarning(null),
		clearTechnicalNotice: () => setTechnicalNotice(null)
	}), [
		policy,
		state,
		warning,
		fullscreenSupported,
		isFullscreen,
		fullscreenError,
		duplicateBlocked,
		technicalNotice,
		ready,
		requestFullscreen,
		exitFullscreen,
		startSecureSession,
		acknowledgeWarning,
		retryDuplicateCheck,
		endSecureSession,
		recordClientEvent
	]);
}
