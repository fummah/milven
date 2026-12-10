import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
	return (
		<SonnerToaster
			position="top-right"
			richColors
			closeButton
			duration={4200}
			toastOptions={{
				classNames: {
					toast: 'milven-toast',
					title: 'milven-toast-title',
					description: 'milven-toast-description'
				}
			}}
		/>
	);
}
