import React, { useEffect, useState } from 'react';
import { Alert, Button, Modal, Tag, Typography, message } from 'antd';
import { ClockCircleOutlined, PlayCircleOutlined, StopOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { getExamPortalContainer } from '../../lib/examPortal.js';
import {
	formatRemainingTime,
	getMockStatusLabel,
	getResumePath
} from '../../lib/examLifecycle.js';

const { Text, Title } = Typography;

/**
 * Rich conflict dialog shown when a student tries to create/start an exam while
 * another examination (or scheduled break) is active. It displays the
 * authoritative status/countdown and offers Cancel/Resume when permitted.
 */
export default function ActiveExamConflictModal({
	open,
	conflict,
	onClose,
	onCancelled
}) {
	const navigate = useNavigate();
	const [remaining, setRemaining] = useState(conflict?.remainingSec ?? null);
	const [cancelling, setCancelling] = useState(false);

	useEffect(() => {
		if (!open || conflict?.remainingSec == null) {
			setRemaining(conflict?.remainingSec ?? null);
			return undefined;
		}
		const started = Date.now();
		const initial = Number(conflict.remainingSec) || 0;
		setRemaining(initial);
		const timer = setInterval(() => {
			const elapsed = Math.floor((Date.now() - started) / 1000);
			setRemaining(Math.max(0, initial - elapsed));
		}, 1000);
		return () => clearInterval(timer);
	}, [open, conflict]);

	if (!conflict) return null;

	const status = String(conflict.status || 'IN_PROGRESS').toUpperCase();
	const canCancel = conflict.canCancel !== false && Boolean(conflict.mockExamId);
	const canResume = conflict.canResume !== false;
	const statusLabel = conflict.statusLabel || getMockStatusLabel(status);

	const handleResume = () => {
		onClose?.();
		navigate(getResumePath(conflict));
	};

	const handleCancel = async () => {
		if (!conflict.mockExamId) return;
		setCancelling(true);
		try {
			await api.post(`/api/exams/mock/${conflict.mockExamId}/cancel`);
			message.success('Active mock examination cancelled. You can start another examination now.');
			onClose?.();
			onCancelled?.();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Failed to cancel the active examination');
		} finally {
			setCancelling(false);
		}
	};

	return (
		<Modal
			open={open}
			onCancel={onClose}
			footer={null}
			width={520}
			getContainer={getExamPortalContainer}
			title="Active Examination In Progress"
			destroyOnClose
		>
			<div className="space-y-4">
				<Alert
					type="warning"
					showIcon
					message={conflict.error || 'You already have an active examination.'}
					description={conflict.title ? `${conflict.title}${conflict.courseName ? ` · ${conflict.courseName}` : ''}` : undefined}
				/>
				<div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
					<div className="flex items-center justify-between gap-3">
						<Text type="secondary">Current status</Text>
						<Tag color="gold" style={{ marginRight: 0 }}>{statusLabel}</Tag>
					</div>
					<div className="mt-3 flex items-center justify-between gap-3">
						<Text type="secondary"><ClockCircleOutlined /> Remaining time</Text>
						<Title level={5} style={{ margin: 0, color: '#102540' }}>
							{remaining == null ? 'Until deadline' : formatRemainingTime(remaining)}
						</Title>
					</div>
					{conflict.type === 'break' && (
						<Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
							Session 2 becomes available when the scheduled break finishes.
						</Text>
					)}
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					<Button onClick={onClose}>Close</Button>
					{canCancel && (
						<Button
							danger
							icon={<StopOutlined />}
							loading={cancelling}
							onClick={handleCancel}
						>
							Cancel Exam
						</Button>
					)}
					{canResume && (
						<Button type="primary" icon={<PlayCircleOutlined />} onClick={handleResume}>
							Resume Exam
						</Button>
					)}
				</div>
			</div>
		</Modal>
	);
}
