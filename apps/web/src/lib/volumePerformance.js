import { clampPerformancePercent, getPerformanceTone } from './performanceBreakdown.js';

export function isVolumeAttempted(item) {
	if (item?.attempted === false || item?.percent == null) return false;
	return Number.isFinite(Number(item.percent));
}

export function formatVolumePercent(item) {
	if (!isVolumeAttempted(item)) return 'Not attempted';
	return `${Math.round(Number(item.percent))}%`;
}

export function getVolumeTone(item) {
	if (!isVolumeAttempted(item)) return 'muted';
	return getPerformanceTone(item.percent);
}

export function getVolumeFillPercent(item) {
	if (!isVolumeAttempted(item)) return 0;
	return clampPerformancePercent(item.percent);
}

export function sortDashboardVolumes(volumes = [], tab = 'weakest') {
	const list = Array.isArray(volumes) ? [...volumes] : [];
	return list.sort((a, b) => {
		const aAttempted = isVolumeAttempted(a);
		const bAttempted = isVolumeAttempted(b);
		if (aAttempted !== bAttempted) return aAttempted ? -1 : 1;
		if (aAttempted && bAttempted) {
			const difference = Number(a.percent) - Number(b.percent);
			if (difference !== 0) return tab === 'strongest' ? -difference : difference;
		}
		const aOrder = Number.isFinite(Number(a?.order)) ? Number(a.order) : 0;
		const bOrder = Number.isFinite(Number(b?.order)) ? Number(b.order) : 0;
		return (aOrder - bOrder) || String(a?.name || '').localeCompare(String(b?.name || ''));
	});
}
