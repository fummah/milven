import { clampPerformancePercent, getPerformanceTone } from './performanceBreakdown.js';

export function hasActualVolumePerformance(item) {
	if (item?.status && item.status !== 'actual') return false;
	return item?.percent != null && Number.isFinite(Number(item.percent));
}

export function isVolumeAttempted(item) {
	if (Number(item?.answerCount || 0) > 0) return true;
	if (item?.attempted === true && item?.status !== 'not_attempted') return true;
	return hasActualVolumePerformance(item);
}

export function formatVolumePercent(item) {
	if (hasActualVolumePerformance(item)) return `${Math.round(Number(item.percent))}%`;
	if (!isVolumeAttempted(item)) return 'Not attempted';
	const answers = Number(item?.answerCount || 0);
	const answerLabel = `${answers} answer${answers === 1 ? '' : 's'}`;
	if (Number(item?.pendingCount || 0) > 0 && Number(item?.total || 0) <= 0) {
		return `${answerLabel} · Pending grading`;
	}
	return `${answerLabel} · Insufficient data`;
}

export function getVolumeTone(item) {
	if (!hasActualVolumePerformance(item)) return 'muted';
	return getPerformanceTone(item.percent);
}

export function getVolumeFillPercent(item) {
	if (!hasActualVolumePerformance(item)) return 0;
	return clampPerformancePercent(item.percent);
}

export function getVolumePeerGap(item) {
	if (!hasActualVolumePerformance(item) || item?.peerPercent == null || !Number.isFinite(Number(item.peerPercent))) return null;
	return Math.round((Number(item.percent) - Number(item.peerPercent)) * 10) / 10;
}

export function sortDashboardVolumes(volumes = [], tab = 'weakest') {
	const list = Array.isArray(volumes) ? [...volumes] : [];
	return list.sort((a, b) => {
		const aActual = hasActualVolumePerformance(a);
		const bActual = hasActualVolumePerformance(b);
		if (aActual !== bActual) return aActual ? -1 : 1;
		if (aActual && bActual) {
			const difference = Number(a.percent) - Number(b.percent);
			if (difference !== 0) return tab === 'strongest' ? -difference : difference;
		}
		const aAttempted = isVolumeAttempted(a);
		const bAttempted = isVolumeAttempted(b);
		if (aAttempted !== bAttempted) return aAttempted ? -1 : 1;
		const aOrder = Number.isFinite(Number(a?.order)) ? Number(a.order) : 0;
		const bOrder = Number.isFinite(Number(b?.order)) ? Number(b.order) : 0;
		return (aOrder - bOrder) || String(a?.name || '').localeCompare(String(b?.name || ''));
	});
}
