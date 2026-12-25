/**
 * Format a numerical examination point value using Milven's preferred CFA
 * terminology with correct singular and plural forms ("1 point", "2 points").
 */
export function formatPoints(value) {
	const count = Number(value);
	const safeCount = Number.isFinite(count) ? count : 0;
	return `${safeCount} ${safeCount === 1 ? 'point' : 'points'}`;
}
