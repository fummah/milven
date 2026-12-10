import * as React from 'react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from 'cmdk';
import { Check, ChevronDown, Loader2, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

/**
 * Accessible, searchable single/multi select built on cmdk + Radix Popover.
 * Keeps existing academic option values intact; only the presentation changes.
 */
export function SearchableSelect({
	options = [],
	value,
	onValueChange,
	multiple = false,
	placeholder = 'Select…',
	searchPlaceholder = 'Search…',
	emptyText = 'No results found',
	loading = false,
	disabled = false,
	clearable = true,
	className,
	triggerClassName,
	id,
	'aria-label': ariaLabel,
	renderOption
}) {
	const [open, setOpen] = React.useState(false);
	const selectedValues = multiple ? (Array.isArray(value) ? value : []) : (value === undefined || value === null || value === '' ? [] : [value]);
	const selectedSet = new Set(selectedValues.map(String));

	const toggle = (optionValue) => {
		const normalized = String(optionValue);
		if (multiple) {
			const next = selectedSet.has(normalized)
				? selectedValues.filter((item) => String(item) !== normalized)
				: [...selectedValues, optionValue];
			onValueChange?.(next);
			return;
		}
		onValueChange?.(optionValue);
		setOpen(false);
	};

	const clear = (event) => {
		event?.stopPropagation();
		onValueChange?.(multiple ? [] : undefined);
	};

	const selectedLabels = options.filter((option) => selectedSet.has(String(option.value)));
	const triggerLabel = selectedLabels.length === 0
		? placeholder
		: selectedLabels.map((option) => option.label).join(', ');

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					id={id}
					role="combobox"
					aria-label={ariaLabel}
					aria-expanded={open}
					aria-haspopup="listbox"
					disabled={disabled}
					className={cn(
						'flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-white px-3 py-2 text-left text-sm shadow-sm transition-colors',
						'hover:border-[#cbd5e1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] focus-visible:ring-offset-1',
						disabled && 'cursor-not-allowed opacity-60',
						triggerClassName
					)}
				>
					<span className={cn('flex min-w-0 flex-1 flex-wrap items-center gap-1.5', selectedLabels.length === 0 && 'text-muted-foreground')}>
						{multiple && selectedLabels.length > 0 ? (
							<>
								{selectedLabels.slice(0, 2).map((option) => (
									<span key={String(option.value)} className="inline-flex max-w-[9rem] items-center gap-1 truncate rounded-md border border-[#dbeafe] bg-[#eff6ff] px-1.5 py-0.5 text-xs font-medium text-[#1d4ed8]">
										<span className="truncate">{option.label}</span>
										<span
											role="button"
											tabIndex={0}
											aria-label={`Remove ${option.label}`}
											className="rounded-sm hover:bg-[#dbeafe]"
											onClick={(event) => {
												event.preventDefault();
												event.stopPropagation();
												toggle(option.value);
											}}
											onKeyDown={(event) => {
												if (event.key === 'Enter' || event.key === ' ') {
													event.preventDefault();
													event.stopPropagation();
													toggle(option.value);
												}
											}}
										>
											<X className="h-3 w-3" />
										</span>
									</span>
								))}
								{selectedLabels.length > 2 && (
									<span className="rounded-md bg-[#f1f5f9] px-1.5 py-0.5 text-xs font-semibold text-[#475569]">+{selectedLabels.length - 2}</span>
								)}
							</>
						) : (
							<span className="truncate">{triggerLabel}</span>
						)}
					</span>
					<span className="flex flex-none items-center gap-1">
						{clearable && selectedLabels.length > 0 && !disabled ? (
							<span
								role="button"
								tabIndex={-1}
								aria-label="Clear selection"
								className="rounded-full p-0.5 text-muted-foreground hover:bg-[#f1f5f9] hover:text-foreground"
								onClick={clear}
							>
								<X className="h-3.5 w-3.5" />
							</span>
						) : null}
						<ChevronDown className={cn('h-4 w-4 text-[#94a3b8] transition-transform', open && 'rotate-180')} />
					</span>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={cn('w-[var(--radix-popover-trigger-width)] min-w-[16rem] p-0', className)}
				onOpenAutoFocus={(event) => event.preventDefault()}
			>
				<Command className="w-full [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground">
					<div className="flex items-center gap-2 border-b border-border px-3">
						<CommandInput
							placeholder={searchPlaceholder}
							className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
						/>
						{loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
					</div>
					<CommandList className="max-h-64 overflow-y-auto p-1.5">
						<CommandEmpty className="py-6 text-center text-sm text-muted-foreground">{loading ? 'Loading…' : emptyText}</CommandEmpty>
						<CommandGroup>
							{options.map((option) => {
								const checked = selectedSet.has(String(option.value));
								return (
									<CommandItem
										key={String(option.value)}
										value={`${option.label} ${option.description || ''} ${option.value}`}
										disabled={option.disabled}
										onSelect={() => toggle(option.value)}
										className={cn(
											'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm text-[#334155] aria-selected:bg-[#eff6ff] aria-selected:text-[#1d4ed8] data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50',
											checked && 'bg-[#f8fbff] font-medium text-[#1d4ed8]'
										)}
									>
										{multiple ? (
											<span className={cn('flex h-4 w-4 flex-none items-center justify-center rounded-[4px] border', checked ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white' : 'border-[#cbd5e1] bg-white')}>
												{checked ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
											</span>
										) : (
											<span className="flex h-4 w-4 flex-none items-center justify-center">
												{checked ? <Check className="h-4 w-4 text-[#1d4ed8]" /> : null}
											</span>
										)}
										<span className="min-w-0 flex-1">
											<span className="block truncate">{renderOption ? renderOption(option) : option.label}</span>
											{option.description ? <span className="block truncate text-[11px] font-normal text-muted-foreground">{option.description}</span> : null}
										</span>
									</CommandItem>
								);
							})}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
