import React, { useEffect, useMemo, useState } from 'react';
import { Button } from 'antd';
import { CalendarClock, CheckCircle2, Clock3, LockKeyhole, Maximize2, Play, ShieldCheck, Timer } from 'lucide-react';
import { buildSessionQuestionDistribution, formatLevelLabel } from './examInstructions.js';
import './exam-security.css';

function formatCountdown(totalSeconds) {
	const safe = Math.max(0, Math.floor(totalSeconds));
	const mins = Math.floor(safe / 60);
	const secs = safe % 60;
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatWeightRange(row) {
	const hasMin = row?.weightMin !== null && row?.weightMin !== undefined && row?.weightMin !== '' && Number.isFinite(Number(row.weightMin));
	const hasMax = row?.weightMax !== null && row?.weightMax !== undefined && row?.weightMax !== '' && Number.isFinite(Number(row.weightMax));
	if (!hasMin || !hasMax) return '—';
	return `${row.weightMin}%–${row.weightMax}%`;
}

export function ExamBreakScreen({
	mock,
	level,
	courseName,
	breakEndsAt,
	serverOffsetMs = 0,
	allowEarlySession2 = true,
	monitoring = true,
	isFullscreen = false,
	requireFullscreen = false,
	onRestoreFullscreen,
	onProceed,
	proceeding = false,
	onExpired
}) {
	const deadlineMs = breakEndsAt ? new Date(breakEndsAt).getTime() : 0;
	const [now, setNow] = useState(() => Date.now());
	const expiredNotifiedRef = React.useRef(false);

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);

	const remainingSec = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - (now + serverOffsetMs)) / 1000)) : 0;
	const expired = Boolean(deadlineMs) && remainingSec <= 0;

	useEffect(() => {
		if (!expired || expiredNotifiedRef.current) return;
		expiredNotifiedRef.current = true;
		onExpired?.();
	}, [expired, onExpired]);

	const breakdown = mock?.breakdown || [];
	const hierarchy = mock?.hierarchy || null;
	const distribution = useMemo(() => buildSessionQuestionDistribution({
		level,
		sessionNumber: 2,
		answers: [],
		breakdown,
		hierarchy
	}), [level, breakdown, hierarchy]);

	const examTitle = mock?.title || courseName || 'Mock Examination';
	const levelLabel = formatLevelLabel(level);
	const session2Minutes = Number(mock?.session2Minutes) || 135;
	const proceedDisabled = proceeding || (!allowEarlySession2 ? remainingSec > 0 : expired);

	return (
		<div className="exam-break-screen">
			<div className="exam-break-shell">
				<header className="exam-break-hero">
					<div className="exam-break-hero-copy">
						<span className="exam-break-eyebrow">
							<ShieldCheck size={15} aria-hidden="true" />
							Secure Examination · Scheduled Break
						</span>
						<h1>Session 1 Completed</h1>
						<p>Your answers have been saved successfully.</p>
						<div className="exam-break-hero-meta">
							<span>{examTitle}</span>
							{levelLabel && <span>{levelLabel}</span>}
							<span>Session 2 of 2</span>
						</div>
					</div>
					<div className="exam-break-timer" aria-live="polite">
						<span className="exam-break-timer-label">Scheduled break</span>
						<strong className="exam-break-timer-value">{formatCountdown(remainingSec)}</strong>
						<span className="exam-break-timer-caption">
							{expired ? 'Break time expired' : 'Break time remaining'}
						</span>
					</div>
				</header>

				<div className="exam-break-grid">
					<section className="exam-break-card" aria-labelledby="exam-break-instructions-heading">
						<div className="exam-break-card-head">
							<span className="exam-break-card-icon" aria-hidden="true"><Clock3 size={18} /></span>
							<h2 id="exam-break-instructions-heading">Break instructions</h2>
						</div>
						<ul className="exam-break-instructions">
							<li><CheckCircle2 size={15} aria-hidden="true" /><span>You may leave your desk and rest.</span></li>
							<li><CheckCircle2 size={15} aria-hidden="true" /><span>You may return before the break ends.</span></li>
							<li><LockKeyhole size={15} aria-hidden="true" /><span>Do not access study materials or other websites.</span></li>
							<li><LockKeyhole size={15} aria-hidden="true" /><span>Session 1 answers are locked.</span></li>
						</ul>
						<div className="exam-break-secure-note">
							<ShieldCheck size={15} aria-hidden="true" />
							{monitoring ? (
								<span>Integrity monitoring remains active during the break. Browser tab switching, unauthorised navigation and full-screen exit are still recorded.</span>
							) : (
								<span>Integrity monitoring is paused during this scheduled break. It resumes automatically when Session 2 starts.</span>
							)}
						</div>
					</section>

					<section className="exam-break-card" aria-labelledby="exam-session2-instructions-heading">
						<div className="exam-break-card-head">
							<span className="exam-break-card-icon" aria-hidden="true"><CalendarClock size={18} /></span>
							<h2 id="exam-session2-instructions-heading">Session 2 instructions</h2>
						</div>
						<div className="exam-break-session-meta">
							<div>
								<span>Time allocation</span>
								<strong><Timer size={15} aria-hidden="true" /> {session2Minutes} minutes</strong>
							</div>
							<div>
								<span>Format</span>
								<strong>CFA-style examination</strong>
							</div>
						</div>
						{distribution.rows.length > 0 ? (
							<div className="exam-break-distribution">
								<span className="exam-break-distribution-title">Session 2 volume distribution</span>
								<table className="exam-briefing-table">
									<thead>
										<tr>
											<th>Volume</th>
											<th className="exam-briefing-table-weight">Weight</th>
											<th className="exam-briefing-table-estimate">{distribution.countLabel}</th>
										</tr>
									</thead>
									<tbody>
										{distribution.rows.map((row, index) => (
											<tr key={`${row.volumeId || row.volumeName || 'volume'}-${index}`}>
												<td>{row.volumeName || 'Unknown Volume'}</td>
												<td className="exam-briefing-table-weight">{formatWeightRange(row)}</td>
												<td className="exam-briefing-table-estimate"><span className="exam-briefing-estimate-pill">{row.count}</span></td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="exam-break-empty-distribution">
								Session 2 questions cannot be previewed before the session starts. The configured volume weighting applies when you proceed.
							</p>
						)}
						<ul className="exam-break-session-rules">
							<li>Session 2 questions remain locked until you select <strong>Proceed to Session 2</strong>.</li>
							<li>If the break expires before Session 2 starts, Session 2 is scored as 0% and the examination is completed, in line with the existing examination policy.</li>
							{!allowEarlySession2 && <li>Early continuation is not permitted for this examination. Wait until the countdown reaches 00:00.</li>}
						</ul>
					</section>
				</div>

				<footer className="exam-break-footer">
					<div className="exam-break-footer-note">
						<LockKeyhole size={15} aria-hidden="true" />
						<span>
							{expired
								? (allowEarlySession2
									? 'The scheduled break has ended. Session 2 cannot be started and will be scored as 0%.'
									: 'The scheduled break has ended. You can now proceed to Session 2.')
								: allowEarlySession2
									? 'You can proceed to Session 2 early once you are ready and seated at your examination device.'
									: 'Please wait for the scheduled break to finish before proceeding to Session 2.'}
						</span>
					</div>
					<div className="exam-break-footer-actions">
						{requireFullscreen && !isFullscreen && onRestoreFullscreen && (
							<Button size="large" onClick={onRestoreFullscreen} className="exam-break-fullscreen-btn">
								<Maximize2 size={15} aria-hidden="true" />
								Restore full-screen
							</Button>
						)}
						<Button
							type="primary"
							size="large"
							onClick={onProceed}
							loading={proceeding}
							disabled={proceedDisabled}
							className="exam-break-proceed-btn"
						>
							<Play size={16} fill="currentColor" aria-hidden="true" />
							Proceed to Session 2
						</Button>
					</div>
				</footer>
			</div>
		</div>
	);
}

export default ExamBreakScreen;
