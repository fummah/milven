import { useEffect, useState, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { Card, Typography, Button, Space, Collapse, Tag, Spin, Tree, Progress, InputNumber, Radio, message } from 'antd';
import { AIHelpPanel } from '../components/AIHelpPanel.jsx';
import { ArrowLeft } from 'lucide-react';
import {
	CheckCircleOutlined,
	CloseCircleOutlined,
	BulbOutlined,
	CalculatorOutlined,
	TrophyOutlined,
	BookOutlined,
	RocketOutlined,
	RobotOutlined,
	FileTextOutlined,
	EditOutlined,
	SendOutlined,
	LeftOutlined,
	RightOutlined
} from '@ant-design/icons';
import { MilvenNotesButton } from '../components/MilvenNotesButton.jsx';
import { MilvenSlidesButton } from '../components/MilvenSlidesButton.jsx';
import { ExamReviewList, ReviewDetails, fixNestedNumbering } from '../components/exam/ExamReviewList.jsx';
import { PerformanceBreakdown } from '../components/exam/PerformanceBreakdown.jsx';
import { hasMilvenNotesAcademicContext } from '../lib/milvenNotes';
import { isSingleSessionMock } from '../lib/mockExamResults';
import {
	formatQuestionNumber,
	formatQuestionRange,
	getMockSessionStartNumber,
	numberAnswers,
	numberReviewGroups,
	prepareQuestionStem
} from '../lib/questionNumbering.js';
import { safeHtml, formatFormulaHtml, formatProseWithMath } from '../lib/formatFormula';
import '../components/exam/exam-spacing.css';

export function ExamResult() {
	const { attemptId } = useParams();
	const navigate = useNavigate();
	const location = useLocation();
	const [attempt, setAttempt] = useState(null);
	const [topics, setTopics] = useState([]);
	const [analyticsTree, setAnalyticsTree] = useState([]);
	const [loading, setLoading] = useState(true);
	const [aiHints, setAiHints] = useState({});
	const [hintsLoading, setHintsLoading] = useState(false);
	const [searchParams] = useSearchParams();
	const isSelfMarkMode = searchParams.get('selfMark') === '1';
	const [selfGrades, setSelfGrades] = useState({}); // answerId -> { choice: 'Y'|'N'|'PARTIAL', marks: number }
	const [submittingGrades, setSubmittingGrades] = useState(false);
	const [selfMarkPage, setSelfMarkPage] = useState(0);
	const [siblingAttemptId, setSiblingAttemptId] = useState(null);
	const [mainAnswerIds, setMainAnswerIds] = useState(new Set());
	const [fullExamResultsPath, setFullExamResultsPath] = useState(null);
	const [questionNumberStart, setQuestionNumberStart] = useState(1);
	const topRef = useRef(null);

	const scrollToTop = () => {
		if (topRef.current) topRef.current.scrollIntoView({ behavior: 'smooth' });
		else window.scrollTo({ top: 0, behavior: 'smooth' });
	};
	useEffect(() => {
		let mounted = true;
		const stateMockExamId = location.state?.mockExamId;
		setFullExamResultsPath(stateMockExamId ? `/student/mock-exams/${stateMockExamId}/results` : null);
		(async () => {
			try {
				const [a, analytics] = await Promise.all([
					api.get(`/api/exams/attempts/${attemptId}`),
					api.get(`/api/exams/attempts/${attemptId}/analytics`).catch(() => ({ data: { byTopic: [] } }))
				]);
				if (mounted) {
					let mainAttempt = a.data.attempt;
					let mergedBothSessions = false;
					// Track which answer IDs belong to the main attempt
					const mainAIds = new Set((mainAttempt.answers || []).map(ans => ans.id));
					setMainAnswerIds(mainAIds);
					// For self-marking: if there's a sibling session, load and merge its answers
					if (isSelfMarkMode && mainAttempt.siblingAttempt?.id) {
						try {
							const sibRes = await api.get(`/api/exams/attempts/${mainAttempt.siblingAttempt.id}`);
							const sibAttempt = sibRes.data.attempt;
							if (sibAttempt?.answers?.length) {
								setSiblingAttemptId(mainAttempt.siblingAttempt.id);
								// Determine order: session 1 first, session 2 second
								const currentSession = mainAttempt.currentSession || 1;
								const s1Answers = currentSession === 1 ? mainAttempt.answers : sibAttempt.answers;
								const s2Answers = currentSession === 1 ? sibAttempt.answers : mainAttempt.answers;
								mainAttempt = { ...mainAttempt, answers: [...s1Answers, ...s2Answers] };
								mergedBothSessions = true;
							}
						} catch { /* sibling load failed, proceed with single session */ }
					}
					let numberingStart = 1;
					if (mainAttempt.mockExamId) {
						try {
							const mockRes = await api.get(`/api/exams/mock/${mainAttempt.mockExamId}`);
							if (!mounted) return;
							const parentMock = mockRes.data?.mockExam;
							if (parentMock && parentMock.status === 'COMPLETED' && !isSingleSessionMock(parentMock)) {
								setFullExamResultsPath(`/student/mock-exams/${mainAttempt.mockExamId}/results`);
							}
							const attemptSession = Number(mainAttempt.currentSession || location.state?.mockSession) || 1;
							if (attemptSession === 2 && !mergedBothSessions) {
								numberingStart = getMockSessionStartNumber(parentMock, 2);
							}
						} catch { /* keep single-session numbering if mock details are unavailable */ }
					}
					if (!mounted) return;
					setQuestionNumberStart(numberingStart);
					setAttempt(mainAttempt);
					setTopics(analytics?.data?.byTopic ?? []);
					setAnalyticsTree(analytics?.data?.tree ?? []);
				}
			} finally {
				if (mounted) setLoading(false);
			}
		})();
		return () => { mounted = false; };
	}, [attemptId, isSelfMarkMode]);

	const correctOption = (opts) => (opts || []).find((o) => o.isCorrect);
	const yourOptionText = (a) => {
		const opts = a?.question?.options || [];
		const selectedId = a?.selectedOptionId;
		const idx = opts.findIndex(o => o.id === selectedId);
		const text = a?.selectedOption?.text ?? '—';
		if (idx >= 0) return `${String.fromCharCode(65 + idx)}. ${text}`;
		return text;
	};
	const correctOptionText = (a) => {
		const opts = a?.question?.options || [];
		const idx = opts.findIndex(o => o.isCorrect);
		if (idx < 0) return '—';
		const letter = String.fromCharCode(65 + idx);
		return `${letter}. ${opts[idx].text}`;
	};
	const isConstructed = (a) => a?.question?.type === 'CONSTRUCTED_RESPONSE';

	const numberedAnswers = useMemo(
		() => numberAnswers(attempt?.answers || [], questionNumberStart),
		[attempt?.answers, questionNumberStart]
	);

	// Group answers by case study (parent question) for vignette display
	const answerGroups = useMemo(() => {
		if (!attempt?.answers) return [];
		const ans = numberedAnswers;
		const groups = [];
		let i = 0;
		let caseStudyNum = 0;
		while (i < ans.length) {
			const a = ans[i];
			const pid = a?.question?.parentId;
			if (pid && a?.question?.parent) {
				caseStudyNum++;
				const group = {
					type: 'vignette',
					parentId: pid,
					vignetteText: a.question.parent.vignetteText || '',
					parentType: a.question.parent.type,
					caseStudyNum,
					answers: []
				};
				while (i < ans.length && ans[i]?.question?.parentId === pid) {
					group.answers.push(ans[i]);
					i++;
				}
				groups.push(group);
			} else {
				caseStudyNum++;
				groups.push({ type: 'single', caseStudyNum, answers: [ans[i]] });
				i++;
			}
		}
		return numberReviewGroups(groups, questionNumberStart);
	}, [attempt?.answers, numberedAnswers, questionNumberStart]);

	// Self-grade helpers
	const setGrade = (answerId, choice, maxMarks) => {
		setSelfGrades(prev => ({
			...prev,
			[answerId]: {
				choice,
				marks: choice === 'Y' ? maxMarks : choice === 'N' ? 0 : (prev[answerId]?.marks ?? 0)
			}
		}));
	};
	const setPartialMarks = (answerId, marks) => {
		setSelfGrades(prev => ({
			...prev,
			[answerId]: { ...prev[answerId], choice: 'PARTIAL', marks }
		}));
	};

	const submitSelfGrades = async () => {
		const constructedAnswers = (attempt?.answers || []).filter(a => isConstructed(a) && a.marksAwarded == null);
		const allGraded = constructedAnswers.every(a => selfGrades[a.id]?.choice);
		if (!allGraded) {
			message.warning('Please grade all constructed response questions before submitting.');
			return;
		}
		setSubmittingGrades(true);
		try {
			const allGrades = constructedAnswers.map(a => ({
				answerId: a.id,
				marksAwarded: Math.max(0, selfGrades[a.id]?.marks ?? 0)
			}));
			// Split grades by attempt (main vs sibling)
			const mainGrades = allGrades.filter(g => mainAnswerIds.has(g.answerId));
			const sibGrades = allGrades.filter(g => !mainAnswerIds.has(g.answerId));

			const promises = [];
			if (mainGrades.length > 0) {
				promises.push(api.post(`/api/exams/attempts/${attemptId}/self-grade`, { grades: mainGrades }));
			}
			if (sibGrades.length > 0 && siblingAttemptId) {
				promises.push(api.post(`/api/exams/attempts/${siblingAttemptId}/self-grade`, { grades: sibGrades }));
			}
			await Promise.all(promises);

			setAttempt(prev => ({ ...prev, answers: prev.answers.map(a => {
				const g = allGrades.find(gr => gr.answerId === a.id);
				return g ? { ...a, marksAwarded: g.marksAwarded } : a;
			})}));
			message.success('Grading submitted successfully!');
			window.scrollTo({ top: 0, behavior: 'smooth' });
			navigate(`/student/exams/result/${attemptId}`, { replace: true });
		} catch (err) {
			message.error(err?.response?.data?.error || 'Failed to submit grades');
		}
		setSubmittingGrades(false);
	};

	const fetchAiHints = async () => {
		setHintsLoading(true);
		try {
			const { data } = await api.post(`/api/exams/attempts/${attemptId}/hints`);
			const map = {};
			(data?.hints || []).forEach((h) => { map[h.answerId] = { hint: h.hint, error: h.error }; });
			setAiHints(map);
		} catch (e) {
			const errMsg = e?.response?.data?.error || 'Failed to fetch AI hints';
			// Hints are optional, but show feedback so user knows what to fix
			// (e.g. missing OpenAI key)
			// eslint-disable-next-line no-console
			console.warn('AI hints fetch failed:', errMsg);
			setAiHints({});
		} finally {
			setHintsLoading(false);
		}
	};

	if (loading) {
		return (
			<div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-6">
				<Spin size="large" tip="Loading results..." />
			</div>
		);
	}

	if (!attempt) {
		return (
			<div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-6">
				<Card className="shadow-lg rounded-2xl max-w-md">
					<Typography.Text type="secondary">Could not load this result.</Typography.Text>
					<Button type="primary" className="mt-4" onClick={() => navigate(-1)}>Go back</Button>
				</Card>
			</div>
		);
	}

	const answers = numberedAnswers;
	const hasPendingConstructed = answers.some((a) => isConstructed(a) && a.marksAwarded == null);
	const scorePct = Math.round(attempt.scorePercent ?? 0);
	const passed = scorePct >= 70;
	const wrongCount = answers.filter((a) => {
		const c = isConstructed(a) ? (a.marksAwarded != null) : (a.isCorrect === true);
		return !c;
	}).length;
	const backButton = (
		<Button
			type="default"
			size="small"
			icon={<ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />}
			onClick={() => navigate(fullExamResultsPath || -1)}
			className="exam-result-back-btn"
			aria-label={fullExamResultsPath ? 'Back to Full Exam Results' : 'Back'}
			title={fullExamResultsPath ? 'Back to Full Exam Results' : undefined}
		>
			Back
		</Button>
	);
	const dashboardPath = window.location.pathname.startsWith('/student/') ? '/student' : -1;
	const bottomBackPath = fullExamResultsPath || dashboardPath;

	return (
		<div ref={topRef} className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50">
			<div className="exam-result-page pt-2 pb-4 sm:pt-2.5 sm:pb-5">
				{/* Hero score card */}
				<Card
					className="overflow-hidden border-0 shadow-xl rounded-2xl mb-5"
					styles={{ body: { padding: 0 } }}
				>
					{hasPendingConstructed ? (
						<div
							className="exam-result-summary flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-7"
							style={{ background: isSelfMarkMode ? 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 100%)' : 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)' }}
						>
							<div className="exam-result-summary-main flex min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap">
								{backButton}
								<span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-white/15 text-white">
									{isSelfMarkMode ? <EditOutlined className="text-xl" /> : <TrophyOutlined className="text-xl" />}
								</span>
								<div className="min-w-0">
									<Typography.Title level={4} className="!mb-0 !text-white">
										{isSelfMarkMode ? 'Self-Marking Mode' : 'Responses submitted'}
									</Typography.Title>
									<Typography.Text className="text-white/80 text-sm">
										{isSelfMarkMode ? 'Grade each constructed response below.' : 'Your responses are awaiting marking. No score is shown until marking is complete.'}
									</Typography.Text>
								</div>
							</div>
							<Tag className="w-fit flex-none rounded-full border-0 bg-white/15 px-3 py-1 text-white">
								{answers.length} response{answers.length === 1 ? '' : 's'}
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
									<TrophyOutlined className="text-xl" />
								</span>
								<div className="min-w-0">
									<Typography.Title level={4} className="!mb-0 !text-white">Exam Complete</Typography.Title>
									<Typography.Text className="text-white/80 text-sm">
										{answers.length} question{answers.length === 1 ? '' : 's'} available for review
										{wrongCount > 0 ? ` · ${wrongCount} incorrect` : ''}
									</Typography.Text>
								</div>
							</div>
							<div className="exam-result-summary-score flex flex-none items-center gap-3 sm:gap-3.5">
								<Progress
									type="circle"
									percent={scorePct}
									size={74}
									strokeColor={scorePct >= 70 ? '#34d399' : scorePct >= 50 ? '#fbbf24' : '#f87171'}
									trailColor="rgba(255,255,255,0.22)"
									format={() => <span className="text-lg font-bold text-white">{scorePct}%</span>}
								/>
								<div className="hidden sm:block">
									<Tag className={`rounded-full border-0 px-3 py-1 text-xs font-semibold ${scorePct >= 70 ? 'bg-emerald-400/20 text-emerald-100' : 'bg-amber-400/20 text-amber-100'}`}>
										{scorePct >= 70 ? 'Strong result' : 'Keep practising'}
									</Tag>
									<p className="mt-1 text-[11px] text-white/60">Internal practice score</p>
								</div>
							</div>
						</div>
					)}
										{analyticsTree.length > 0 && !hasPendingConstructed && (
						<PerformanceBreakdown tree={analyticsTree} />
					)}

				</Card>

				{/* Section title + AI hints */}
				<div className="flex flex-wrap items-center justify-between gap-3 mb-3">
					<div className="flex items-center gap-2">
						<BookOutlined className="text-slate-500 text-lg" />
						<Typography.Title level={4} className="!mb-0 !text-slate-800">
							Question review
						</Typography.Title>
					</div>
					{!hasPendingConstructed && wrongCount > 0 && (
						<Button
							type="default"
							icon={<RobotOutlined />}
							onClick={fetchAiHints}
							loading={hintsLoading}
							className="rounded-lg"
						>
							{Object.keys(aiHints).length > 0 ? 'Refresh AI hints' : 'Get AI hints for wrong answers'}
						</Button>
					)}
				</div>

				{answers.length === 0 ? (
					<Card className="rounded-xl border-slate-200 shadow-sm">
						<Typography.Text type="secondary">No answers to review.</Typography.Text>
					</Card>
				) : isSelfMarkMode && hasPendingConstructed ? (
					/* ========== SELF-MARKING MODE (paginated) ========== */
					<div>
						{/* Navigation pills – sub-question level */}
						<div className="exam-result-nav mb-3 p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm sticky z-10">
							<div className="flex items-center gap-2 mb-2">
								<Typography.Text strong className="text-slate-600 text-xs uppercase tracking-wide">Questions</Typography.Text>
								<Typography.Text className="text-slate-400 text-xs">({answerGroups.reduce((sum, g) => sum + g.answers.length, 0)} total sub-questions)</Typography.Text>
							</div>
							<div className="flex flex-wrap gap-1.5">
								{answerGroups.map((group, gIdx) => {
									const allGraded = group.answers.every(a => !isConstructed(a) || selfGrades[a.id]?.choice);
									const isCurrent = gIdx === selfMarkPage;
									return (
										<button
											key={group.parentId || group.caseStudyNum}
											onClick={() => { setSelfMarkPage(gIdx); scrollToTop(); }}
											className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${isCurrent ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : allGraded ? 'bg-green-100 text-green-800 border-green-300' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
										>
											<span>Q{formatQuestionRange(group.firstQuestionNumber, group.lastQuestionNumber)}</span>
											{allGraded && !isCurrent && <CheckCircleOutlined className="text-green-600 text-[10px]" />}
										</button>
									);
								})}
							</div>
							<div className="mt-2 flex items-center gap-2">
								<div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
									<div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${Math.round((answerGroups.filter(g => g.answers.every(a => !isConstructed(a) || selfGrades[a.id]?.choice)).length / answerGroups.length) * 100)}%` }} />
								</div>
								<Typography.Text className="text-slate-500 text-xs">{answerGroups.filter(g => g.answers.every(a => !isConstructed(a) || selfGrades[a.id]?.choice)).length}/{answerGroups.length} marked</Typography.Text>
							</div>
						</div>

						{/* Current case study page */}
						{(() => {
							const group = answerGroups[selfMarkPage];
							if (!group) return null;
							const isVignette = group.type === 'vignette';
							return (
								<Card
									key={group.parentId || group.caseStudyNum}
									className="exam-review-card overflow-hidden rounded-xl border border-slate-200 shadow-sm"
									styles={{ body: { padding: 0 }, wrapper: { borderRadius: 14 } }}
								>
									{isVignette && (
										<>
											<div className="exam-question-card-header" style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)' }}>
												<div className="flex items-center gap-3">
													<div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center">
														<span className="text-white text-sm font-bold">{group.caseStudyNum}</span>
													</div>
													<Typography.Text className="text-sm font-semibold text-white/90">
														Case Study {group.caseStudyNum}
													</Typography.Text>
													<Tag className="!m-0 ml-auto rounded-full border-0 bg-white/20 !px-2 !py-0 !text-[11px] !leading-5 text-white">
														<EditOutlined className="mr-1" /> Self-Marking
													</Tag>
												</div>
											</div>
											<div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200">
												<div className="exam-rich-text prose prose-sm max-w-none text-slate-700" dangerouslySetInnerHTML={{ __html: formatProseWithMath(group.vignetteText || '') }} />
											</div>
										</>
									)}
									{!isVignette && (
										<div className="exam-question-card-header border-b border-slate-200 bg-slate-50">
											<div className="flex items-center gap-2">
												<div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center">
													<span className="text-white text-xs font-bold">{group.caseStudyNum}</span>
												</div>
												<Typography.Text strong className="text-slate-700">Question {group.firstQuestionNumber}</Typography.Text>
												<Tag className="!m-0 ml-auto rounded-full border-0 bg-purple-100 !px-2 !py-0 !text-[11px] !leading-5 text-purple-700"><EditOutlined className="mr-1" /> Self-Marking</Tag>
											</div>
										</div>
									)}
									<div className="divide-y divide-slate-200">
										{group.answers.map((a, subIdx) => {
											const constructed = isConstructed(a);
											const maxMarks = a?.question?.marks ?? 1;
											const yourText = constructed ? (a?.textAnswer ?? '—') : yourOptionText(a);
											const grade = selfGrades[a.id];
											const los = a?.question?.los;
											const kf = a?.question?.keyFormulas;
											const ws = a?.question?.workedSolution;
											const guidelines = a?.question?.questionGuidelines;
											const modelAnswer = a?.question?.output;
											const traceSection = a?.question?.traceSection;
											const tracePage = a?.question?.tracePage;

											if (!constructed) {
												const correct = a.isCorrect === true;
												return (
													<div key={a.id} className="exam-review-question">
														<div className="flex items-start gap-3 mb-2">
															<div className="flex-shrink-0 min-w-7 h-7 px-1.5 rounded-lg flex items-center justify-center text-white font-semibold text-sm bg-slate-500">{formatQuestionNumber(a.questionNumber)}</div>
															<div className="flex-1">
																<div className="exam-stem-text exam-rich-text prose prose-sm text-slate-700 max-w-none" dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(a?.question?.stem || '')) }} />
																<div className="mt-2">{correct ? <Tag color="green"><CheckCircleOutlined /> Correct</Tag> : <Tag color="red"><CloseCircleOutlined /> Incorrect</Tag>}</div>
															</div>
														</div>
													</div>
												);
											}

											return (
												<div key={a.id} className="exam-review-question">
													<div className="flex items-start gap-3 mb-2">
														<div className="flex-shrink-0 min-w-7 h-7 px-1.5 rounded-lg flex items-center justify-center text-white font-semibold text-sm bg-indigo-600">{formatQuestionNumber(a.questionNumber)}</div>
														<div className="flex-1">
															<div className="exam-stem-text exam-rich-text prose prose-sm text-slate-700 max-w-none" dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(a?.question?.stem || '')) }} />
															<Tag color="blue" className="mt-1">{maxMarks} point{maxMarks !== 1 ? 's' : ''}</Tag>
														</div>
													</div>
													<div className="p-3 rounded-lg border border-blue-200 bg-blue-50 mb-3">
														<Typography.Text strong className="text-blue-800 text-xs uppercase tracking-wide block mb-1">Your Answer</Typography.Text>
														<div className="exam-rich-text text-slate-800 whitespace-pre-wrap prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: safeHtml(yourText) || '—' }} />
													</div>
													{/* Curriculum Reference, LOS & Context */}
													{(los || traceSection || tracePage || a?.question?.topic?.name) && (
														<div className="p-3 rounded-xl border-2 border-purple-200 bg-purple-50/60 mb-3">
															<div className="flex items-center gap-2 mb-3">
																<div className="w-6 h-6 rounded-md bg-purple-600 flex items-center justify-center"><FileTextOutlined className="text-white text-xs" /></div>
																<Typography.Text strong className="text-purple-900 text-sm">Curriculum Reference & LOS</Typography.Text>
															</div>
															<div className="grid grid-cols-1 gap-2 md:grid-cols-2">
																{los && (
																	<div className="col-span-full p-2.5 rounded-lg bg-white border border-purple-100">
																		<Typography.Text className="text-purple-700 text-xs font-semibold uppercase tracking-wide block mb-1">Learning Outcome Statement (LOS)</Typography.Text>
																		<Typography.Text className="text-slate-700 text-sm">{los}</Typography.Text>
																	</div>
																)}
																{traceSection && (
																	<div className="p-2.5 rounded-lg bg-white border border-purple-100">
																		<Typography.Text className="text-purple-700 text-xs font-semibold uppercase tracking-wide block mb-1">Curriculum Section</Typography.Text>
																		<Typography.Text className="text-slate-700 text-sm">{traceSection}</Typography.Text>
																	</div>
																)}
																{tracePage && (
																	<div className="p-2.5 rounded-lg bg-white border border-purple-100">
																		<Typography.Text className="text-purple-700 text-xs font-semibold uppercase tracking-wide block mb-1">Curriculum Page</Typography.Text>
																		<Typography.Text className="text-slate-700 text-sm">Page {tracePage}</Typography.Text>
																	</div>
																)}
																{a?.question?.topic?.name && (
																	<div className="p-2.5 rounded-lg bg-white border border-purple-100">
																		<Typography.Text className="text-purple-700 text-xs font-semibold uppercase tracking-wide block mb-1">Topic</Typography.Text>
																		<Typography.Text className="text-slate-700 text-sm">{a.question.topic.name}</Typography.Text>
																	</div>
																)}
																{a?.question?.topic?.moduleName && (
																	<div className="p-2.5 rounded-lg bg-white border border-purple-100">
																		<Typography.Text className="text-purple-700 text-xs font-semibold uppercase tracking-wide block mb-1">Learning Module</Typography.Text>
																		<Typography.Text className="text-slate-700 text-sm">{a.question.topic.moduleName}</Typography.Text>
																	</div>
																)}
															</div>
															{hasMilvenNotesAcademicContext(a?.question) && (
																<div className="flex flex-wrap gap-2 mt-3">
																	<MilvenNotesButton
																		question={a.question}
																		label="View Milven Notes & Summary"
																		className="rounded-lg"
																		size="small"
																		style={{ background: '#ede9fe', borderColor: '#c4b5fd', color: '#5b21b6' }}
																	/>
																	<MilvenSlidesButton
																		question={a.question}
																		label="View Slides"
																		className="rounded-lg"
																		size="small"
																		style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}
																	/>
																</div>
															)}
														</div>
													)}

													{/* Model Answer & Marking Guidelines */}
													<div className="space-y-2.5 mb-3">
														{modelAnswer && (
															<div className="p-3 rounded-xl border-2 border-emerald-200 bg-emerald-50">
																<div className="flex items-center gap-2 mb-2"><BulbOutlined className="text-emerald-600" /><Typography.Text strong className="text-emerald-800 text-sm">Model Answer / Expected Output</Typography.Text></div>
																<div className="exam-rich-text text-slate-700 text-sm prose prose-sm max-w-none whitespace-pre-wrap question-preview-content formula-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(modelAnswer) }} />
															</div>
														)}
														{guidelines && (
															<div className="p-3 rounded-xl border-2 border-amber-200 bg-amber-50">
																<div className="flex items-center gap-2 mb-2"><RocketOutlined className="text-amber-600" /><Typography.Text strong className="text-amber-800 text-sm">Marking Guidelines</Typography.Text></div>
																<div className="exam-rich-text text-slate-700 text-sm prose prose-sm max-w-none whitespace-pre-wrap question-preview-content formula-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(guidelines) }} />
															</div>
														)}
														{kf && (
															<div className="p-3 rounded-xl border-2 border-blue-200 bg-blue-50">
																<div className="flex items-center gap-2 mb-2"><CalculatorOutlined className="text-blue-600" /><Typography.Text strong className="text-blue-800 text-sm">Key Formula(s)</Typography.Text></div>
																<div className="exam-rich-text prose prose-sm max-w-none text-slate-700" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(kf) }} />
															</div>
														)}
														{ws && (
															<div className="p-3 rounded-xl border-2 border-green-200 bg-green-50">
																<div className="flex items-center gap-2 mb-2"><BulbOutlined className="text-green-600" /><Typography.Text strong className="text-green-800 text-sm">Worked Solution</Typography.Text></div>
																<div className="exam-rich-text prose prose-sm max-w-none text-slate-700 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: formatProseWithMath(ws) }} />
															</div>
														)}
														<ReviewDetails question={a?.question} />
													</div>
													<div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
														<Typography.Text strong className="text-slate-700 block mb-2">Score this answer:</Typography.Text>
														<div className="flex items-center gap-3 flex-wrap">
															<Button type={grade?.choice === 'Y' ? 'primary' : 'default'} onClick={() => setGrade(a.id, 'Y', maxMarks)} style={grade?.choice === 'Y' ? { background: '#16a34a', borderColor: '#16a34a' } : {}} className="rounded-lg font-semibold min-w-[80px]">Y ({maxMarks}/{maxMarks})</Button>
															<Button type={grade?.choice === 'N' ? 'primary' : 'default'} danger={grade?.choice === 'N'} onClick={() => setGrade(a.id, 'N', maxMarks)} className="rounded-lg font-semibold min-w-[80px]">N (0/{maxMarks})</Button>
															<div className="flex items-center gap-2">
																<Typography.Text className="text-slate-500 text-sm">Partial:</Typography.Text>
																<InputNumber min={0} max={maxMarks} value={grade?.choice === 'PARTIAL' ? grade.marks : undefined} placeholder="pts" onChange={(v) => v != null && setPartialMarks(a.id, v)} className="rounded-lg" style={{ width: 80 }} />
																<Typography.Text className="text-slate-400 text-sm">/ {maxMarks}</Typography.Text>
															</div>
														</div>
														{grade && (
															<div className="mt-2">
																<Tag color={grade.marks >= maxMarks ? 'green' : grade.marks > 0 ? 'orange' : 'red'}>Awarded: {grade.marks} / {maxMarks}</Tag>
															</div>
														)}
													</div>
												</div>
											);
										})}
									</div>
								</Card>
							);
						})()}

						{/* Pagination controls */}
						<div className="flex items-center justify-between mt-4">
							<Button
								icon={<LeftOutlined />}
								onClick={() => { setSelfMarkPage(p => Math.max(0, p - 1)); scrollToTop(); }}
								disabled={selfMarkPage === 0}
								className="rounded-lg"
							>
								Previous
							</Button>
							<Typography.Text className="text-slate-500 text-sm font-medium">
								{selfMarkPage + 1} / {answerGroups.length}
							</Typography.Text>
							{selfMarkPage < answerGroups.length - 1 ? (
								<Button
									type="primary"
									onClick={() => { setSelfMarkPage(p => Math.min(answerGroups.length - 1, p + 1)); scrollToTop(); }}
									className="rounded-lg"
									style={{ background: '#4f46e5', borderColor: '#4f46e5' }}
								>
									Next <RightOutlined />
								</Button>
							) : (
								<Button
									type="primary"
									icon={<SendOutlined />}
									onClick={submitSelfGrades}
									loading={submittingGrades}
									className="rounded-lg font-semibold"
									style={{ background: 'linear-gradient(135deg, #059669, #10b981)', borderColor: '#059669' }}
								>
									Submit All Points
								</Button>
							)}
						</div>
					</div>
				) : (
					<ExamReviewList answers={answers} aiHints={aiHints} />
				)}

				<div className="mt-5 flex justify-center">
					<Button
						type="primary"
						size="large"
						onClick={() => navigate(bottomBackPath)}
						className="rounded-xl px-8 font-semibold"
						style={{ background: '#102540', borderColor: '#102540' }}
					>
						{fullExamResultsPath ? 'Back to Full Exam Results' : 'Back to Dashboard'}
					</Button>
				</div>
			</div>
		</div>
	);
}
