import { cn } from '@/lib/utils';

export function CompactSessionTimeline({ steps = [], current = 0 }) {
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{steps.map((step, index) => {
				const done = index < current;
				const active = index === current;
				return (
					<span
						key={`${step.title}-${index}`}
						className={cn(
							'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
							active
								? 'border-[#102540] bg-[#102540] text-white'
								: done
									? 'border-emerald-200 bg-emerald-50 text-emerald-700'
									: 'border-slate-200 bg-white text-slate-500'
						)}
					>
						<span className="font-semibold">{step.title}</span>
						{step.description && <span className="opacity-70">{step.description}</span>}
					</span>
				);
			})}
		</div>
	);
}

export function CompactScoreStrip({ items = [] }) {
	if (!items.length) return null;
	return (
		<div
			className={cn(
				'mb-3 grid divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50',
				items.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
			)}
		>
			{items.map((item) => (
				<div key={item.label} className="min-w-0 px-2 py-2 text-center sm:px-3">
					<p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</p>
					<p className={cn('mt-0.5 text-lg font-bold leading-tight', item.tone || 'text-[#102540]')}>{item.value}</p>
				</div>
			))}
		</div>
	);
}
