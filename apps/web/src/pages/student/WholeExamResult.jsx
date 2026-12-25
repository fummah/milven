import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Card, Progress, Spin, Tag, Typography } from 'antd';
import {
	BookOutlined,
	ClockCircleOutlined,
	RobotOutlined,
	TrophyOutlined
} from '@ant-design/icons';
import { ArrowLeft, ArrowRight, ChartColumnIncreasing } from 'lucide-react';
import { api } from '../../lib/api';
import { isTerminalAttemptStatus as isTerminalExamAttemptStatus } from '../../lib/examLifecycle.js';
import { getMockSessionStartNumber, numberAnswers } from '../../lib/questionNumbering.js';
import {
	calculateMarksScorePercent,
	combineExamMetrics,
	combinePerformanceTrees,
	formatScoreValue,
	getSubmittedAttemptId,
	isSingleSessionMock,
	resolveMockExamScores,
	summarizeExamAnswers
} from '../../lib/mockExamResults';
import { ExamReviewList } from '../../components/exam/ExamReviewList.jsx';
import { PerformanceBreakdown } from '../../components/exam/PerformanceBreakdown.jsx';
import '../../components/exam/exam-spacing.css';
import './whole-exam-results.css';

function sessionScoreLabel(session, metrics, score) {
	if (session?.error) return 'Unavailable';
	if (!session?.attempt) {
		if (score != null && Number.isFinite(Number(score))) return `${formatScoreValue(score)}%`;
		return '—';
	}
	if (metrics?.hasPendingMarks) return 'Pending';
	const numeric = score != null ? Number(score) : Number(session.attempt.scorePercent);
	return Number.isFinite(numeric) ? `${formatScoreValue(numeric)}%` : 'Completed';
}

function scoreToneClass(score) {
	const numeric = Number(score);
	if (!Number.isFinite(numeric)) return '';
	if (numeric >= 70) return 'whole-exam-score--green';
	if (numeric >= 50) return 'whole-exam-score--amber';
	return 'whole-exam-score--red';
}

function hasPendingSelfMark(attempt) {
	return attempt?.markingPreference === 'SELF'
		&& (attempt.answers || []).some(answer =>
			!answer?.excludedFromMarking
			&& answer?.question?.type === 'CONSTRUCTED_RESPONSE'
			&& answer.marksAwarded == null
		);
}

function getSessionResultPath(entry) {
	const attempt = entry?.attempt;
	if (!attempt?.id) return null;
	return `/student/exams/result/${attempt.id}${hasPendingSelfMark(attempt) ? '?selfMark=1' : ''}`;
}

export function WholeExamResult() {
	const { mockExamId } = useParams();
	const navigate = useNavigate();
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);
	const [mock, setMock] = useState(null);
	const [sessions, setSessions] = useState({});
	const [aiHints, setAiHints] = useState({});
	const [hintsLoading, setHintsLoading] = useState(false);
	const [sessionFilter, setSessionFilter] = useState('all');

	useEffect(() => {
		let mounted = true;
		setLoading(true);
		setError(null);
		setMock(null);
		setSessions({});
		setAiHints({});
		setSessionFilter('all');

		(async () => {
			try {
				const { data } = await api.get(`/api/exams/mock/${mockExamId}`);
				const loadedMock = data?.mockExam;
				if (!loadedMock) throw new Error('Mock exam not found');
				if (!mounted) return;

				setMock(loadedMock);
				if (loadedMock.status !== 'COMPLETED') {
					setError({
						type: 'not-completed',
						message: 'Full Exam Results are available after the mock examination is completed.'
					});
					return;
				}
				if (isSingleSessionMock(loadedMock)) {
					setError({
						type: 'single-session',
						message: 'Full Exam Results are available for multi-session mock examinations.'
					});
					return;
				}

				const attemptIds = {
					1: getSubmittedAttemptId(loadedMock, 1),
					2: getSubmittedAttemptId(loadedMock, 2)
				};
				const loadedSessions = {};
				await Promise.all([1, 2].map(async session => {
					const attemptId = attemptIds[session];
					if (!attemptId) {
						loadedSessions[session] = { attemptId: null, attempt: null, analytics: [], error: null };
						return;
					}
					try {
						const [attemptRes, analyticsRes] = await Promise.all([
							api.get(`/api/exams/attempts/${attemptId}`),
							api.get(`/api/exams/attempts/${attemptId}/analytics`).catch(() => null)
						]);
						const attempt = attemptRes.data?.attempt;
						if (!attempt || (attempt.status !== 'SUBMITTED' && !isTerminalExamAttemptStatus(attempt.status))) {
							loadedSessions[session] = { attemptId, attempt: null, analytics: [], error: null };
							return;
						}
						loadedSessions[session] = {
							attemptId,
							attempt,
							analytics: Array.isArray(analyticsRes?.data?.tree) ? analyticsRes.data.tree : [],
							error: null
						};
					} catch (sessionError) {
						loadedSessions[session] = {
							attemptId,
							attempt: null,
							analytics: [],
							error: sessionError?.response?.data?.error || `Session ${session} result is unavailable.`
						};
					}
				}));

				if (!mounted) return;
				setSessions(loadedSessions);
			} catch (loadError) {
				if (!mounted) return;
				setError({
					type: loadError?.response?.status === 404 ? 'not-found' : 'error',
					message: loadError?.response?.data?.error || 'Could not load this examination result.'
				});
			} finally {
				if (mounted) setLoading(false);
			}
		})();

		return () => { mounted = false; };
	}, [mockExamId]);

	const session1 = sessions[1] || { attempt: null, analytics: [], error: null };
	const session2 = sessions[2] || { attempt: null, analytics: [], error: null };
	const session1Metrics = useMemo(() => summarizeExamAnswers(session1.attempt?.answers || []), [session1.attempt]);
	const session2Metrics = useMemo(() => summarizeExamAnswers(session2.attempt?.answers || []), [session2.attempt]);
	const combinedMetrics = useMemo(
		() => combineExamMetrics([session1.attempt, session2.attempt]),
		[session1.attempt, session2.attempt]
	);
	const combinedTree = useMemo(
		() => combinePerformanceTrees([session1.analytics || [], session2.analytics || []]),
		[session1.analytics, session2.analytics]
	);
	const combinedPending = session1Metrics.hasPendingMarks || session2Metrics.hasPendingMarks;
	const resolvedScores = useMemo(() => resolveMockExamScores(mock, {
		session1Score: session1.attempt?.scorePercent,
		session2Score: session2.attempt?.scorePercent
	}), [mock, session1.attempt, session2.attempt]);
	const session2QuestionStart = getMockSessionStartNumber(mock, 2);

	const listingPath = mock?.isScheduled ? '/student/milven-mocks' : '/student/mock-exams';

	const fetchAiHints = async () => {
		setHintsLoading(true);
		try {
			const sessionEntries = [session1, session2].filter(entry => entry?.attemptId && entry?.attempt);
			const responses = await Promise.allSettled(sessionEntries.map(entry =>
				api.post(`/api/exams/attempts/${entry.attemptId}/hints`)
			));
			const merged = {};
			let succeeded = 0;
			responses.forEach(response => {
				if (response.status !== 'fulfilled') return;
				succeeded += 1;
				(response.value?.data?.hints || []).forEach(hint => {
					merged[hint.answerId] = { hint: hint.hint, error: hint.error };
				});
			});
			if (succeeded === 0 && responses.length > 0) {
				console.warn('AI hints fetch failed for all sessions.');
			}
			setAiHints(merged);
		} finally {
			setHintsLoading(false);
		}
	};

	if (loading) {
		return (
			<div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-6">
				<Spin size="large" tip="Loading full exam results..." />
			</div>
		);
	}

	if (error || !mock) {
		const backTarget = mock?.isScheduled ? '/student/milven-mocks' : '/student/mock-exams';
		return (
			<div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-6">
				<Card className="shadow-lg rounded-2xl max-w-md">
					<Typography.Title level={4} className="!mb-2 !text-[#102540]">
						Full Exam Results unavailable
					</Typography.Title>
					<Typography.Text type="secondary" className="block">
						{error?.type === 'not-completed' || error?.type === 'single-session'
							? error.message
							: 'Could not load this examination result.'}
					</Typography.Text>
					<Button
						type="primary"
						className="mt-4 rounded-lg font-semibold"
						style={{ background: '#102540', borderColor: '#102540' }}
						onClick={() => navigate(backTarget)}
					>
						Back to Mock Exams
					</Button>
				</Card>
			</div>
		);
	}

	const examTitle = mock.title
		|| mock.course?.name
		|| session1.attempt?.courseName
		|| session2.attempt?.courseName
		|| 'Mock Examination';
	const overallScore = combinedPending
		? null
		: (resolvedScores.totalScore ?? (combinedMetrics.availableMarks > 0
			? calculateMarksScorePercent(combinedMetrics.earnedMarks, combinedMetrics.availableMarks)
			: null));
	const scoreKnown = overallScore != null && Number.isFinite(Number(overallScore));
	const clampedOverall = scoreKnown ? Math.max(0, Math.min(100, Number(overallScore))) : 0;
	const passed = scoreKnown && Number(overallScore) >= 70;
	const progressColor = passed ? '#34d399' : scoreKnown && Number(overallScore) >= 50 ? '#fbbf24' : '#f87171';
	const session2Missed = !session2.attempt && !session2.error && resolvedScores.session2Score === 0;
	const pendingSelfMarkAttempt = [session1, session2].find(entry => hasPendingSelfMark(entry?.attempt))?.attempt;
	const session1ResultPath = getSessionResultPath(session1);
	const session2ResultPath = getSessionResultPath(session2);
	const openSessionResult = (session, path) => {
		const entry = session === 1 ? session1 : session2;
		const attemptId = entry?.attempt?.id;
		if (!path || !attemptId) return;
		navigate(path, {
			state: {
				mockExamId: mock.id,
				mockSession: session,
				attemptId
			}
		});
	};
	const failedCount = [session1, session2].reduce((total, entry) => {
		const answers = entry?.attempt?.answers || [];
		return total + answers.filter(answer => {
			if (answer?.excludedFromMarking) return false;
			if (answer?.question?.type === 'CONSTRUCTED_RESPONSE') return answer.marksAwarded != null && answer.marksAwarded < (answer.question?.marks ?? 1);
			return answer.isCorrect !== true;
		}).length;
	}, 0);

	const metricItems = [
		{
			label: 'Session 1 Score',
			value: sessionScoreLabel(session1, session1Metrics, resolvedScores.session1Score),
			tone: sessionScoreLabel(session1, session1Metrics, resolvedScores.session1Score),
			action: session1ResultPath ? {
				label: 'View results',
				ariaLabel: 'View Session 1 results and question review',
				onClick: () => openSessionResult(1, session1ResultPath)
			} : null
		},
		{
			label: 'Session 2 Score',
			value: sessionScoreLabel(session2, session2Metrics, resolvedScores.session2Score),
			hint: session2Missed ? 'Not attempted · scored 0%' : '',
			action: session2ResultPath ? {
				label: 'View results',
				ariaLabel: 'View Session 2 results and question review',
				onClick: () => openSessionResult(2, session2ResultPath)
			} : null
		},
		{
			label: 'Total Questions',
			value: combinedMetrics.totalQuestions,
			hint: combinedMetrics.excludedQuestions > 0 ? `${combinedMetrics.scoredQuestions} scored` : ''
		},
		{
			label: 'Correct / Incorrect',
			value: `${combinedMetrics.objectiveCorrect} / ${combinedMetrics.objectiveIncorrect}`,
			hint: combinedMetrics.objectiveUnanswered > 0
				? `${combinedMetrics.objectiveUnanswered} unanswered objective`
				: 'Objective questions'
		},
		{
			label: 'Total Earned Points',
			value: combinedPending ? 'Pending' : combinedMetrics.earnedMarks,
			hint: combinedPending && combinedMetrics.pendingConstructed > 0
				? `${combinedMetrics.pendingConstructed} awaiting marking`
				: ''
		},
		{
			label: 'Total Available Points',
			value: combinedMetrics.availableMarks
		}
	];

	const backButton = (
		<Button
			type="default"
			size="small"
			icon={<ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />}
			onClick={() => navigate(listingPath)}
			className="exam-result-back-btn"
		>
			Back
		</Button>
	);

	const filterOptions = [
		{ key: 'all', label: 'All Questions', count: combinedMetrics.totalQuestions },
		{ key: 'session1', label: 'Session 1', count: session1Metrics.totalQuestions },
		{ key: 'session2', label: 'Session 2', count: session2Metrics.totalQuestions }
	];

	const sessionSections = [
		{
			session: 1,
			key: 'session1',
			title: 'Session 1 Question Review',
			data: session1,
			metrics: session1Metrics,
			score: resolvedScores.session1Score
		},
		{
			session: 2,
			key: 'session2',
			title: 'Session 2 Question Review',
			data: session2,
			metrics: session2Metrics,
			score: resolvedScores.session2Score
		}
	].filter(section => sessionFilter === 'all' || sessionFilter === section.key);

	return (
		<div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50">
			<div className="exam-result-page whole-exam-results-page pt-2 pb-4 sm:pt-2.5 sm:pb-5">
				<Card
					className="overflow-hidden border-0 shadow-xl rounded-2xl mb-5"
					styles={{ body: { padding: 0 } }}
				>
					{combinedPending ? (
						<div
							className="exam-result-summary flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-7"
							style={{ background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)' }}
						>
							<div className="exam-result-summary-main flex min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap">
								{backButton}
								<span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-white/15 text-white">
									<ClockCircleOutlined className="text-xl" />
								</span>
								<div className="min-w-0">
									<Typography.Title level={4} className="!mb-0 !text-white">
										Full Exam Results
									</Typography.Title>
									<Typography.Text className="text-white/80 text-sm block truncate">
										{examTitle}
									</Typography.Text>
									<Typography.Text className="text-white/80 text-sm block">
										Constructed responses are awaiting marking. The combined score is hidden until marking is complete.
									</Typography.Text>
								</div>
							</div>
							<Tag className="w-fit flex-none rounded-full border-0 bg-white/15 px-3 py-1 text-white">
								Marking pending
							</Tag>
						</div>
					) : (
						<div
							className="exam-result-summary flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-7"
							style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 55%, #2563eb 100%)' }}
						>
							<div className="exam-result-summary-main flex min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap">
								{backButton}
								<span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-white/15 text-[#f2d27a]">
									<ChartColumnIncreasing size={20} strokeWidth={2.2} aria-hidden="true" />
								</span>
								<div className="min-w-0">
									<Typography.Title level={4} className="!mb-0 !text-white">
										Full Exam Results
									</Typography.Title>
									<Typography.Text className="text-white/80 text-sm block truncate">
										{examTitle}
									</Typography.Text>
									<Typography.Text className="text-white/75 text-xs block">
										Session 1 + Session 2 · {combinedMetrics.totalQuestions} question{combinedMetrics.totalQuestions === 1 ? '' : 's'} available for review
									</Typography.Text>
								</div>
							</div>
							<div className="exam-result-summary-score flex flex-none items-center gap-3 sm:gap-3.5">
								<Progress
									type="circle"
									percent={clampedOverall}
									size={74}
									strokeColor={progressColor}
									trailColor="rgba(255,255,255,0.22)"
									format={() => (
										<span className="text-lg font-bold text-white">
											{scoreKnown ? `${formatScoreValue(overallScore)}%` : '—'}
										</span>
									)}
								/>
								<div className="hidden sm:block">
									<Tag className={`rounded-full border-0 px-3 py-1 text-xs font-semibold ${passed ? 'bg-emerald-400/20 text-emerald-100' : 'bg-amber-400/20 text-amber-100'}`}>
										{passed ? 'Strong result' : 'Keep practising'}
									</Tag>
									<p className="mt-1 text-[11px] text-white/60">Combined mock examination score</p>
								</div>
							</div>
						</div>
					)}

					<div className="whole-exam-overview">
						<div className="whole-exam-metrics">
							{metricItems.map(item => {
								const content = (
									<>
										<span className="whole-exam-metric-label">{item.label}</span>
										<strong className={`whole-exam-metric-value ${scoreToneClass(item.tone)}`}>{item.value}</strong>
										{item.hint ? <span className="whole-exam-metric-hint">{item.hint}</span> : null}
										{item.action ? (
											<span className="whole-exam-metric-action">
												{item.action.label}
												<ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
											</span>
										) : null}
									</>
								);
								return item.action ? (
									<button
										key={item.label}
										type="button"
										className="whole-exam-metric whole-exam-metric--link"
										onClick={item.action.onClick}
										aria-label={item.action.ariaLabel}
									>
										{content}
									</button>
								) : (
									<div key={item.label} className="whole-exam-metric">
										{content}
									</div>
								);
							})}
						</div>
						{session2Missed && (
							<div className="whole-exam-note whole-exam-note--missed">
								Session 2 was not attempted and is scored 0% under the existing missed-session rule.
							</div>
						)}
						{combinedPending && (
							<div className="whole-exam-note whole-exam-note--pending">
								<span>
									Some constructed responses are still awaiting marking. Pending points are not shown as zero.
								</span>
								{pendingSelfMarkAttempt && (
									<Button
										type="primary"
										size="small"
										className="rounded-lg font-semibold"
										style={{ background: '#102540', borderColor: '#102540' }}
										onClick={() => navigate(`/student/exams/result/${pendingSelfMarkAttempt.id}?selfMark=1`)}
									>
										Continue Self-Marking
									</Button>
								)}
							</div>
						)}
					</div>

					{!combinedPending && combinedTree.length > 0 && (
						<PerformanceBreakdown tree={combinedTree} />
					)}
				</Card>

				<div className="whole-exam-review-header">
					<div className="flex items-center gap-2">
						<BookOutlined className="text-slate-500 text-lg" />
						<Typography.Title level={4} className="!mb-0 !text-slate-800">
							Question review
						</Typography.Title>
					</div>
					{!combinedPending && failedCount > 0 && (
						<Button
							type="default"
							size="small"
							icon={<RobotOutlined />}
							onClick={fetchAiHints}
							loading={hintsLoading}
							className="rounded-lg"
						>
							{Object.keys(aiHints).length > 0 ? 'Refresh AI hints' : 'Get AI hints for wrong answers'}
						</Button>
					)}
				</div>

				<div className="whole-exam-review-controls">
					<div className="whole-exam-filter-tabs" role="tablist" aria-label="Question review session filter">
						{filterOptions.map(option => {
							const active = sessionFilter === option.key;
							return (
								<button
									key={option.key}
									type="button"
									role="tab"
									aria-selected={active}
									aria-label={option.label}
									onClick={() => setSessionFilter(option.key)}
									className={`whole-exam-filter-tab${active ? ' is-active' : ''}`}
								>
									<span>{option.label}</span>
									<span className="whole-exam-filter-count">{option.count}</span>
								</button>
							);
						})}
					</div>
				</div>

				<div className="whole-exam-review-sections">
					{sessionSections.map(section => {
						const answers = numberAnswers(
							section.data?.attempt?.answers || [],
							section.session === 2 ? session2QuestionStart : 1
						);
						const scoreValue = sessionScoreLabel(section.data, section.metrics, section.score);
						const numericScore = Number(section.score);
						return (
							<section key={section.key} className="whole-exam-review-section">
								<div className="whole-exam-section-heading">
									<Typography.Title level={5} className="!mb-0 !text-[#102540]">
										{section.title}
									</Typography.Title>
									<Tag
										className="!m-0 rounded-full border-0 px-2.5 py-0.5 text-xs font-semibold"
										color={section.metrics.hasPendingMarks
											? 'gold'
											: !section.data?.attempt
												? 'default'
												: numericScore >= 70
													? 'green'
													: numericScore >= 50
														? 'gold'
														: 'red'}
									>
										{scoreValue}
									</Tag>
								</div>
								{section.data?.error ? (
									<Alert
										type="warning"
										showIcon
										message={`Session ${section.session} result could not be loaded.`}
										description={section.data.error}
										className="rounded-xl"
									/>
								) : !section.data?.attempt ? (
									<Card className="rounded-xl border-slate-200 shadow-sm" styles={{ body: { padding: '14px 16px' } }}>
										<Typography.Text type="secondary">
											{section.session === 2
												? 'Session 2 was not attempted. It is scored as 0% under the existing missed-session rule.'
												: 'Session 1 result is not available for review.'}
										</Typography.Text>
									</Card>
								) : answers.length === 0 ? (
									<Card className="rounded-xl border-slate-200 shadow-sm" styles={{ body: { padding: '14px 16px' } }}>
										<Typography.Text type="secondary">No answers to review for Session {section.session}.</Typography.Text>
									</Card>
								) : (
									<ExamReviewList answers={answers} aiHints={aiHints} />
								)}
							</section>
						);
					})}
				</div>

				<div className="mt-5 flex justify-center">
					<Button
						type="primary"
						size="large"
						onClick={() => navigate(listingPath)}
						className="rounded-xl px-8 font-semibold"
						style={{ background: '#102540', borderColor: '#102540' }}
					>
						Back to Mock Exams
					</Button>
				</div>
			</div>
		</div>
	);
}

export default WholeExamResult;
