import React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import './milven-ui.css';

export function MilvenPageHeader({ title, subtitle, eyebrow = 'MILVEN ADMINISTRATION', icon, extra }) {
	return (
		<Card className="milven-page-header border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
			<div className="milven-page-header-main">
				{icon && <div className="milven-page-header-icon">{icon}</div>}
				<div className="milven-page-header-copy">
					{eyebrow && (
						<Badge className="milven-page-header-eyebrow border-[#e8d8a6] bg-[#fffaf0] text-[#a16207] hover:bg-[#fffaf0] font-heading font-bold tracking-[0.18em]">
							{eyebrow}
						</Badge>
					)}
					<h1 className="milven-page-header-title font-heading font-extrabold tracking-tight">{title}</h1>
					{subtitle && <p className="milven-page-header-subtitle text-muted-foreground">{subtitle}</p>}
				</div>
			</div>
			{extra && <div className="milven-page-header-extra">{extra}</div>}
		</Card>
	);
}

export function MilvenMetricCard({ title, value, icon, iconBg, loading, trend, suffix }) {
	return (
		<Card className="milven-metric-card border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
			<div className="milven-metric-body">
				<div className="milven-metric-copy">
					<span className="milven-metric-label text-muted-foreground">{title}</span>
					{loading ? (
						<Skeleton className="mt-2 h-8 w-20" />
					) : (
						<strong className="milven-metric-value font-heading font-extrabold">
							{value?.toLocaleString?.() ?? value ?? 0}
							{suffix && <span className="milven-metric-suffix">{suffix}</span>}
						</strong>
					)}
					{trend && <span className="milven-metric-trend">{trend}</span>}
				</div>
				{icon && (
					<div className="milven-metric-icon" style={{ background: iconBg }}>
						{icon}
					</div>
				)}
			</div>
		</Card>
	);
}

export function MilvenCard({ className = '', style, styles, children, ...props }) {
	return (
		<Card className={cn('milven-card border-border bg-white shadow-milven', className)} style={style} {...props}>
			<div style={styles?.body}>{children}</div>
		</Card>
	);
}

export function MilvenStatusBadge({ tone = 'neutral', children }) {
	return (
		<Badge variant="outline" className={`milven-status-badge milven-status-${tone}`}>
			{children}
		</Badge>
	);
}

export function MilvenEmptyState({ title = 'Nothing here yet', description, action }) {
	return (
		<Card className="milven-empty-state border-border bg-gradient-to-br from-white to-[#f8fbff] shadow-none">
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
			<div className="milven-section-header-title font-heading font-bold">{title}</div>
			{actions ? <div className="milven-section-header-actions">{actions}</div> : null}
		</div>
	);
}

export function MilvenChartCard({ heading, title, desc, children, loading, className = '', size = 'small', status = 'profit' }) {
	return (
		<Card className={cn('milven-chart-card border border-border bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]', className)}>
			{heading ? <div className="milven-chart-card-heading">{heading}</div> : null}
			{loading ? (
				<Skeleton className="mx-5 mt-4 h-36 w-[calc(100%-2.5rem)]" />
			) : (
				<>
					{(title !== undefined || desc) && (
						<div className="milven-chart-card-summary">
							<div className={status === 'loss' ? 'text-2xl font-bold text-destructive' : 'text-2xl font-bold text-[#102540]'}>{title}</div>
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
				className="h-10 bg-white pl-9 pr-9"
				{...props}
			/>
			{allowClear && value ? (
				<button
					type="button"
					className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
		<Card className={cn('milven-user-card overflow-hidden border-border bg-white shadow-milven', className)}>
			<div className="flex min-w-0">
				<div className="flex w-20 flex-none items-center justify-center bg-gradient-to-br from-[#102540] to-[#1a3a5c] text-3xl text-[#d4a72c]">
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
