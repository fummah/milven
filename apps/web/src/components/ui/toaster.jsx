import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
	return (
		<SonnerToaster
			position="top-right"
			theme="light"
			richColors
			closeButton
			duration={4200}
			offset={18}
			gap={10}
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
		/>
	);
}
