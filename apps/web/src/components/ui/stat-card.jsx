import * as React from 'react';
import { ArrowUpRight } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Card } from './card';

const TONES = {
	blue: {
		icon: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]',
		bar: 'from-[#1d4ed8] to-[#60a5fa]',
		value: 'text-[#1d4ed8]'
	},
	green: {
		icon: 'border-[#dcfce7] bg-[#f0fdf4] text-[#16a34a]',
		bar: 'from-[#16a34a] to-[#4ade80]',
		value: 'text-[#16a34a]'
	},
	amber: {
		icon: 'border-[#fef3c7] bg-[#fffbeb] text-[#d97706]',
		bar: 'from-[#d97706] to-[#fbbf24]',
		value: 'text-[#d97706]'
	},
	navy: {
		icon: 'border-[#dbe3ee] bg-[#f4f7fb] text-[#102540]',
		bar: 'from-[#102540] to-[#1e3a5f]',
		value: 'text-[#102540]'
	},
	cyan: {
		icon: 'border-[#cffafe] bg-[#ecfeff] text-[#0891b2]',
		bar: 'from-[#0891b2] to-[#22d3ee]',
		value: 'text-[#0891b2]'
	},
	violet: {
		icon: 'border-[#ede9fe] bg-[#f5f3ff] text-[#7c3aed]',
		bar: 'from-[#7c3aed] to-[#a78bfa]',
		value: 'text-[#7c3aed]'
	}
};

export function Progress({ value = 0, className, barClassName }) {
	const safe = Math.max(0, Math.min(100, Number(value) || 0));
	return (
		<div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-[#eef2f7]', className)} role="progressbar" aria-valuenow={safe} aria-valuemin={0} aria-valuemax={100}>
			<div className={cn('h-full rounded-full bg-gradient-to-r from-[#1d4ed8] to-[#60a5fa] transition-[width] duration-500', barClassName)} style={{ width: `${safe}%` }} />
		</div>
	);
}

export function StatCard({
	label,
	value,
	suffix,
	hint,
	icon,
	tone = 'blue',
	progress,
	footer,
	onClick,
	className,
	badge
}) {
	const palette = TONES[tone] || TONES.blue;
	return (
		<Card
			className={cn(
				'group relative overflow-hidden border-border bg-white shadow-milven transition-all duration-200',
				onClick && 'cursor-pointer text-left hover:-translate-y-0.5 hover:border-[#c7d7ea] hover:shadow-milven-lg',
				className
			)}
		>
			<div
				role={onClick ? 'button' : undefined}
				tabIndex={onClick ? 0 : undefined}
				onClick={onClick}
				onKeyDown={onClick ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(event); } } : undefined}
				className="block w-full p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd]"
			>
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7c8ba1]">{label}</p>
						<div className="mt-2 flex flex-wrap items-baseline gap-1.5">
							<span className={cn('text-[30px] font-bold leading-none tracking-tight text-[#102540]', palette.value)}>{value}</span>
							{suffix ? <span className="text-xs font-medium text-muted-foreground">{suffix}</span> : null}
						</div>
						{hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
					</div>
					{icon ? (
						<span className={cn('flex h-11 w-11 flex-none items-center justify-center rounded-xl border shadow-sm', palette.icon)}>
							{icon}
						</span>
					) : null}
				</div>
				{typeof progress === 'number' ? (
					<Progress value={progress} className="mt-4" barClassName={palette.bar} />
				) : (
					<div className="mt-4 h-1.5" aria-hidden="true" />
				)}
				{(footer || badge) ? (
					<div className="mt-3.5 flex items-center justify-between gap-2">
						<span className="text-xs font-semibold text-[#1d4ed8] group-hover:underline">{footer}</span>
						{badge || (onClick ? <ArrowUpRight className="h-3.5 w-3.5 text-[#94a3b8]" /> : null)}
					</div>
				) : null}
			</div>
		</Card>
	);
}
