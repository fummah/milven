import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function MilvenAcademicMetric({
	icon,
	label,
	value,
	loading = false,
	compact = false,
	className = '',
	to,
	ariaLabel
}) {
	const hasValue = value !== null && value !== undefined;
	const displayValue = loading ? '…' : (hasValue ? value : '—');
	const accessibleValue = loading ? 'loading' : (hasValue ? value : 'unavailable');
	const interactive = Boolean(to);
	const accessibleLabel = ariaLabel ? `${ariaLabel}: ${accessibleValue}` : `${label}: ${accessibleValue}`;
	const classes = `milven-academic-metric${compact ? ' is-compact' : ''}${interactive ? ' is-interactive' : ''}${className ? ` ${className}` : ''}`;
	const content = (
		<>
			<span className="milven-academic-metric-icon" aria-hidden="true">{icon}</span>
			<span className="milven-academic-metric-label">{label}</span>
			<span className={`milven-academic-metric-value${!hasValue && !loading ? ' is-unavailable' : ''}`}>{displayValue}</span>
			{interactive ? <ChevronRight className="milven-academic-metric-chevron" size={14} strokeWidth={1.9} aria-hidden="true" /> : null}
		</>
	);
	if (interactive) {
		return (
			<Link
				to={to}
				className={classes}
				aria-label={accessibleLabel}
			>
				{content}
			</Link>
		);
	}
	return (
		<div
			className={classes}
			aria-label={accessibleLabel}
			title={!loading && !hasValue ? `${label} count unavailable` : undefined}
		>
			{content}
		</div>
	);
}
