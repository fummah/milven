export function getPerformanceTone(percent) {
	const value = Number(percent);
	if (!Number.isFinite(value) || value < 50) return 'red';
	if (value < 70) return 'amber';
	return 'green';
}

export function clampPerformancePercent(percent) {
	const value = Number(percent);
	if (!Number.isFinite(value)) return 0;
	return Math.min(100, Math.max(0, value));
}
