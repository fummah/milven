import React from 'react';
import { Button } from 'antd';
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
	Play,
	Send
} from 'lucide-react';
import {
	buildConfiguredSummary,
	buildSessionSummaries,
	formatLevelLabel,
	getExamConditionBullets,
	getGeneralFormatInfo
} from './examInstructions.js';
import './exam-instructions.css';

function statusClass(status = '') {
	return status.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function EstimateTable({ rows, estimateLabel }) {
	return (
		<div className="exam-briefing-table-wrap">
			<table className="exam-briefing-table">
				<thead>
					<tr>
						<th>Volume</th>
						<th className="exam-briefing-table-weight">Weight</th>
						<th className="exam-briefing-table-estimate">{estimateLabel}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => (
						<tr key={`${row.volumeId ?? row.volumeName ?? 'volume'}-${row.session ?? 'all'}-${index}`}>
							<td>{row.volumeName || 'Unknown'}</td>
							<td className="exam-briefing-table-weight">{row.weightMin}%–{row.weightMax}%</td>
							<td className="exam-briefing-table-estimate">
								<span className="exam-briefing-estimate-pill">{row.estimatedQuestions}</span>
							</td>
						</tr>
					))}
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
	onBegin
}) {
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

	const session1Breakdown = breakdown.filter(row => row.session === 1);
	const session2Breakdown = breakdown.filter(row => row.session === 2);
	const splitSessionBreakdown = (level === 'LEVEL1' || level === 'LEVEL3') && session1Breakdown.length > 0 && session2Breakdown.length > 0;
	const breakdownRows = splitSessionBreakdown
		? (currentSessionNum === 2 ? session2Breakdown : session1Breakdown)
		: breakdown;
	const estimateLabel = level === 'LEVEL3' ? 'Est. Case Studies' : 'Est. Questions';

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
							{sessions.map(session => (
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
											<dd>{session.pointsPerItem != null ? `${session.pointsPerItem} points` : '—'}</dd>
										</div>
										<div>
											<dt>Total available marks</dt>
											<dd>{session.totalMarks != null ? session.totalMarks : '—'}</dd>
										</div>
										<div>
											<dt>Time allocation</dt>
											<dd>{session.minutes != null ? `${session.minutes} minutes` : '—'}</dd>
										</div>
									</dl>
								</article>
							))}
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

					<section className={`exam-briefing-card exam-briefing-support-card ${breakdownRows.length === 0 ? 'is-single' : ''}`}>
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

							{breakdownRows.length > 0 && (
								<div className="exam-briefing-support-section" aria-labelledby="exam-breakdown-heading">
									<div className="exam-briefing-card-head">
										<span className="exam-briefing-card-icon" aria-hidden="true">
											<ListChecks size={18} />
										</span>
										<h2 id="exam-breakdown-heading">Question Distribution by Volume</h2>
										{splitSessionBreakdown && (
											<span className="exam-briefing-session-tag">Session {currentSessionNum}</span>
										)}
									</div>
									<EstimateTable rows={breakdownRows} estimateLabel={estimateLabel} />
								</div>
							)}
						</div>
					</section>

					<footer className="exam-briefing-footer">
						<div className="exam-briefing-footer-copy">
							<span className="exam-briefing-footer-icon" aria-hidden="true">
								<Clock3 size={16} />
							</span>
							<span>
								<strong>Timer is already running.</strong> Click Begin Exam when you are ready to start answering.
							</span>
						</div>
						<Button type="primary" onClick={onBegin} className="exam-briefing-start-btn">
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
