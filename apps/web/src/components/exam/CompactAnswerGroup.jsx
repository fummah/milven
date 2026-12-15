import { useId } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import './exam-spacing.css';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function OptionText({ option, renderOption }) {
	if (renderOption) return renderOption(option);
	return <span>{option.text}</span>;
}

/**
 * Compact, accessible single-select answer group.
 * Keeps the full row clickable and lets long text / KaTeX expand naturally.
 */
export function CompactAnswerGroup({
	options = [],
	value,
	onChange,
	name,
	disabled = false,
	ariaLabel = 'Answer options',
	className,
	renderOption
}) {
	const generatedName = useId();
	const groupName = name || generatedName;

	return (
		<fieldset
			className={cn('overflow-hidden rounded-lg border border-slate-200 bg-white', className)}
			aria-label={ariaLabel}
			disabled={disabled}
		>
			<legend className="sr-only">{ariaLabel}</legend>
			{options.map((option, index) => {
				const selected = String(option.id) === String(value);
				return (
					<label
						key={option.id}
						className={cn(
							'flex min-h-[44px] cursor-pointer items-start gap-2 border-b border-slate-200/80 px-3 py-1.5 transition-colors last:border-b-0 sm:min-h-[38px] sm:py-1.5',
							'focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#93c5fd]',
							selected ? 'bg-[#eff6ff]' : 'hover:bg-slate-50',
							disabled && 'cursor-default'
						)}
					>
						<input
							type="radio"
							name={groupName}
							value={option.id}
							checked={selected}
							onChange={() => onChange?.(option.id)}
							disabled={disabled}
							className="sr-only"
						/>
						<span
							className={cn(
								'mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border-2 transition-colors',
								selected ? 'border-[#1d4ed8]' : 'border-slate-300'
							)}
							aria-hidden="true"
						>
							{selected && <span className="h-1.5 w-1.5 rounded-full bg-[#1d4ed8]" />}
						</span>
						<span
							className={cn(
								'w-4 flex-none text-[14px] font-semibold leading-[1.5]',
								selected ? 'text-[#1d4ed8]' : 'text-[#102540]'
							)}
						>
							{LETTERS[index] || index + 1}.
						</span>
						<span className="exam-option-text min-w-0 flex-1 text-[14px] leading-[1.5] text-slate-700">
							<OptionText option={option} renderOption={renderOption} />
						</span>
					</label>
				);
			})}
		</fieldset>
	);
}

/**
 * Compact static answer list for review/result contexts.
 */
export function CompactAnswerReview({
	options = [],
	selectedId,
	correctId,
	showCorrect = true,
	className,
	ariaLabel = 'Answer options',
	renderOption
}) {
	return (
		<fieldset className={cn('overflow-hidden rounded-lg border border-slate-200 bg-white', className)} aria-label={ariaLabel}>
			<legend className="sr-only">{ariaLabel}</legend>
			{options.map((option, index) => {
				const selected = selectedId != null && String(option.id) === String(selectedId);
				const correct = showCorrect && correctId != null && String(option.id) === String(correctId);
				const wrongSelected = selected && !correct;
				return (
					<div
						key={option.id}
						className={cn(
							'flex min-h-[44px] items-start gap-2 border-b border-slate-200/80 px-3 py-1.5 last:border-b-0 sm:min-h-[38px] sm:py-1.5',
							correct ? 'bg-emerald-50/80' : wrongSelected ? 'bg-rose-50/80' : 'bg-white'
						)}
					>
						<span
							className={cn(
								'mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border-2',
								correct ? 'border-emerald-500 text-emerald-600' : wrongSelected ? 'border-rose-500 text-rose-600' : 'border-slate-300 text-slate-400'
							)}
							aria-hidden="true"
						>
							{correct ? <Check className="h-3 w-3" strokeWidth={3} /> : wrongSelected ? <X className="h-3 w-3" strokeWidth={3} /> : null}
						</span>
						<span className="w-4 flex-none text-[14px] font-semibold leading-[1.5] text-[#102540]">
							{LETTERS[index] || index + 1}.
						</span>
						<span
							className={cn(
								'exam-option-text min-w-0 flex-1 text-[14px] leading-[1.5]',
								correct ? 'text-emerald-900' : wrongSelected ? 'text-rose-900' : 'text-slate-700'
							)}
						>
							<OptionText option={option} renderOption={renderOption} />
							{correct && <span className="ml-2 text-xs font-semibold text-emerald-700">Correct</span>}
							{wrongSelected && <span className="ml-2 text-xs font-semibold text-rose-700">Your answer</span>}
						</span>
					</div>
				);
			})}
		</fieldset>
	);
}
