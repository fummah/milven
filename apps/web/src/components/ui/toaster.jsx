import { createPortal } from 'react-dom';
import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
	if (typeof document === 'undefined') return null;
	return createPortal(
		<SonnerToaster
			position="top-right"
			theme="light"
			richColors
			closeButton
			duration={4200}
			offset={18}
			gap={10}
			style={{ zIndex: 'var(--z-toast)' }}
			containerAriaLabel="Notifications"
			toastOptions={{
				classNames: {
					toast: 'milven-toast',
					title: 'milven-toast-title',
					description: 'milven-toast-description',
					actionButton: 'milven-toast-action',
					cancelButton: 'milven-toast-cancel',
					closeButton: 'milven-toast-close'
				}
			}}
		/>,
		document.body
	);
}
