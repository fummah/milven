import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Compact, accessible inline error for modal/drawer forms. It complements the
 * global toast/message notification so users can still see what went wrong after
 * a toast auto-dismisses, without closing the modal or losing their inputs.
 */
export function ModalInlineError({ message, children, className }) {
	const text = message ?? children;
	if (!text) return null;
	return (
		<div role="alert" aria-live="assertive" className={cn('milven-modal-inline-error', className)}>
			<AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
			<span>{text}</span>
		</div>
	);
}
