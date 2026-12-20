import React from 'react';
import { Tooltip } from 'antd';
import { Loader2, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import './milven-ui.css';

export function MilvenPageHeader({ title, subtitle, eyebrow = 'MILVEN ADMINISTRATION', icon, extra }) {
	// Clean, shadcn-style page header: plain title + description, actions on the right.
	// `eyebrow` and `icon` are still accepted for compatibility; the eyebrow renders as
	// a quiet overline instead of a coloured pill.
	const overline = eyebrow && eyebrow !== 'MILVEN ADMINISTRATION' ? eyebrow : null;
	return (
		<div className="milven-page-header">
			<div className="milven-page-header-main">
				{icon && <div className="milven-page-header-icon">{icon}</div>}
				<div className="milven-page-header-copy">
					{overline && <div className="milven-page-header-eyebrow">{overline}</div>}
					<h1 className="milven-page-header-title">{title}</h1>
					{subtitle && <p className="milven-page-header-subtitle">{subtitle}</p>}
				</div>
			</div>
			{extra && <div className="milven-page-header-extra">{extra}</div>}
		</div>
	);
}

export function MilvenMetricCard({ title, value, icon, iconBg, tone = 'navy', loading, trend, suffix }) {
	return (
		<Card className={cn('milven-metric-card', `milven-metric-${tone}`)}>
			<div className="milven-metric-body">
				<div className="milven-metric-copy">
					<span className="milven-metric-label text-muted-foreground">{title}</span>
					{loading ? (
						<Skeleton className="mt-2 h-8 w-20" />
					) : (
						<strong className="milven-metric-value">
							{value?.toLocaleString?.() ?? value ?? 0}
							{suffix && <span className="milven-metric-suffix">{suffix}</span>}
						</strong>
					)}
					{trend && <span className="milven-metric-trend">{trend}</span>}
				</div>
				{icon && (
					<div className={cn('milven-metric-icon', `milven-metric-icon-${tone}`)} style={iconBg ? { background: iconBg } : undefined}>
						{icon}
					</div>
				)}
			</div>
		</Card>
	);
}

export function MilvenCard({ className = '', style, styles, children, ...props }) {
	return (
		<Card className={cn('milven-card', className)} style={style} {...props}>
			<div style={styles?.body}>{children}</div>
		</Card>
	);
}

export function MilvenStatusBadge({ tone = 'neutral', children, dot = true, className = '', ...props }) {
	const normalizedTone = String(tone || 'neutral').toLowerCase();
	return (
		<Badge
			variant="outline"
			dot={dot}
			className={cn('milven-status-badge', `milven-status-${normalizedTone}`, className)}
			{...props}
		>
			{children}
		</Badge>
	);
}

export const MilvenIconButton = React.forwardRef(({ label, tone = 'default', icon, className = '', ...props }, ref) => (
	<Tooltip title={label} mouseEnterDelay={0.35}>
		<button
			ref={ref}
			type="button"
			aria-label={label}
			className={cn('action-btn', `action-btn-${tone}`, className)}
			{...props}
		>
			{icon}
		</button>
	</Tooltip>
));
MilvenIconButton.displayName = 'MilvenIconButton';

export function MilvenFilterChip({ active = false, icon, count, children, className = '', ...props }) {
	return (
		<button
			type="button"
			aria-pressed={active}
			className={cn('milven-filter-chip', active && 'is-active', className)}
			{...props}
		>
			{icon}
			<span>{children}</span>
			{count !== undefined && count !== null ? <span className="milven-filter-chip-count">{count}</span> : null}
		</button>
	);
}

export function MilvenEmptyState({ title = 'Nothing here yet', description, action }) {
	return (
		<Card className="milven-empty-state">
			<div className="milven-empty-mark" aria-hidden="true">M</div>
			<strong>{title}</strong>
			{description && <p>{description}</p>}
			{action}
		</Card>
	);
}

export function MilvenSectionHeader({ title, actions, className = '' }) {
	return (
		<div className={cn('milven-section-header', className)}>
			<div className="milven-section-header-title">{title}</div>
			{actions ? <div className="milven-section-header-actions">{actions}</div> : null}
		</div>
	);
}

export function MilvenChartCard({ heading, title, desc, children, loading, className = '', size = 'small', status = 'profit' }) {
	return (
		<Card className={cn('milven-chart-card', className)}>
			{heading ? <div className="milven-chart-card-heading">{heading}</div> : null}
			{loading ? (
				<Skeleton className="mx-5 mt-4 h-36 w-[calc(100%-2.5rem)]" />
			) : (
				<>
					{(title !== undefined || desc) && (
						<div className="milven-chart-card-summary">
							<div className={status === 'loss' ? 'text-2xl font-semibold tracking-tight text-destructive' : 'text-2xl font-semibold tracking-tight text-foreground'}>{title}</div>
							{desc && <div className="text-xs text-muted-foreground">{desc}</div>}
						</div>
					)}
					{children}
				</>
			)}
		</Card>
	);
}

export function MilvenSearchInput({ value, onChange, placeholder = 'Search...', className = '', style, onPressEnter, allowClear = true, ...props }) {
	return (
		<div className={cn('milven-search-input relative', className)} style={style}>
			<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
			<Input
				value={value}
				onChange={onChange}
				onKeyDown={event => {
					if (event.key === 'Enter') onPressEnter?.();
				}}
				placeholder={placeholder}
				className="h-[38px] rounded-[10px] border-[#dbe3ee] bg-white pl-9 pr-9"
				{...props}
			/>
			{allowClear && value ? (
				<button
					type="button"
					className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[#f1f5f9] hover:text-[#102540]"
					aria-label="Clear search"
					onClick={() => onChange?.({ target: { value: '' } })}
				>
					<X className="h-3.5 w-3.5" />
				</button>
			) : null}
		</div>
	);
}

export function MilvenSpinner() {
	return (
		<div className="milven-spinner">
			<Loader2 className="h-5 w-5 animate-spin text-[#102540]" aria-label="Loading" />
		</div>
	);
}

export function MilvenUserCard({ name, description, avatar, action, className = '' }) {
	return (
		<Card className={cn('milven-user-card overflow-hidden', className)}>
			<div className="flex min-w-0">
				<div className="flex w-16 flex-none items-center justify-center border-r border-border bg-muted text-2xl text-foreground">
					{avatar}
				</div>
				<div className="min-w-0 flex-1 p-4">
					<CardTitle>{name}</CardTitle>
					<div className="mt-1 text-sm text-muted-foreground">{description}</div>
					{action ? <div className="mt-2">{action}</div> : null}
				</div>
			</div>
		</Card>
	);
}
