import React from 'react';

export default function MilvenAcademicMetric({
	icon,
	label,
	value,
	loading = false,
	compact = false,
	className = ''
}) {
	const hasValue = value !== null && value !== undefined;
	const displayValue = loading ? '…' : (hasValue ? value : '—');
	const accessibleValue = loading ? 'loading' : (hasValue ? value : 'unavailable');
	return (
		<div
			className={`milven-academic-metric${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
			aria-label={`${label}: ${accessibleValue}`}
			title={!loading && !hasValue ? `${label} count unavailable` : undefined}
		>
			<span className="milven-academic-metric-icon" aria-hidden="true">{icon}</span>
			<span className="milven-academic-metric-label">{label}:</span>
			<span className={`milven-academic-metric-value${!hasValue && !loading ? ' is-unavailable' : ''}`}>{displayValue}</span>
		</div>
	);
}
