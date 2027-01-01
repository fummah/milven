import React, { useEffect, useRef, useState } from 'react';
import { Button, Modal, Tooltip, message } from 'antd';
import { Presentation } from 'lucide-react';
import { api } from '../lib/api';
import { getExamPortalContainer } from '../lib/examPortal.js';
import {
	MILVEN_SLIDES_UNAVAILABLE_MESSAGE,
	resolveMilvenSlidesForQuestion
} from '../lib/milvenSlides.js';

const DEFAULT_BUTTON_STYLE = {
	background: '#f0f4f8',
	borderColor: '#cbd5e1',
	color: '#102540'
};

function closeTab(tab) {
	try {
		if (tab && !tab.closed) tab.close();
	} catch {}
}

function detachAndNavigate(tab, url) {
	if (tab && !tab.closed) {
		try { tab.opener = null; } catch {}
		try {
			tab.location.href = url;
			return true;
		} catch {}
	}
	try {
		const opened = window.open(url, '_blank');
		if (opened) {
			try { opened.opener = null; } catch {}
			return true;
		}
	} catch {}
	return false;
}

export function MilvenSlidesButton({
	question,
	label = 'View Slides',
	className,
	style,
	size,
	disabled = false
}) {
	const [resolving, setResolving] = useState(false);
	const [chooser, setChooser] = useState(null);
	const [error, setError] = useState('');
	const resolvingRef = useRef(false);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => { mountedRef.current = false; };
	}, []);

	const preopenTab = () => {
		try {
			const tab = window.open('', '_blank');
			if (tab) {
				try { tab.opener = null; } catch {}
			}
			return tab;
		} catch {
			return null;
		}
	};

	const handleOpen = async () => {
		if (resolvingRef.current || disabled) return;
		resolvingRef.current = true;
		setResolving(true);
		setError('');
		const preopenedTab = preopenTab();
		try {
			const result = await resolveMilvenSlidesForQuestion(question, {
				apiClient: api,
				from: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : undefined
			});
			if (result.status === 'no-academic-context') {
				closeTab(preopenedTab);
				if (mountedRef.current) setError('Could not identify the course, volume or topic for this question.');
				return;
			}
			if (result.status === 'unavailable') {
				closeTab(preopenedTab);
				if (mountedRef.current) message.warning(MILVEN_SLIDES_UNAVAILABLE_MESSAGE);
				return;
			}
			if (result.status === 'choose') {
				closeTab(preopenedTab);
				if (mountedRef.current) setChooser({ context: result.context, documents: result.documents });
				return;
			}
			const opened = detachAndNavigate(preopenedTab, result.document.url);
			if (!opened && mountedRef.current) {
				setError('Milven Slides could not open in a new tab. Please allow pop-ups and try again.');
			}
		} catch (err) {
			closeTab(preopenedTab);
			if (mountedRef.current) {
				setError(err?.response?.data?.error || err?.message || 'Unable to load Milven Slides. Please try again.');
			}
		} finally {
			resolvingRef.current = false;
			if (mountedRef.current) setResolving(false);
		}
	};

	const handleSelectDocument = option => {
		const opened = detachAndNavigate(null, option.url);
		setChooser(null);
		if (!opened) {
			setError('Milven Slides could not open in a new tab. Please allow pop-ups and try again.');
		}
	};

	return (
		<>
			<Tooltip title="Open the related Milven Slides presentation at the relevant slide">
				<span style={{ display: 'inline-flex', maxWidth: '100%' }}>
					<Button
						type="default"
						size={size}
						icon={<Presentation size={15} strokeWidth={2.1} aria-hidden="true" />}
						loading={resolving}
						disabled={disabled || resolving}
						onClick={handleOpen}
						className={className}
						style={style || DEFAULT_BUTTON_STYLE}
						aria-busy={resolving}
					>
						{label}
					</Button>
				</span>
			</Tooltip>

			<Modal
				open={Boolean(chooser)}
				title="Select Milven Slides"
				footer={null}
				centered
				getContainer={getExamPortalContainer}
				onCancel={() => setChooser(null)}
			>
				<p style={{ margin: '0 0 12px', color: '#475569' }}>
					Multiple published Milven Slides presentations match this question. Choose one to open at the related slide.
				</p>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
					{(chooser?.documents || []).map(option => (
						<Button
							key={`${option.presentationId}-${option.slideNumber}`}
							type="default"
							block
							icon={<Presentation size={15} strokeWidth={2.1} aria-hidden="true" />}
							onClick={() => handleSelectDocument(option)}
							style={{
								height: 'auto',
								padding: '10px 12px',
								textAlign: 'left',
								whiteSpace: 'normal',
								background: '#f0f4f8',
								borderColor: '#cbd5e1',
								color: '#102540'
							}}
						>
							<span style={{ display: 'block', fontWeight: 600 }}>{option.title || 'Presentation'}</span>
							<span style={{ display: 'block', marginTop: 2, color: '#64748b', fontSize: 12 }}>
								Slide {option.slideNumber}{option.slideCount ? ` of ${option.slideCount}` : ''}
								{option.reason ? ` · ${option.reason}` : ''}
							</span>
						</Button>
					))}
				</div>
			</Modal>

			<Modal
				open={Boolean(error)}
				title="Unable to load Milven Slides"
				centered
				getContainer={getExamPortalContainer}
				onCancel={() => setError('')}
				footer={[
					<Button key="close" onClick={() => setError('')}>Close</Button>
				]}
			>
				<p style={{ margin: 0, color: '#475569' }}>{error}</p>
			</Modal>
		</>
	);
}

export default MilvenSlidesButton;
