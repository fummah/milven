import * as React from 'react';
import { DayPicker } from 'react-day-picker';
import { format } from 'date-fns';
import { CalendarDays, X } from 'lucide-react';
import 'react-day-picker/style.css';

import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

function parseDate(value) {
	if (!value) return undefined;
	if (value instanceof Date) return value;
	const parsed = new Date(value);
	return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function DatePicker({
	value,
	onChange,
	placeholder = 'Pick a date',
	disabled = false,
	disabledDays,
	fromDate,
	toDate,
	className,
	clearable = true,
	'aria-label': ariaLabel
}) {
	const [open, setOpen] = React.useState(false);
	const selected = parseDate(value);

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					aria-label={ariaLabel || placeholder}
					aria-expanded={open}
					disabled={disabled}
					className={cn(
						'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-white px-3 text-left text-sm shadow-sm transition-colors',
						'hover:border-[#cbd5e1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] focus-visible:ring-offset-1',
						disabled && 'cursor-not-allowed opacity-60',
						className
					)}
				>
					<span className={cn('flex items-center gap-2 truncate', !selected && 'text-muted-foreground')}>
						<CalendarDays className="h-4 w-4 text-[#64748b]" />
						{selected ? format(selected, 'dd MMM yyyy') : placeholder}
					</span>
					{clearable && selected && !disabled ? (
						<span
							role="button"
							tabIndex={-1}
							aria-label="Clear date"
							className="rounded-full p-0.5 text-muted-foreground hover:bg-[#f1f5f9] hover:text-foreground"
							onClick={(event) => {
								event.stopPropagation();
								onChange?.(undefined);
							}}
						>
							<X className="h-3.5 w-3.5" />
						</span>
					) : null}
				</button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-auto p-3">
				<DayPicker
					mode="single"
					selected={selected}
					onSelect={(date) => {
						onChange?.(date);
						if (date) setOpen(false);
					}}
					disabled={disabledDays || (fromDate || toDate ? [{ before: fromDate || new Date(1900, 0, 1), after: toDate || new Date(2999, 11, 31) }] : undefined)}
					showOutsideDays
					classNames={{
						months: 'flex flex-col gap-3',
						month: 'space-y-3',
						caption: 'flex items-center justify-between px-1',
						caption_label: 'text-sm font-semibold text-[#102540]',
						nav: 'flex items-center gap-1',
						button_previous: 'inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-white text-[#475569] hover:bg-[#f8fafc]',
						button_next: 'inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-white text-[#475569] hover:bg-[#f8fafc]',
						month_grid: 'w-full border-collapse',
						weekdays: 'flex',
						weekday: 'w-9 text-[11px] font-medium text-muted-foreground',
						week: 'flex w-full',
						day: 'h-9 w-9 p-0 text-center text-sm',
						day_button: 'h-9 w-9 rounded-lg text-sm text-[#334155] transition-colors hover:bg-[#f1f5f9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd]',
						selected: '[&_button]:bg-[#102540] [&_button]:text-white [&_button]:hover:bg-[#102540]',
						today: '[&_button]:font-bold [&_button]:text-[#1d4ed8]',
						outside: '[&_button]:text-[#cbd5e1]',
						disabled: '[&_button]:cursor-not-allowed [&_button]:text-[#e2e8f0] [&_button]:hover:bg-transparent'
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}
