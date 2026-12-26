import React, { useEffect } from 'react';
import { ConfigProvider } from 'antd';
import { cn } from '@/lib/utils';
import { useExamSecurity } from '@/contexts/ExamSecurityContext.jsx';
import { getExamPortalContainer } from '../../lib/examPortal.js';
import './exam-security.css';

/**
 * Dedicated secure examination shell. Removes the normal Milven website chrome
 * (header, sidebar, account navigation and external links) through both context
 * state and body-level CSS so every Exam Mode screen shares one secure layout.
 */
export function SecureExamLayout({ active = true, className, children }) {
	const { setSecureExamActive } = useExamSecurity();

	useEffect(() => {
		if (!active) return undefined;
		const previousHeaderHeight = document.documentElement.style.getPropertyValue('--milven-global-header-height');
		setSecureExamActive(true);
		document.body.classList.add('secure-exam-active');
		document.documentElement.style.setProperty('--milven-global-header-height', '0px');
		return () => {
			setSecureExamActive(false);
			document.body.classList.remove('secure-exam-active');
			if (previousHeaderHeight) {
				document.documentElement.style.setProperty('--milven-global-header-height', previousHeaderHeight);
			} else {
				document.documentElement.style.removeProperty('--milven-global-header-height');
			}
		};
	}, [active, setSecureExamActive]);

	return (
		<ConfigProvider getPopupContainer={() => getExamPortalContainer()}>
			<div
				className={cn('secure-exam-layout', active && 'is-active', className)}
				data-secure-exam={active ? 'true' : undefined}
				data-exam-portal-root="true"
			>
				{children}
			</div>
		</ConfigProvider>
	);
}

export default SecureExamLayout;
