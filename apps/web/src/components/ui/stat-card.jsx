import * as React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '@/lib/utils';
import { Card } from './card';

const TONES = {
	blue: {
		icon: 'bg-[#eff6ff] text-[#1d4ed8]',
		bar: 'from-[#1d4ed8] to-[#60a5fa]'
	},
	green: {
		icon: 'bg-[#ecfdf3] text-[#166534]',
		bar: 'from-[#16a34a] to-[#4ade80]'
	},
	amber: {
		icon: 'bg-[#fff7e6] text-[#92400e]',
		bar: 'from-[#d97706] to-[#fbbf24]'
	},
	navy: {
		icon: 'bg-[#eef2f7] text-[#102540]',
		bar: 'from-[#102540] to-[#1e3a5f]'
	},
	cyan: {
		icon: 'bg-[#ecfeff] text-[#0e7490]',
		bar: 'from-[#0891b2] to-[#22d3ee]'
	},
	violet: {
		icon: 'bg-[#f5f3ff] text-[#6d28d9]',
		bar: 'from-[#7c3aed] to-[#a78bfa]'
	}
};

export function Progress({ value = 0, className, barClassName }) {
	const safe = Math.max(0, Math.min(100, Number(value) || 0));
	return (
		<div
			className={cn('h-[7px] w-full overflow-hidden rounded-full bg-[#eef2f7]', className)}
			role="progressbar"
			aria-valuenow={safe}
			aria-valuemin={0}
			aria-valuemax={100}
		>
			<div
				className={cn('h-full rounded-full bg-gradient-to-r from-[#1d4ed8] to-[#60a5fa] transition-[width] duration-500', barClassName)}
				style={{ width: `${safe}%` }}
			/>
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
	to,
	href,
	className,
	badge
}) {
	const palette = TONES[tone] || TONES.blue;
	const isInteractive = Boolean(onClick || to || href);
	const contentClassName = cn(
		'flex h-full min-h-[184px] w-full flex-col p-[18px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102540]/20',
		isInteractive && 'cursor-pointer'
	);
	const content = (
		<>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<p className="text-[13px] font-medium leading-5 text-[#64748b]">{label}</p>
					<div className="mt-2 flex flex-wrap items-baseline gap-1.5">
						<span className="text-[32px] font-bold leading-none tracking-[-0.03em] text-[#102540]">{value}</span>
						{suffix ? <span className="text-xs font-medium text-[#64748b]">{suffix}</span> : null}
					</div>
				</div>
				{icon ? (
					<span className={cn('flex h-10 w-10 flex-none items-center justify-center rounded-xl', palette.icon)}>
						{icon}
					</span>
				) : null}
			</div>
			{hint ? (
				<p className="mt-2.5 min-h-[18px] text-xs leading-[18px] text-[#64748b]">{hint}</p>
			) : (
				<div className="mt-2.5 min-h-[18px]" aria-hidden="true" />
			)}
			<div className="mt-auto pt-4">
				{typeof progress === 'number' ? (
					<Progress value={progress} barClassName={palette.bar} />
				) : (
					<div className="h-[7px] w-full" aria-hidden="true" />
				)}
			</div>
			{(footer || badge) ? (
				<div className="mt-3 flex items-center justify-between gap-2">
					{footer ? (
						<span className="inline-flex items-center gap-1 text-xs font-medium text-[#102540] transition-colors group-hover:text-[#1b3557] group-hover:underline">
							{footer}
						</span>
					) : <span />}
					{badge || (isInteractive ? (
						<ArrowUpRight className="h-4 w-4 text-[#64748b] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#102540]" />
					) : null)}
				</div>
			) : null}
		</>
	);
	return (
		<Card
			className={cn(
				'group relative h-full overflow-hidden rounded-[14px] border border-[#e4eaf2] bg-white text-card-foreground shadow-[0_1px_2px_rgba(16,37,64,0.04)] transition-[transform,border-color,box-shadow] duration-200 ease-out',
				isInteractive && 'hover:-translate-y-0.5 hover:border-[#d4dfec] hover:shadow-[0_12px_28px_-18px_rgba(16,37,64,0.32)]',
				className
			)}
		>
			{href ? (
				<a href={href} className={contentClassName}>{content}</a>
			) : to ? (
				<Link to={to} className={contentClassName}>{content}</Link>
			) : (
				<div
					role={onClick ? 'button' : undefined}
					tabIndex={onClick ? 0 : undefined}
					onClick={onClick}
					onKeyDown={onClick ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(event); } } : undefined}
					className={contentClassName}
				>
					{content}
				</div>
			)}
		</Card>
	);
}
