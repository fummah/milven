import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';

NProgress.configure({ showSpinner: false, trickleSpeed: 120, minimum: 0.15, easing: 'ease', speed: 380 });

/**
 * Branded route progress. Only fires on pathname/search changes, so exam
 * answer selection and PDF/slide page navigation never trigger it.
 */
export default function NavProgress() {
	const location = useLocation();

	useEffect(() => {
		NProgress.start();
		const timer = window.setTimeout(() => NProgress.done(), 260);
		return () => {
			window.clearTimeout(timer);
			NProgress.done();
		};
	}, [location.pathname, location.search]);

	return null;
}
