import React, { useEffect, useRef, useState } from 'react';
import { Button, Modal, Tooltip, message } from 'antd';
import { FileText } from 'lucide-react';
import { api } from '../lib/api';
import { getExamPortalContainer } from '../lib/examPortal.js';
import {
	MILVEN_NOTES_UNAVAILABLE_MESSAGE,
	extractQuestionAcademicContext,
	resolveMilvenNotesForQuestion,
	resolveQuestionAcademicContext
} from '../lib/milvenNotes';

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

export function MilvenNotesButton({
	question,
	label = 'View Milven Notes',
	className,
	style,
	size,
	disabled = false
}) {
	const [resolving, setResolving] = useState(false);
	const [volumeName, setVolumeName] = useState(() => extractQuestionAcademicContext(question).volumeName || '');
	const [chooser, setChooser] = useState(null);
	const [error, setError] = useState('');
	const resolvingRef = useRef(false);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => { mountedRef.current = false; };
	}, []);

	useEffect(() => {
		let cancelled = false;
		const initial = extractQuestionAcademicContext(question);
		setVolumeName(initial.volumeName || '');
		if (initial.volumeName) return undefined;
		resolveQuestionAcademicContext(question, { apiClient: api })
			.then(context => {
				if (!cancelled && context.volumeName) setVolumeName(context.volumeName);
			})
			.catch(() => {});
		return () => { cancelled = true; };
	}, [question?.id, question?.courseId, question?.volumeId, question?.moduleId, question?.topicId]);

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
			const result = await resolveMilvenNotesForQuestion(question, { apiClient: api, from: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : undefined });
			if (result.status === 'no-academic-context') {
				closeTab(preopenedTab);
				if (mountedRef.current) setError('Could not identify the course and volume for this question.');
				return;
			}
			if (result.status === 'unavailable') {
				closeTab(preopenedTab);
				if (mountedRef.current) message.warning(MILVEN_NOTES_UNAVAILABLE_MESSAGE);
				return;
			}
			if (result.context.volumeName && mountedRef.current) {
				setVolumeName(result.context.volumeName);
			}
			if (result.status === 'choose') {
				closeTab(preopenedTab);
				if (mountedRef.current) setChooser({ context: result.context, documents: result.documents });
				return;
			}
			const opened = detachAndNavigate(preopenedTab, result.document.url);
			if (!opened && mountedRef.current) {
				setError('Milven Notes could not open in a new tab. Please allow pop-ups and try again.');
			}
		} catch (err) {
			closeTab(preopenedTab);
			if (mountedRef.current) {
				setError(err?.response?.data?.error || err?.message || 'Unable to load Milven Notes. Please try again.');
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
			setError('Milven Notes could not open in a new tab. Please allow pop-ups and try again.');
		}
	};

	const tooltipTitle = volumeName ? `Open Milven Notes for ${volumeName}` : 'Open Milven Notes';

	return (
		<>
			<Tooltip title={tooltipTitle}>
				<span style={{ display: 'inline-flex', maxWidth: '100%' }}>
					<Button
						type="default"
						size={size}
						icon={<FileText size={15} strokeWidth={2.1} aria-hidden="true" />}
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
				title="Select Milven Notes"
				footer={null}
				centered
				getContainer={getExamPortalContainer}
				onCancel={() => setChooser(null)}
			>
				<p style={{ margin: '0 0 12px', color: '#475569' }}>
					Multiple published Milven Notes documents are available for {chooser?.context?.volumeName || 'this volume'}.
				</p>
				<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
					{(chooser?.documents || []).map(option => (
						<Button
							key={option.book.id}
							type="default"
							block
							icon={<FileText size={15} strokeWidth={2.1} aria-hidden="true" />}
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
							<span style={{ fontWeight: 600 }}>{option.book.title}</span>
							{option.book.year ? <span style={{ marginLeft: 8, color: '#64748b' }}>({option.book.year})</span> : null}
						</Button>
					))}
				</div>
			</Modal>

			<Modal
				open={Boolean(error)}
				title="Unable to load Milven Notes"
				centered
				getContainer={getExamPortalContainer}
				onCancel={() => setError('')}
				footer={[
					<Button key="close" onClick={() => setError('')}>Close</Button>,
					<Button
						key="retry"
						type="primary"
						loading={resolving}
						onClick={() => {
							setError('');
							handleOpen();
						}}
					>
						Retry
					</Button>
				]}
			>
				<p style={{ margin: 0, color: '#b91c1c' }}>{error}</p>
			</Modal>
		</>
	);
}

export default MilvenNotesButton;
