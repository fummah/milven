import React from 'react';
import { Modal, Button } from 'antd';
import { AlertTriangle, Clock3, Maximize2, ShieldAlert, Flag, LockKeyhole } from 'lucide-react';
import {
	EXAM_SECURITY_RULES,
	INTEGRITY_ACTION_LABELS,
	INTEGRITY_CLASSIFICATION_LABELS
} from '../../lib/examSecurity.js';
import { getExamPortalContainer } from '../../lib/examPortal.js';

function formatDuration(seconds) {
	const value = Math.max(0, Math.round(Number(seconds) || 0));
	if (!value) return null;
	const mins = Math.floor(value / 60);
	const secs = value % 60;
	return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function ExamIntegrityWarningModal({
	warning,
	onReturn,
	returning = false,
	fullscreenError = '',
	emergencyExitLabel = 'Emergency exit'
}) {
	if (!warning) return null;
	const blocking = Boolean(warning.blocking || warning.eventType === 'DUPLICATE_ATTEMPT');
	const action = warning.actionTaken || 'WARNING_ONLY';
	const isFinal = action === 'FINAL_WARNING';
	const isFlag = action === 'FLAG_FOR_REVIEW';
	const isAuto = action === 'AUTO_SUBMIT';
	const isTerminated = action === 'TERMINATION';
	const away = formatDuration(warning.durationSec);
	const warningNumber = Number(warning.warningNumber) || 0;
	const maxWarnings = Number(warning.maxWarnings) || 3;
	const remaining = Number.isFinite(Number(warning.remainingWarnings)) ? Number(warning.remainingWarnings) : Math.max(0, maxWarnings - warningNumber);
	const buttonLabel = blocking
		? 'Retry Examination Access'
		: (isAuto || isTerminated ? 'View Examination Result' : 'Return to Examination');

	return (
		<Modal
			open={Boolean(warning)}
			footer={null}
			closable={false}
			maskClosable={false}
			keyboard={false}
			centered
			width={580}
			getContainer={getExamPortalContainer}
			rootClassName="exam-integrity-warning-modal"
			styles={{ body: { padding: 0 } }}
			aria-label="Examination integrity warning"
		>
			<div className={`exam-integrity-warning-shell${isAuto || isTerminated ? ' is-terminal-action' : ''}`}>
				<div className="exam-integrity-warning-hero">
					<span className="exam-integrity-warning-icon" aria-hidden="true">
						{blocking ? <LockKeyhole size={26} strokeWidth={1.9} /> : <ShieldAlert size={26} strokeWidth={1.9} />}
					</span>
					<div>
						<span className="exam-integrity-warning-eyebrow">Secure Examination</span>
						<h2>Examination Integrity Warning</h2>
						<p>
							{blocking
								? 'This examination is already active in another tab or window.'
								: 'An integrity event was detected during your examination.'}
						</p>
					</div>
				</div>

				<div className="exam-integrity-warning-body">
					<div className="exam-integrity-event-card">
						<div className="exam-integrity-event-head">
							<AlertTriangle size={17} aria-hidden="true" />
							<div>
								<span className="exam-integrity-event-label">Detected integrity event</span>
								<strong>{warning.label || warning.eventType}</strong>
							</div>
						</div>
						<dl className="exam-integrity-event-facts">
							<div>
								<dt>Classification</dt>
								<dd>{INTEGRITY_CLASSIFICATION_LABELS[warning.classification] || 'Integrity event'}</dd>
							</div>
							{warningNumber > 0 && (
								<div>
									<dt>Warnings</dt>
									<dd>{warningNumber} of {maxWarnings}</dd>
								</div>
							)}
							{warningNumber > 0 && (
								<div>
									<dt>Remaining permitted warnings</dt>
									<dd>{remaining}</dd>
								</div>
							)}
							{away && (
								<div>
									<dt>Time away</dt>
									<dd>{away}</dd>
								</div>
							)}
						</dl>
					</div>

					{warning.requiresFullscreen && !blocking && (
						<div className="exam-integrity-callout exam-integrity-callout--fullscreen">
							<Maximize2 size={16} aria-hidden="true" />
							<span>Full-screen mode is required. Select <strong>Return to Examination</strong> to restore full-screen mode and continue.</span>
						</div>
					)}

					{(isFinal || isFlag || isAuto || isTerminated) && (
						<div className={`exam-integrity-callout ${isAuto || isTerminated ? 'exam-integrity-callout--danger' : 'exam-integrity-callout--warning'}`}>
							<Flag size={16} aria-hidden="true" />
							<span>
								{isAuto && 'The configured violation limit has been reached. Your examination has been submitted automatically.'}
								{isTerminated && 'The configured violation limit has been reached. This examination has been terminated.'}
								{isFlag && 'This incident has been recorded and flagged for administrator review.'}
								{isFinal && 'This is a final warning. The next recorded violation may trigger further action under the configured policy.'}
							</span>
						</div>
					)}

					{fullscreenError && (
						<div className="exam-integrity-callout exam-integrity-callout--danger" role="alert">
							<AlertTriangle size={16} aria-hidden="true" />
							<span>{fullscreenError}</span>
						</div>
					)}

					<div className="exam-integrity-rules">
						<span className="exam-integrity-rules-title">Applicable examination rules</span>
						<ul>
							<li>Stay in full-screen mode. Do not switch tabs, open other applications or access study materials or other websites.</li>
							<li>The examination timer continues running while this warning is displayed and is not paused or extended.</li>
							<li>Copying, pasting external answers, printing and navigating away are restricted during the secure examination.</li>
							<li>{EXAM_SECURITY_RULES[4]}</li>
						</ul>
					</div>

					<div className="exam-integrity-timer-note">
						<Clock3 size={15} aria-hidden="true" />
						<span>The examination timer is still running.</span>
					</div>

					<Button
						type="primary"
						size="large"
						block
						loading={returning}
						onClick={onReturn}
						className="exam-integrity-return-btn"
					>
						{buttonLabel}
					</Button>
					<p className="exam-integrity-emergency-note">
						{emergencyExitLabel}: use the Emergency Exit control in the examination toolbar or press Esc to leave full-screen mode.
					</p>
					{ACTION_HINT[action] && <span className="sr-only">{ACTION_HINT[action]}</span>}
				</div>
			</div>
		</Modal>
	);
}

const ACTION_HINT = {
	WARNING_ONLY: INTEGRITY_ACTION_LABELS.WARNING_ONLY,
	FINAL_WARNING: INTEGRITY_ACTION_LABELS.FINAL_WARNING,
	FLAG_FOR_REVIEW: INTEGRITY_ACTION_LABELS.FLAG_FOR_REVIEW,
	AUTO_SUBMIT: INTEGRITY_ACTION_LABELS.AUTO_SUBMIT,
	TERMINATION: INTEGRITY_ACTION_LABELS.TERMINATION
};

export default ExamIntegrityWarningModal;
