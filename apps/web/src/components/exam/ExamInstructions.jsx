import React, { useState } from 'react';
import { Button, Checkbox } from 'antd';
import { motion } from 'framer-motion';
import {
	AlertTriangle,
	ArrowRight,
	BookOpen,
	Calculator,
	CheckCircle2,
	Clock3,
	FileText,
	Info,
	ListChecks,
	LockKeyhole,
	Play,
	Send,
	ShieldCheck
} from 'lucide-react';
import { EXAM_SECURITY_RULES } from '../../lib/examSecurity.js';
import { formatPoints } from '../../lib/points.js';
import { getMockSessionQuestionRange } from '../../lib/questionNumbering.js';
import {
	buildConfiguredSummary,
	buildSessionQuestionDistribution,
	buildSessionSummaries,
	formatLevelLabel,
	getExamConditionBullets,
	getGeneralFormatInfo
} from './examInstructions.js';
import './exam-instructions.css';

function statusClass(status = '') {
	return status.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function formatWeightRange(row) {
	const hasMin = row?.weightMin !== null && row?.weightMin !== undefined && row?.weightMin !== '' && Number.isFinite(Number(row.weightMin));
	const hasMax = row?.weightMax !== null && row?.weightMax !== undefined && row?.weightMax !== '' && Number.isFinite(Number(row.weightMax));
	if (!hasMin || !hasMax) return '?';
	return `${row.weightMin}%?${row.weightMax}%`;
}

function QuestionDistributionTable({ rows, countLabel, totalQuestions }) {
	return (
		<div className="exam-briefing-table-wrap">
			<table className="exam-briefing-table">
				<thead>
					<tr>
						<th>Volume</th>
						<th className="exam-briefing-table-weight">Weight</th>
						<th className="exam-briefing-table-estimate">{countLabel}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => (
						<tr key={`${row.volumeId ?? row.volumeName ?? 'volume'}-${index}`}>
							<td>{row.volumeName || 'Unknown Volume'}</td>
							<td className="exam-briefing-table-weight">{formatWeightRange(row)}</td>
							<td className="exam-briefing-table-estimate">
								<span className="exam-briefing-estimate-pill">{row.count}</span>
							</td>
						</tr>
					))}
					<tr className="exam-briefing-table-total">
						<td colSpan={2}>Total questions</td>
						<td className="exam-briefing-table-estimate">
							<span className="exam-briefing-estimate-pill exam-briefing-estimate-pill-total">{totalQuestions}</span>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	);
}

export function ExamInstructions({
	attempt,
	mock,
	level,
	currentSession = 1,
	courseName,
	breakdown = [],
	hierarchy = null,
	policy = null,
	fullscreenSupported = true,
	beginLoading = false,
	beginError = '',
	onBegin
}) {
	const [acknowledged, setAcknowledged] = useState(false);
	const securePolicy = policy || {
		secureExamMode: true,
		requireFullscreen: true,
		detectTabSwitch: true,
		detectFocusLoss: true,
		restrictCopy: true,
		restrictPaste: true,
		monitorSessionBreaks: true
	};
	const requireFullscreen = Boolean(securePolicy.requireFullscreen);
	const currentSessionNum = Number(currentSession) || 1;
	const sessions = buildSessionSummaries({ mock, level, currentSession: currentSessionNum, attempt });
	const hasSecondSession = sessions.length > 1;
	const breakMinutes = Number.isFinite(Number(mock?.breakMinutes)) ? Number(mock.breakMinutes) : 30;
	const examConditions = mock?.course?.examConditions || null;
	const generalFormat = getGeneralFormatInfo(level, { breakMinutes });
	const conditionBullets = getExamConditionBullets(examConditions, level, generalFormat);
	const formatBullets = examConditions
		? (generalFormat?.bullets || [])
		: [...(generalFormat?.requirements || []), ...(generalFormat?.bullets || [])];
	const configuredSummary = buildConfiguredSummary(sessions, level);
	const levelLabel = formatLevelLabel(level);
	const examTitle = mock?.title || courseName || 'Mock Examination';
	const sessionLabel = hasSecondSession ? `Session ${currentSessionNum} of 2` : 'Single session';
	const examinationType = mock?.isScheduled ? 'Milven Mock' : 'Mock Examination';

	const distribution = buildSessionQuestionDistribution({
		level,
		sessionNumber: currentSessionNum,
		answers: attempt?.answers || [],
		breakdown,
		hierarchy
	});

	const guidanceItems = [
		{
			icon: Clock3,
			title: 'Time management',
			text: 'Timer runs now; auto-submits at time-up.'
		},
		{
			icon: ListChecks,
			title: 'Navigation and saving',
			text: 'Pills and Previous/Next; answers auto-save.'
		},
		{
			icon: CheckCircle2,
			title: 'Answering questions',
			text: 'Choose an option or type your response.'
		},
		{
			icon: Calculator,
			title: 'Calculator usage',
			text: 'Open the built-in calculator from the header.'
		},
		{
			icon: Send,
			title: 'Submission instructions',
			text: 'Submit Exam; answers cannot be changed.'
		}
	];

	return (
		<div className="exam-workspace exam-briefing-page bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40">
			<div className="exam-briefing">
				<motion.div
					initial={{ opacity: 0, y: 4 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.2 }}
					className="exam-briefing-stack"
				>
					<header className="exam-briefing-header">
						<div className="exam-briefing-header-main">
							<div className="exam-briefing-header-icon" aria-hidden="true">
								<FileText size={20} strokeWidth={2} />
							</div>
							<div className="exam-briefing-heading">
								<span className="exam-briefing-eyebrow">Examination Briefing</span>
								<h1 className="exam-briefing-title">Exam Instructions</h1>
								<p className="exam-briefing-subtitle">
									<span className="exam-briefing-exam-title">{examTitle}</span>
									<span className="exam-briefing-separator">·</span>
									<span>{sessionLabel}</span>
								</p>
							</div>
						</div>
						<div className="exam-briefing-header-meta">
							<span className="exam-briefing-chip exam-briefing-chip-gold">{examinationType}</span>
							{levelLabel && <span className="exam-briefing-chip">{levelLabel}</span>}
						</div>
					</header>

					{(examConditions || generalFormat) && (
						<section className="exam-briefing-card" aria-labelledby="exam-conditions-heading">
							<div className="exam-briefing-card-head">
								<span className="exam-briefing-card-icon" aria-hidden="true">
									<BookOpen size={18} />
								</span>
								<h2 id="exam-conditions-heading">Examination Conditions &amp; Format</h2>
								{generalFormat && (
									<span className="exam-briefing-reference-note">General CFA format for reference</span>
								)}
							</div>
							<div className={`exam-briefing-info-grid ${examConditions && generalFormat ? '' : 'is-single'}`}>
								{examConditions && (
									<div className="exam-briefing-info-block">
										<h3>
											<Info size={15} aria-hidden="true" />
											Exam Conditions
										</h3>
										<ul className="exam-briefing-bullets">
											{conditionBullets.map((bullet, index) => (
												<li key={index}>{bullet}</li>
											))}
										</ul>
									</div>
								)}
								{generalFormat && (
									<div className="exam-briefing-info-block">
										<h3>
											<BookOpen size={15} aria-hidden="true" />
											{generalFormat.title}
										</h3>
										{generalFormat.stats?.length > 0 && (
											<dl className="exam-briefing-stats" aria-label="General CFA format key figures">
												{generalFormat.stats.map(stat => (
													<div key={stat.label} className="exam-briefing-stat">
														<dt>{stat.label}</dt>
														<dd>{stat.value}</dd>
													</div>
												))}
											</dl>
										)}
										{formatBullets.length > 0 && (
											<ul className="exam-briefing-bullets">
												{formatBullets.map((bullet, index) => (
													<li key={index}>{bullet}</li>
												))}
											</ul>
										)}
									</div>
								)}
							</div>
						</section>
					)}

					<section className="exam-briefing-card" aria-labelledby="exam-sessions-heading">
						<div className="exam-briefing-card-head exam-briefing-card-head-sessions">
							<span className="exam-briefing-card-icon" aria-hidden="true">
								<ListChecks size={18} />
							</span>
							<div className="exam-briefing-card-heading-copy">
								<h2 id="exam-sessions-heading">Your Configured Examination</h2>
								{configuredSummary && (
									<p className="exam-briefing-configured-summary">{configuredSummary}</p>
								)}
							</div>
							{hasSecondSession && breakMinutes > 0 && (
								<span className="exam-briefing-break-chip">
									<Clock3 size={14} aria-hidden="true" />
									Break: {breakMinutes} min
								</span>
							)}
						</div>

						<div className={`exam-session-grid ${sessions.length === 1 ? 'is-single' : ''}`}>
							{sessions.map(session => {
								const questionRange = getMockSessionQuestionRange(mock, session.number);
								return (
								<article
									key={session.number}
									className={`exam-session-panel ${session.isCurrent ? 'is-current' : ''}`}
									aria-current={session.isCurrent ? 'true' : undefined}
								>
									<div className="exam-session-panel-head">
										<div className="exam-session-title-wrap">
											<span className="exam-session-number">{session.number}</span>
											<h3>Session {session.number}</h3>
											{session.isCurrent && <span className="exam-session-current-badge">Current</span>}
										</div>
										<span className={`exam-session-status exam-session-status-${statusClass(session.status)}`}>
											{session.status}
										</span>
									</div>
									<dl className="exam-session-facts">
										<div>
											<dt>{session.countLabel}</dt>
											<dd>{session.count == null ? '—' : session.count}</dd>
										</div>
										<div>
											<dt>{session.pointsLabel}</dt>
											<dd>{session.pointsPerItem != null ? formatPoints(session.pointsPerItem) : '—'}</dd>
										</div>
										<div>
											<dt>Total available points</dt>
											<dd>{session.totalMarks != null ? session.totalMarks : '—'}</dd>
										</div>
										<div>
											<dt>Time allocation</dt>
											<dd>{session.minutes != null ? `${session.minutes} minutes` : '—'}</dd>
										</div>
										{questionRange && (
											<div>
												<dt>Question numbers</dt>
												<dd>{questionRange.label}</dd>
											</div>
										)}
									</dl>
								</article>
								);
							})}
						</div>

						{hasSecondSession && (
							<div className="exam-briefing-warning" role="note">
								<AlertTriangle size={16} aria-hidden="true" />
								<span>
									<strong>Session 2 break:</strong> Session 2 must be started within the {breakMinutes}-minute break. If the break timer expires, Session 2 is scored as 0% and the examination is completed.
								</span>
							</div>
						)}
					</section>

					<section className={`exam-briefing-card exam-briefing-support-card ${distribution.rows.length === 0 ? 'is-single' : ''}`}>
						<div className="exam-briefing-support-grid">
							<div className="exam-briefing-support-section" aria-labelledby="exam-guidance-heading">
								<div className="exam-briefing-card-head">
									<span className="exam-briefing-card-icon" aria-hidden="true">
										<BookOpen size={18} />
									</span>
									<h2 id="exam-guidance-heading">Examination Guidance</h2>
								</div>
								<div className="exam-guidance-grid">
									{guidanceItems.map(item => {
										const Icon = item.icon;
										return (
											<div key={item.title} className="exam-guidance-item">
												<span className="exam-guidance-item-icon" aria-hidden="true">
													<Icon size={15} />
												</span>
												<div>
													<h3>{item.title}</h3>
													<p>{item.text}</p>
												</div>
											</div>
										);
									})}
								</div>
							</div>

							{distribution.rows.length > 0 && (
								<div className="exam-briefing-support-section" aria-labelledby="exam-breakdown-heading">
									<div className="exam-briefing-card-head">
										<span className="exam-briefing-card-icon" aria-hidden="true">
											<ListChecks size={18} />
										</span>
										<h2 id="exam-breakdown-heading">Session {currentSessionNum} – Question Distribution by Volume</h2>
									</div>
									<QuestionDistributionTable
										rows={distribution.rows}
										countLabel={distribution.countLabel}
										totalQuestions={distribution.totalQuestions}
									/>
								</div>
							)}
						</div>
					</section>

					<section className="exam-briefing-card exam-briefing-security-card" aria-labelledby="exam-security-heading">
						<div className="exam-briefing-card-head">
							<span className="exam-briefing-card-icon" aria-hidden="true">
								<ShieldCheck size={18} />
							</span>
							<div className="exam-briefing-card-heading-copy">
								<h2 id="exam-security-heading">Secure Exam Mode &amp; Integrity Monitoring</h2>
								<p className="exam-briefing-configured-summary">
									Please read the examination rules and monitoring disclosure carefully before starting.
								</p>
							</div>
							<span className={`exam-briefing-break-chip exam-briefing-security-chip${requireFullscreen ? '' : ' is-soft'}`}>
								{requireFullscreen ? <LockKeyhole size={14} aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
								{requireFullscreen ? 'Full-screen required' : 'Secure monitoring enabled'}
							</span>
						</div>
						<div className="exam-briefing-security-grid">
							<div>
								<h3 className="exam-briefing-security-subtitle">Examination rules</h3>
								<ul className="exam-briefing-bullets">
									{EXAM_SECURITY_RULES.map((rule, index) => (
										<li key={index}>{rule}</li>
									))}
								</ul>
							</div>
							<div className="exam-briefing-security-disclosure">
								<h3 className="exam-briefing-security-subtitle">What is monitored and recorded</h3>
								<p>
									During an active secure examination the platform records the examination attempt ID, student ID, session,
									event type, event timestamp, time away from the examination, warning number, action taken and review status.
									Examples include tab visibility changes, window focus loss, full-screen exits, navigation or refresh attempts,
									duplicate examination tabs, restricted clipboard or print attempts, and connectivity interruptions.
								</p>
								<p>
									The platform does <strong>not</strong> collect the contents of other browser tabs, browsing history, webcam or
									microphone recordings, screen recordings or unrelated personal data. Browser-based monitoring is an integrity aid
									and cannot guarantee that cheating is completely prevented.
								</p>
								<p className="exam-briefing-security-support">
									For technical support or accessibility arrangements, contact examination support before starting. Do not attempt
									to bypass browser or operating-system security controls.
								</p>
							</div>
						</div>
						{requireFullscreen && !fullscreenSupported && (
							<div className="exam-briefing-warning" role="alert">
								<AlertTriangle size={16} aria-hidden="true" />
								<span>
									Full-screen mode is not available in this browser. The examination will continue in restricted secure mode and a
									technical interruption will be recorded for administrator review.
								</span>
							</div>
						)}
						{beginError && (
							<div className="exam-briefing-warning exam-briefing-security-error" role="alert">
								<AlertTriangle size={16} aria-hidden="true" />
								<span>{beginError}</span>
							</div>
						)}
						<div className="exam-briefing-security-ack">
							<Checkbox
								checked={acknowledged}
								onChange={event => setAcknowledged(event.target.checked)}
							>
								<span>
									I have read and understood the examination rules, accepted the integrity monitoring described above, and agree
									to begin this secure examination.
								</span>
							</Checkbox>
						</div>
					</section>

					<footer className="exam-briefing-footer">
						<div className="exam-briefing-footer-copy">
							<span className="exam-briefing-footer-icon" aria-hidden="true">
								<Clock3 size={16} />
							</span>
							<span>
								<strong>Timer is already running.</strong> Confirm the acknowledgement above, then click Begin Exam when you are ready to start answering.
							</span>
						</div>
						<Button
							type="primary"
							onClick={onBegin}
							disabled={!acknowledged}
							loading={beginLoading}
							className="exam-briefing-start-btn"
						>
							<Play size={15} fill="currentColor" aria-hidden="true" />
							<span>Begin Exam</span>
							<ArrowRight size={15} aria-hidden="true" />
						</Button>
					</footer>
				</motion.div>
			</div>
		</div>
	);
}
