import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cleanVignetteHtml, formatFormulaHtml, formatProseWithMath } from '../lib/formatFormula';
import { Card, Button, Typography, Space, message, Switch, InputNumber, Modal, Drawer, Tag, Divider, Progress, Tooltip, Alert, Collapse } from 'antd';
import { RichTextEditor } from '../components/RichTextEditor.jsx';
import { AIHelpPanel } from '../components/AIHelpPanel.jsx';
import { ClockCircleOutlined, CheckCircleOutlined, CloseCircleOutlined, TrophyOutlined, SendOutlined, CalculatorOutlined, BookOutlined, FireOutlined, ThunderboltOutlined, BulbOutlined, FileTextOutlined, PlusOutlined, StarOutlined, ExclamationCircleOutlined, RocketOutlined, SafetyOutlined, EyeOutlined, EyeInvisibleOutlined, LockOutlined, ExperimentOutlined, InfoCircleOutlined, PauseCircleOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { MilvenNotesButton } from '../components/MilvenNotesButton.jsx';
import { hasMilvenNotesAcademicContext } from '../lib/milvenNotes';
import { CompactAnswerGroup } from '../components/exam/CompactAnswerGroup.jsx';
import { ExamInstructions } from '../components/exam/ExamInstructions.jsx';
import ScientificCalculator from '../components/exam/ScientificCalculator.jsx';
import SecureExamLayout from '../components/exam/SecureExamLayout.jsx';
import { ExamIntegrityWarningModal } from '../components/exam/ExamIntegrityWarningModal.jsx';
import { ExamBreakScreen } from '../components/exam/ExamBreakScreen.jsx';
import { useExamIntegrity } from '../hooks/useExamIntegrity.js';
import { DEFAULT_EXAM_SECURITY_CONFIG, getSecurityPolicyForCategory } from '../lib/examSecurity.js';
import { getExamPortalContainer } from '../lib/examPortal.js';
import { getWholeExamResultsPath } from '../lib/mockExamResults.js';
import { isTerminalAttemptStatus } from '../lib/examLifecycle.js';
import {
	formatQuestionNumber,
	formatQuestionRange,
	getMockSessionStartNumber,
	prepareQuestionStem
} from '../lib/questionNumbering.js';
import { ShieldCheck, ShieldAlert, WifiOff, LogOut, Maximize2, AlertCircle, RefreshCw } from 'lucide-react';

// Strip leading bold volume/topic title line from question stems (e.g. "<strong>Ethical and Professional Standards</strong>")
// Used for Level 1 exams where volume name should not appear at top of question
function stripLeadingVolumeTitle(text) {
	if (!text) return text;
	// Match leading <p><strong>Title</strong></p> or <strong>Title</strong><br> or <b>Title</b> at start
	return text
		.replace(/^\s*<p>\s*<(strong|b)>[^<]+<\/(strong|b)>\s*<\/p>\s*/i, '')
		.replace(/^\s*<(strong|b)>[^<]+<\/(strong|b)>\s*(<br\s*\/?>)?\s*/i, '');
}

// Smart Review Panel Component - Shows after answering in Practice Mode
function SmartReviewPanel({ answer, question, visible, onAddToRevision, onAddToWeakTopic, mode }) {
	if (!visible || mode === 'exam' || !answer?.selectedOptionId) return null;

	const isCorrect = answer.isCorrect;
	const correctOption = question?.options?.find(o => o.isCorrect);
	const selectedOption = question?.options?.find(o => o.id === answer.selectedOptionId);
	const difficultyColors = { EASY: '#22c55e', MEDIUM: '#f59e0b', HARD: '#ef4444' };

	return (
		<motion.div
			initial={{ opacity: 0, height: 0 }}
			animate={{ opacity: 1, height: 'auto' }}
			exit={{ opacity: 0, height: 0 }}
			className="mt-4 overflow-hidden"
		>
			<div
				className="rounded-2xl overflow-hidden"
				style={{
					background: isCorrect 
						? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)' 
						: 'linear-gradient(135deg, #fef2f2 0%, #fecaca 100%)',
					border: isCorrect ? '1px solid #86efac' : '1px solid #fca5a5'
				}}
			>
				{/* Review Header */}
				<div 
					className="px-5 py-4 flex items-center justify-between"
					style={{
						background: isCorrect 
							? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
							: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)'
					}}
				>
					<div className="flex items-center gap-3">
						{isCorrect ? (
							<CheckCircleOutlined className="text-white text-xl" />
						) : (
							<CloseCircleOutlined className="text-white text-xl" />
						)}
						<Typography.Text className="text-white font-semibold text-lg">
							{isCorrect ? 'Correct!' : 'Incorrect'}
						</Typography.Text>
					</div>
					<div className="flex items-center gap-2">
						{question?.difficulty && (
							<Tag 
								className="border-0 rounded-full"
								style={{ 
									background: 'rgba(255,255,255,0.2)', 
									color: 'white'
								}}
							>
								{question.difficulty}
							</Tag>
						)}
					</div>
				</div>

				{/* Answer Comparison */}
				<div className="p-5 space-y-4">
					{!isCorrect && (
						<>
							<div className="p-4 rounded-xl bg-white border border-red-200">
								<Typography.Text className="text-red-500 text-xs font-semibold uppercase tracking-wide block mb-2">
									Your Answer
								</Typography.Text>
								<Typography.Text className="text-red-700">
									{selectedOption?.text || 'No answer selected'}
								</Typography.Text>
							</div>
							<div className="p-4 rounded-xl bg-white border border-emerald-200">
								<Typography.Text className="text-emerald-600 text-xs font-semibold uppercase tracking-wide block mb-2">
									Correct Answer
								</Typography.Text>
								<Typography.Text className="text-emerald-700 font-medium">
									{correctOption?.text || 'N/A'}
								</Typography.Text>
							</div>
						</>
					)}

					{/* Explanation */}
					{question?.workedSolution && (
						<Collapse
							ghost
							items={[{
								key: 'explanation',
								label: (
									<span className="flex items-center gap-2 font-semibold text-slate-700">
										<BulbOutlined className="text-amber-500" /> Explanation
									</span>
								),
								children: (
									<div className="p-4 bg-amber-50 rounded-xl border border-amber-200">
										<div className="!mb-0 text-slate-700 whitespace-pre-wrap formula-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(question.workedSolution) }} />
									</div>
								)
							}]}
						/>
					)}

					{(question?.correctAnswerExplanation || question?.incorrectOptionsExplanation || question?.commonMistake || question?.conceptsTested) && (
						<div className="space-y-3">
							{question?.correctAnswerExplanation && (
								<div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200">
									<Typography.Text className="text-emerald-700 font-semibold text-sm block mb-2">Why the Correct Answer Is Correct</Typography.Text>
									<div className="text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(question.correctAnswerExplanation) }} />
								</div>
							)}
							{question?.incorrectOptionsExplanation && (
								<div className="p-4 bg-rose-50 rounded-xl border border-rose-200">
									<Typography.Text className="text-rose-700 font-semibold text-sm block mb-2">Why the Other Options Are Incorrect</Typography.Text>
									<div className="text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(question.incorrectOptionsExplanation) }} />
								</div>
							)}
							{question?.commonMistake && (
								<div className="p-4 bg-orange-50 rounded-xl border border-orange-200">
									<Typography.Text className="text-orange-700 font-semibold text-sm block mb-2">Common Mistake</Typography.Text>
									<div className="text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(question.commonMistake) }} />
								</div>
							)}
							{question?.conceptsTested && (
								<div className="p-4 bg-sky-50 rounded-xl border border-sky-200">
									<Typography.Text className="text-sky-700 font-semibold text-sm block mb-2">Concepts Tested</Typography.Text>
									<div className="text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(question.conceptsTested) }} />
								</div>
							)}
						</div>
					)}

					{/* LOS Reference & Concept */}
					{(question?.los || question?.traceSection) && (
						<div className="grid grid-cols-1 md:grid-cols-2 gap-3">
							{question?.los && (
								<div className="p-4 bg-blue-50 rounded-xl border border-blue-200">
									<Typography.Text className="text-blue-600 text-xs font-semibold uppercase tracking-wide block mb-1">
										<FileTextOutlined className="mr-1" /> LOS Reference
									</Typography.Text>
									<Typography.Text className="text-slate-700 text-sm">
										{question.los}
									</Typography.Text>
								</div>
							)}
							{question?.traceSection && (
								<div className="p-4 bg-purple-50 rounded-xl border border-purple-200">
									<Typography.Text className="text-purple-600 text-xs font-semibold uppercase tracking-wide block mb-1">
										<BookOutlined className="mr-1" /> Section
									</Typography.Text>
									<Typography.Text className="text-slate-700 text-sm">
										{question.traceSection}
										{question?.tracePage && ` (p. ${question.tracePage})`}
									</Typography.Text>
								</div>
							)}
						</div>
					)}

					{/* Key Formulas */}
					{question?.keyFormulas && (
						<div className="p-4 bg-indigo-50 rounded-xl border border-indigo-200">
							<Typography.Text className="text-indigo-600 text-xs font-semibold uppercase tracking-wide block mb-2">
								<ExperimentOutlined className="mr-1" /> Key Formulas
							</Typography.Text>
							<div className="text-slate-700 font-mono text-sm whitespace-pre-wrap formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(question.keyFormulas) }} />
						</div>
					)}

					{/* LOS Reference for incorrect answers */}
					{!isCorrect && question?.los && (
						<div className="p-4 bg-blue-50 rounded-xl border border-blue-200">
							<div className="flex items-center gap-2 mb-1">
								<FileTextOutlined className="text-blue-600" />
								<Typography.Text className="text-blue-800 text-xs font-semibold uppercase tracking-wide">Learning Outcome Statement (LOS)</Typography.Text>
							</div>
							<Typography.Text className="text-slate-700 text-sm">{question.los}</Typography.Text>
						</div>
					)}

					{/* Topic Info */}
					{question?.topic?.name && (
						<div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
							<Typography.Text className="text-slate-500 text-xs font-semibold uppercase tracking-wide block mb-1">
								Topic
							</Typography.Text>
							<Typography.Text className="text-slate-700">
								{question.topic.name}
							</Typography.Text>
						</div>
					)}

					{/* Action Buttons */}
					{!isCorrect && (
						<div className="flex flex-wrap gap-2 pt-2">
							<Button
								icon={<PlusOutlined />}
								onClick={() => onAddToRevision(question.id)}
								className="rounded-xl"
								style={{ background: '#f0f9ff', borderColor: '#bae6fd', color: '#0284c7' }}
							>
								Add to Revision List
							</Button>
							{question?.topic?.id && (
								<Button
									icon={<StarOutlined />}
									onClick={() => onAddToWeakTopic(question.topic.id)}
									className="rounded-xl"
									style={{ background: '#fef3c7', borderColor: '#fcd34d', color: '#b45309' }}
								>
									Mark as Weak Topic
								</Button>
							)}
							{hasMilvenNotesAcademicContext(question) && (
								<MilvenNotesButton
									question={question}
									className="rounded-xl"
									style={{ background: '#f0f4f8', borderColor: '#cbd5e1', color: '#102540' }}
								/>
							)}
							<div className="w-full">
								<AIHelpPanel
									questionId={question?.id}
									selectedOptionId={answer?.selectedOptionId}
									selectedOptionText={selectedOption?.text}
									mode="practice_failed"
								/>
							</div>
						</div>
					)}
				</div>
			</div>
		</motion.div>
	);
}

// Mode Selection Modal
function ModeSelectionModal({ visible, onSelect, examName }) {
	return (
		<Modal
			open={visible}
			footer={null}
			closable={false}
			centered
			width={520}
			getContainer={getExamPortalContainer}
			styles={{ body: { padding: 0 } }}
		>
			<div className="p-6">
				<div className="text-center mb-6">
					<div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
						<RocketOutlined className="text-white text-3xl" />
					</div>
					<Typography.Title level={3} className="!mb-2">Choose Your Mode</Typography.Title>
					<Typography.Text className="text-slate-500">
						{examName || 'Exam'}
					</Typography.Text>
				</div>

				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					{/* Practice Mode */}
					<motion.div
						whileHover={{ scale: 1.02 }}
						whileTap={{ scale: 0.98 }}
						onClick={() => onSelect('practice')}
						className="cursor-pointer"
					>
						<Card
							className="border-2 border-emerald-200 hover:border-emerald-400 transition-all h-full"
							style={{ borderRadius: 16 }}
							styles={{ body: { padding: 20 } }}
						>
							<div className="text-center">
								<div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center">
									<EyeOutlined className="text-white text-xl" />
								</div>
								<Typography.Title level={5} className="!mb-2">Practice Mode</Typography.Title>
								<Typography.Text className="text-slate-500 text-sm block mb-4">
									Learn as you go
								</Typography.Text>
								<div className="space-y-2 text-left">
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<CheckCircleOutlined className="text-emerald-500" />
										<span>Instant explanations</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<CheckCircleOutlined className="text-emerald-500" />
										<span>See correct answers</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<CheckCircleOutlined className="text-emerald-500" />
										<span>LOS references</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<CheckCircleOutlined className="text-emerald-500" />
										<span>Flexible navigation</span>
									</div>
								</div>
							</div>
						</Card>
					</motion.div>

					{/* Exam Mode */}
					<motion.div
						whileHover={{ scale: 1.02 }}
						whileTap={{ scale: 0.98 }}
						onClick={() => onSelect('exam')}
						className="cursor-pointer"
					>
						<Card
							className="border-2 border-blue-200 hover:border-blue-400 transition-all h-full"
							style={{ borderRadius: 16 }}
							styles={{ body: { padding: 20 } }}
						>
							<div className="text-center">
								<div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
									<SafetyOutlined className="text-white text-xl" />
								</div>
								<Typography.Title level={5} className="!mb-2">Exam Mode</Typography.Title>
								<Typography.Text className="text-slate-500 text-sm block mb-4">
									Real CFA® experience
								</Typography.Text>
								<div className="space-y-2 text-left">
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<LockOutlined className="text-blue-500" />
										<span>No explanations</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<ClockCircleOutlined className="text-blue-500" />
										<span>Strict timer</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<EyeInvisibleOutlined className="text-blue-500" />
										<span>Answers hidden</span>
									</div>
									<div className="flex items-center gap-2 text-sm text-slate-600">
										<SafetyOutlined className="text-blue-500" />
										<span>Exam conditions</span>
									</div>
								</div>
							</div>
						</Card>
					</motion.div>
				</div>
			</div>
		</Modal>
	);
}

const QUESTIONS_PER_PAGE = 10;

function formatRemaining(seconds) {
	if (seconds == null || seconds < 0) return '0:00';
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.floor(seconds % 60);
	if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	return `${m}:${String(s).padStart(2, '0')}`;
}

function AnswerSaveStatus({ status, answered, onRetry }) {
	if (status === 'saving') {
		return <Tag color="processing" className="rounded-full mr-0">Saving...</Tag>;
	}
	if (status === 'error') {
		return (
			<Tag color="error" className="rounded-full mr-0">
				<ExclamationCircleOutlined className="mr-1" />
				Save failed
				<Button type="link" size="small" onClick={onRetry} className="px-1 h-auto text-xs font-semibold">Retry</Button>
			</Tag>
		);
	}
	return answered ? <Tag color="green" className="rounded-full mr-0">Answered</Tag> : null;
}

export function ExamTake() {
	const { attemptId } = useParams();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const [attempt, setAttempt] = useState(null);
	const [loadError, setLoadError] = useState('');
	const [loadRetryKey, setLoadRetryKey] = useState(0);
	const [currentPage, setCurrentPage] = useState(0);
	const [showCalc, setShowCalc] = useState(false);
	const questionRefs = useRef([]);
	const [now, setNow] = useState(() => Date.now());
	const [resultModalOpen, setResultModalOpen] = useState(false);
	const [resultAttempt, setResultAttempt] = useState(null);
	const [answersDrawerOpen, setAnswersDrawerOpen] = useState(false);
	const [answersDrawerAttempt, setAnswersDrawerAttempt] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
	const [autoSubmitRetryKey, setAutoSubmitRetryKey] = useState(0);
	const submitRef = useRef(false);
	const submitPortalContainerRef = useRef(null);
	const autoSubmitRetryTimerRef = useRef(null);
	
	// Mode & Smart Review state
	const [mode, setMode] = useState(searchParams.get('mode') || null); // 'practice' | 'exam' | null
	const [showModeSelection, setShowModeSelection] = useState(false);
	const [reviewedQuestions, setReviewedQuestions] = useState(new Set()); // Track which questions have been reviewed
	const [revisionList, setRevisionList] = useState(new Set()); // Questions added to revision
	const [weakTopics, setWeakTopics] = useState(new Set()); // Topics marked as weak
	const [constructedDrafts, setConstructedDrafts] = useState({}); // questionId -> text for constructed response while typing
	const [answerSaveStates, setAnswerSaveStates] = useState({}); // questionId -> 'saving' | 'saved' | 'error'
	const answerSaveSeqRef = useRef(new Map());
	const answerSavePromisesRef = useRef(new Map());
	const answerSaveStatesRef = useRef({});

	const setAnswerSaveState = useCallback((questionId, state) => {
		answerSaveStatesRef.current = { ...answerSaveStatesRef.current, [questionId]: state };
		setAnswerSaveStates(prev => ({ ...prev, [questionId]: state }));
	}, []);

	const isAnswerConfirmed = useCallback((answer) => {
		if (!answer) return false;
		const saveState = answerSaveStates[answer.questionId];
		if (saveState === 'saving' || saveState === 'error') return false;
		const q = answer.question;
		if (q?.type === 'CONSTRUCTED_RESPONSE') {
			const draft = constructedDrafts[q.id];
			const text = draft !== undefined ? draft : (answer.textAnswer ?? '');
			return text != null && String(text).trim() !== '';
		}
		return !!answer.selectedOptionId;
	}, [answerSaveStates, constructedDrafts]);

	// Mock exam instructions state
	const mockExamId = searchParams.get('mockExamId');
	const mockSession = searchParams.get('session');
	const isMockExam = !!mockExamId;
	const [showInstructions, setShowInstructions] = useState(false);
	const [instructionsData, setInstructionsData] = useState(null);
	const [instructionsHierarchy, setInstructionsHierarchy] = useState(null);
	const [mockExamData, setMockExamData] = useState(null);

	// Session 2 prompt / secure break state (shown after S1 submission for multi-session mocks)
	const [showSession2Prompt, setShowSession2Prompt] = useState(false);
	const [breakExpiresAt, setBreakExpiresAt] = useState(null);
	const [breakNow, setBreakNow] = useState(() => Date.now());
	const [breakProceeding, setBreakProceeding] = useState(false);

	// Secure examination integrity state
	const [integrityActive, setIntegrityActive] = useState(false);
	const [integritySecure, setIntegritySecure] = useState(false);
	const [beginLoading, setBeginLoading] = useState(false);
	const [beginError, setBeginError] = useState('');
	const [warningReturning, setWarningReturning] = useState(false);
	const [pendingEndSecure, setPendingEndSecure] = useState(false);
	const serverClockOffsetRef = useRef(0);
	const attemptRef = useRef(attempt);
	attemptRef.current = attempt;
	const syncServerClock = serverTime => {
		if (!serverTime) return;
		const parsed = new Date(serverTime).getTime();
		if (Number.isFinite(parsed)) serverClockOffsetRef.current = parsed - Date.now();
	};
	const integrityPolicyFallback = getSecurityPolicyForCategory(
		DEFAULT_EXAM_SECURITY_CONFIG,
		isMockExam ? 'mock' : (attempt?.integrityCategory || 'formal')
	);
	const integrity = useExamIntegrity({
		attemptId,
		active: integrityActive,
		secure: integritySecure,
		policy: attempt?.integrityPolicy || integrityPolicyFallback,
		session: mockSession || attempt?.currentSession || null,
		mode: isMockExam ? 'exam' : (mode === 'exam' || mode === 'mock' ? 'exam' : 'practice'),
		allowUnload: resultModalOpen && !showSession2Prompt,
		onStateChange: next => {
			if (next?.serverTime) syncServerClock(next.serverTime);
			if (next?.deadlineAt) {
				setAttempt(prev => (prev && prev.deadlineAt !== next.deadlineAt ? { ...prev, deadlineAt: next.deadlineAt } : prev));
			}
		},
		onAttemptSync: attemptData => {
			if (!attemptData?.id) return;
			if (attemptData.deadlineAt) {
				setAttempt(prev => (prev && prev.deadlineAt !== attemptData.deadlineAt ? { ...prev, deadlineAt: attemptData.deadlineAt } : prev));
			}
			if (attemptData.status && attemptData.status !== 'IN_PROGRESS') {
				setAttempt(prev => (prev ? { ...prev, status: attemptData.status, submittedAt: attemptData.submittedAt || prev.submittedAt, scorePercent: attemptData.scorePercent ?? prev.scorePercent } : prev));
			}
			if (attemptData.mockExamStatus) {
				setAttempt(prev => (prev ? { ...prev, mockExamStatus: attemptData.mockExamStatus, breakEndsAt: attemptData.breakEndsAt || prev.breakEndsAt } : prev));
			}
		},
		onAction: (action, data) => {
			const submitted = data?.attempt || null;
			if (submitted) {
				setAttempt(prev => prev ? {
					...prev,
					status: submitted.status || prev.status,
					submittedAt: submitted.submittedAt || prev.submittedAt,
					scorePercent: submitted.scorePercent ?? prev.scorePercent,
					integrityStatus: submitted.integrityStatus || prev.integrityStatus
				} : prev);
			}
			if (action === 'AUTO_SUBMIT' || action === 'TERMINATION') {
				const current = attemptRef.current || {};
				const finalAttemptStatus = action === 'TERMINATION' ? 'TERMINATED' : (submitted?.status || 'SUBMITTED');
				const nextResult = {
					...(current),
					...(submitted || {}),
					status: finalAttemptStatus,
					integrityStatus: action === 'TERMINATION' ? 'TERMINATED' : (submitted?.integrityStatus || 'FLAGGED')
				};
				setAttempt(prev => prev ? {
					...prev,
					status: finalAttemptStatus,
					submittedAt: nextResult.submittedAt || prev.submittedAt,
					scorePercent: nextResult.scorePercent ?? prev.scorePercent,
					integrityStatus: nextResult.integrityStatus
				} : prev);
				handleViolationAction(action, nextResult);
			} else if (action === 'EXPIRED' || action === 'INACTIVE') {
				setShowInstructions(false);
				api.get(`/api/exams/attempts/${attemptId}`)
					.then(async ({ data }) => {
						if (data?.attempt) {
							setAttempt(data.attempt);
							if (isTerminalAttemptStatus(data.attempt.status)) {
								if (isMockExam && mockExamId && data.attempt.currentSession === 1) {
									await completeMockOrShowResult(data.attempt);
								} else {
									setResultAttempt(data.attempt);
									setResultModalOpen(true);
									setPendingEndSecure(true);
								}
							}
						}
					})
					.catch(() => {
						setPendingEndSecure(true);
					});
			}
		}
	});
	const activePolicy = integrity.policy || attempt?.integrityPolicy || integrityPolicyFallback;
	const examModeRoute = isMockExam || mode === 'exam' || mode === 'mock';
	const securePolicyEnabled = Boolean(activePolicy?.secureExamMode);
	const activeExamInProgress = attempt?.status === 'IN_PROGRESS' || showSession2Prompt;
	const secureLayoutActive = securePolicyEnabled && examModeRoute && activeExamInProgress && (showInstructions || integrityActive || showSession2Prompt);

	useEffect(() => {
		if (!pendingEndSecure) return;
		setPendingEndSecure(false);
		integrity.endSecureSession();
		setIntegrityActive(false);
		setIntegritySecure(false);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [pendingEndSecure]);

	// Keep the sticky exam header offset aligned with the actual rendered global header height.
	useEffect(() => {
		const header = document.querySelector('.ant-layout-header.milven-global-header');
		if (!header) return undefined;
		const updateHeaderOffset = () => {
			if (document.body.classList.contains('secure-exam-active')) {
				document.documentElement.style.setProperty('--milven-global-header-height', '0px');
				return;
			}
			const height = header.getBoundingClientRect().height;
			if (height > 0) {
				document.documentElement.style.setProperty('--milven-global-header-height', `${Math.round(height)}px`);
			}
		};
		updateHeaderOffset();
		const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateHeaderOffset) : null;
		observer?.observe(header);
		window.addEventListener('resize', updateHeaderOffset);
		return () => {
			observer?.disconnect();
			window.removeEventListener('resize', updateHeaderOffset);
		};
	}, []);

	// Break countdown timer
	useEffect(() => {
		if (!showSession2Prompt || !breakExpiresAt) return;
		const t = setInterval(() => setBreakNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, [showSession2Prompt, breakExpiresAt]);

	const breakExpiredRef = useRef(false);
	const breakCompletionStartedRef = useRef(false);
	const finishExpiredBreak = async () => {
		if (breakCompletionStartedRef.current) return;
		breakCompletionStartedRef.current = true;
		try {
			await api.post(`/api/exams/mock/${mockExamId}/complete-session`, { session: 2, score: 0 });
		} catch { /* silent */ }
		setShowSession2Prompt(false);
		message.warning('Break time expired. Session 2 scored as 0%.');
		try { await integrity.endSecureSession(); } catch { /* ignore */ }
		setIntegrityActive(false);
		setIntegritySecure(false);
		navigate(window.location.pathname.startsWith('/student/') ? '/student/mock-exams' : -1);
	};

	// Auto-complete mock if the server-authoritative break deadline expires
	useEffect(() => {
		if (!showSession2Prompt || !breakExpiresAt || breakExpiredRef.current) return;
		const remaining = breakExpiresAt - (breakNow + serverClockOffsetRef.current);
		if (remaining > 0) return;
		breakExpiredRef.current = true;
		if (activePolicy?.allowEarlySession2 === false) {
			// When early continuation is disabled, the candidate remains on the break screen
			// and proceeds to Session 2 as soon as the scheduled break ends.
			handleProceedToSession2();
			return;
		}
		finishExpiredBreak();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [showSession2Prompt, breakExpiresAt, breakNow, mockExamId, activePolicy?.allowEarlySession2]);

	useEffect(() => {
		let mounted = true;
		// The exam route component is reused when navigating from Session 1 to
		// Session 2. Reset all per-attempt guards and transient state so Session 2
		// cannot inherit a completed Session 1 submit lock.
		if (autoSubmitRetryTimerRef.current) {
			clearTimeout(autoSubmitRetryTimerRef.current);
			autoSubmitRetryTimerRef.current = null;
		}
		submitRef.current = false;
		answerSaveSeqRef.current.clear();
		answerSavePromisesRef.current.clear();
		answerSaveStatesRef.current = {};
		setAnswerSaveStates({});
		setConstructedDrafts({});
		setCurrentPage(0);
		setSubmitting(false);
		setSubmitConfirmOpen(false);
		setResultModalOpen(false);
		setResultAttempt(null);
		setAnswersDrawerOpen(false);
		setAnswersDrawerAttempt(null);
		setShowInstructions(false);
		setShowSession2Prompt(false);
		setBreakExpiresAt(null);
		breakExpiredRef.current = false;
		breakCompletionStartedRef.current = false;
		setLoadError('');
		setAttempt(null);
		(async () => {
			try {
				const requestedMode = searchParams.get('mode');
				const res = await api.get(`/api/exams/attempts/${attemptId}${isMockExam || requestedMode === 'mock' || requestedMode === 'exam' ? '?secure=1' : ''}`);
				if (!mounted) return;
				const loadedAttempt = res.data?.attempt;
				if (!loadedAttempt) throw new Error('The examination attempt could not be loaded.');
				setLoadError('');
				setAttempt(loadedAttempt);
				syncServerClock(loadedAttempt?.serverTime);
				const breakActive = loadedAttempt?.mockExamStatus === 'BREAK' && Boolean(loadedAttempt?.breakEndsAt);
				if (breakActive) {
					setMode('exam');
					setBreakExpiresAt(new Date(loadedAttempt.breakEndsAt).getTime());
					breakExpiredRef.current = false;
					breakCompletionStartedRef.current = false;
					setShowSession2Prompt(true);
					return;
				}
				if (
					isTerminalAttemptStatus(loadedAttempt?.status)
					&& loadedAttempt?.mockExamId
					&& Number(loadedAttempt?.currentSession) === 2
					&& loadedAttempt?.mockExamStatus === 'COMPLETED'
				) {
					navigate(getWholeExamResultsPath(loadedAttempt.mockExamId), { replace: true });
					return;
				}
				if (loadedAttempt?.status === 'IN_PROGRESS') {
					if (isMockExam || requestedMode === 'exam' || requestedMode === 'mock' || loadedAttempt.secureMode) {
						setMode('exam');
						setShowInstructions(true);
					} else if (!mode) {
						setShowModeSelection(true);
					}
				}
			} catch (err) {
				if (!mounted) return;
				const detail = err?.response?.data?.error || err?.message;
				const errorMessage = detail
					? `Unable to load examination: ${detail}`
					: 'Unable to load examination. Please try again.';
				setLoadError(errorMessage);
				setAttempt(null);
				message.error(errorMessage);
			}
		})();
		return () => {
			mounted = false;
		};
	}, [attemptId, loadRetryKey]);

	// If a candidate refreshes while on an approved break, resume secure break monitoring when the policy enables it.
	useEffect(() => {
		if (!showSession2Prompt || integrityActive || !securePolicyEnabled || activePolicy?.monitorSessionBreaks === false) return undefined;
		let cancelled = false;
		(async () => {
			try {
				const result = await integrity.startSecureSession({ mode: 'exam', session: 1 });
				if (cancelled || result?.blocked) return;
				if (result?.secure !== false) {
					setIntegritySecure(true);
					setIntegrityActive(true);
				}
			} catch { /* break screen still renders; candidate can retry session 2 */ }
		})();
		return () => { cancelled = true; };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [showSession2Prompt, integrityActive, securePolicyEnabled, activePolicy?.monitorSessionBreaks]);

	// Fetch mock exam details and weight breakdown for instructions
	useEffect(() => {
		if (!isMockExam || !mockExamId) return;
		(async () => {
			try {
				const { data } = await api.get(`/api/exams/mock/${mockExamId}`);
				setMockExamData(data.mockExam);
				if (data.mockExam?.courseId) {
					const courseId = data.mockExam.courseId;
					const [bd, volumesRes, modulesRes, topicsRes] = await Promise.all([
						api.get(`/api/exams/mock/weight-breakdown/${courseId}`),
						api.get('/api/learning/volumes/public', { params: { courseId } }).catch(() => null),
						api.get('/api/learning/modules/public', { params: { courseId } }).catch(() => null),
						api.get('/api/learning/topics/public', { params: { courseId } }).catch(() => null)
					]);
					setInstructionsData(bd.data);
					setInstructionsHierarchy({
						volumes: volumesRes?.data?.volumes || [],
						modules: modulesRes?.data?.modules || [],
						topics: topicsRes?.data?.topics || []
					});
				}
			} catch { /* silent */ }
		})();
	}, [isMockExam, mockExamId]);

	// Handle mode selection
	const handleModeSelect = (selectedMode) => {
		setMode(selectedMode);
		setShowModeSelection(false);
		if (selectedMode === 'exam') {
			setShowInstructions(true);
			api.get(`/api/exams/attempts/${attemptId}?secure=1`)
				.then(({ data }) => {
					if (data?.attempt) {
						setAttempt(data.attempt);
						syncServerClock(data.attempt.serverTime);
					}
				})
				.catch((err) => {
					message.error(err?.response?.data?.error || 'Unable to refresh secure examination state');
				});
		}
		message.success(`${selectedMode === 'practice' ? 'Practice' : 'Exam'} mode activated`);
	};

	// Add to revision list
	const handleAddToRevision = async (questionId) => {
		if (revisionList.has(questionId)) {
			message.info('Already in revision list');
			return;
		}
		try {
			await api.post('/api/exams/revision', { questionId, priority: 2 });
			setRevisionList(prev => new Set([...prev, questionId]));
			message.success('Added to revision list');
		} catch {
			message.error('Failed to add to revision list');
		}
	};

	// Add to weak topics
	const handleAddToWeakTopic = async (topicId) => {
		if (weakTopics.has(topicId)) {
			message.info('Already marked as weak topic');
			return;
		}
		try {
			await api.post('/api/exams/weak-topics', { topicId });
			setWeakTopics(prev => new Set([...prev, topicId]));
			message.success('Marked as weak topic');
		} catch {
			message.error('Failed to mark as weak topic');
		}
	};

	// Auto-add wrong answers to mistake bank
	const addToMistakeBank = async (questionId, wrongOptionId, correctOptionId) => {
		try {
			await api.post('/api/exams/mistakes', {
				questionId,
				attemptId,
				wrongOptionId,
				correctOptionId
			});
		} catch {
			// Silent fail - don't interrupt user flow
		}
	};

	useEffect(() => {
		if (!attempt || attempt.status !== 'IN_PROGRESS' || (!attempt.deadlineAt && !attempt.exam?.timeLimitMinutes)) return undefined;
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, [attempt?.id, attempt?.status, attempt?.deadlineAt, attempt?.exam?.timeLimitMinutes]);

	const remainingSec = useMemo(() => {
		if (!attempt || attempt.status !== 'IN_PROGRESS') return null;
		let deadlineMs = attempt.deadlineAt ? new Date(attempt.deadlineAt).getTime() : null;
		if (!deadlineMs && attempt.exam?.timeLimitMinutes && attempt.startedAt) {
			deadlineMs = new Date(attempt.startedAt).getTime() + attempt.exam.timeLimitMinutes * 60 * 1000;
		}
		if (!deadlineMs || !Number.isFinite(deadlineMs)) return null;
		return Math.max(0, Math.floor((deadlineMs - (now + serverClockOffsetRef.current)) / 1000));
	}, [attempt?.id, attempt?.status, attempt?.deadlineAt, attempt?.startedAt, attempt?.exam?.timeLimitMinutes, now]);

	const totalTimeSec = attempt?.exam?.timeLimitMinutes ? attempt.exam.timeLimitMinutes * 60 : null;
	const timeProgress = totalTimeSec && remainingSec != null ? Math.round((remainingSec / totalTimeSec) * 100) : 100;

	async function completeMockOrShowResult(submittedAttempt) {
		const paramMockId = searchParams.get('mockExamId');
		const paramSession = searchParams.get('session');
		const fallbackAttempt = attemptRef.current || {};
		const resolvedMockId = paramMockId || submittedAttempt?.mockExamId || fallbackAttempt.mockExamId || null;
		const resolvedSession = Number(paramSession || submittedAttempt?.currentSession || fallbackAttempt.currentSession) || null;
		let breakStarted = false;
		let updatedMock = null;
		if (resolvedMockId && (resolvedSession === 1 || resolvedSession === 2)) {
			const score = submittedAttempt?.scorePercent ?? null;
			const completeRes = await api.post(`/api/exams/mock/${encodeURIComponent(resolvedMockId)}/complete-session`, {
				session: resolvedSession,
				score
			});
			if (completeRes.data?.serverTime) syncServerClock(completeRes.data.serverTime);
			updatedMock = completeRes.data?.mockExam || null;
			if (resolvedSession === 1 && updatedMock?.status === 'BREAK' && updatedMock?.session2ExamId) {
				const breakDeadlineMs = updatedMock.breakEndsAt
					? new Date(updatedMock.breakEndsAt).getTime()
					: Date.now() + (updatedMock.breakMinutes || 30) * 60 * 1000;
				breakExpiredRef.current = false;
				breakCompletionStartedRef.current = false;
				setBreakExpiresAt(breakDeadlineMs);
				setShowSession2Prompt(true);
				setMode('exam');
				setAttempt(prev => prev ? {
					...prev,
					status: submittedAttempt?.status || 'SUBMITTED',
					submittedAt: submittedAttempt?.submittedAt || new Date().toISOString(),
					mockExamStatus: 'BREAK',
					breakEndsAt: updatedMock.breakEndsAt || null,
					currentSession: 1,
					mockExamId: resolvedMockId
				} : prev);
				breakStarted = true;
			}
		}
		if (breakStarted) {
			setResultModalOpen(false);
			setResultAttempt(null);
			if (activePolicy?.monitorSessionBreaks === false) {
				try { await integrity.endSecureSession(); } catch { /* ignore */ }
				setIntegrityActive(false);
				setIntegritySecure(false);
			}
			return { breakStarted: true, mock: updatedMock };
		}
		try { await integrity.endSecureSession(); } catch { /* ignore */ }
		setIntegrityActive(false);
		setIntegritySecure(false);
		setShowInstructions(false);
		const pendingConstructed = (submittedAttempt?.answers || []).some(
			(a) => a?.question?.type === 'CONSTRUCTED_RESPONSE' && a.marksAwarded == null
		);
		const completedMultiSessionMock = Boolean(
			resolvedMockId
			&& updatedMock?.status === 'COMPLETED'
			&& updatedMock?.session2ExamId
		);
		setAttempt(prev => prev ? {
			...prev,
			...submittedAttempt,
			mockExamStatus: updatedMock?.status || prev.mockExamStatus || submittedAttempt?.mockExamStatus
		} : submittedAttempt);
		if (completedMultiSessionMock && !pendingConstructed) {
			setResultModalOpen(false);
			setResultAttempt(null);
			navigate(getWholeExamResultsPath(resolvedMockId), { replace: true });
			return { redirected: true, mock: updatedMock };
		}
		setResultAttempt(submittedAttempt);
		setResultModalOpen(true);
		return { breakStarted: false, redirected: false, mock: updatedMock };
	}

	async function handleViolationAction(action, nextResult) {
		const current = attemptRef.current || {};
		// Integrity action occurred while the candidate was on the scheduled break.
		if (current.mockExamStatus === 'BREAK' && isMockExam && mockExamId) {
			breakCompletionStartedRef.current = true;
			try {
				await api.post(`/api/exams/mock/${mockExamId}/complete-session`, { session: 2, score: 0 });
			} catch { /* server reconciles an expired break */ }
			setShowSession2Prompt(false);
			try { await integrity.endSecureSession(); } catch { /* ignore */ }
			setIntegrityActive(false);
			setIntegritySecure(false);
			message.warning('The examination has been closed following repeated integrity violations. Session 2 is scored as 0%.');
			navigate(window.location.pathname.startsWith('/student/') ? '/student/mock-exams' : -1);
			return;
		}
		if (action === 'TERMINATION' && isMockExam && mockExamId) {
			try { await api.post(`/api/exams/mock/${mockExamId}/cancel`); } catch { /* ignore */ }
			setShowInstructions(false);
			setResultAttempt(nextResult);
			setResultModalOpen(true);
			try { await integrity.endSecureSession(); } catch { /* ignore */ }
			setIntegrityActive(false);
			setIntegritySecure(false);
			return;
		}
		try {
			await completeMockOrShowResult(nextResult);
		} catch {
			setShowInstructions(false);
			setAttempt(prev => prev ? { ...prev, ...nextResult } : nextResult);
			setResultAttempt(nextResult);
			setResultModalOpen(true);
			try { await integrity.endSecureSession(); } catch { /* ignore */ }
			setIntegrityActive(false);
			setIntegritySecure(false);
		}
	}

	useEffect(() => {
		if (remainingSec !== 0 || attempt?.status !== 'IN_PROGRESS' || submitRef.current) return undefined;
		let cancelled = false;
		(async () => {
			if (Object.values(answerSaveStatesRef.current).some(state => state === 'error')) {
				const reconciled = await reconcileServerFinalizedAttempt();
				if (reconciled) return;
			}
			const submitted = await performSubmission({ automatic: true });
			if (!cancelled && !submitted && attemptRef.current?.status === 'IN_PROGRESS') {
				autoSubmitRetryTimerRef.current = setTimeout(() => {
					setAutoSubmitRetryKey(key => key + 1);
				}, 4000);
			}
		})();
		return () => {
			cancelled = true;
			if (autoSubmitRetryTimerRef.current) {
				clearTimeout(autoSubmitRetryTimerRef.current);
				autoSubmitRetryTimerRef.current = null;
			}
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [remainingSec, attempt?.status, attemptId, autoSubmitRetryKey]);

	const courseName = attempt?.courseName || attempt?.exam?.name || 'Exam';
	const examLevel = attempt?.exam?.level || mockExamData?.course?.level || null;
	const timeUp = remainingSec !== null && remainingSec <= 0;
	const isSubmitted = isTerminalAttemptStatus(attempt?.status);
	const hasConstructedPending = (attempt?.answers || []).some(
		(a) => a?.question?.type === 'CONSTRUCTED_RESPONSE' && a.marksAwarded == null
	);

	// Keep all hooks before any early return (answers may be empty when attempt is null)
	const answers = attempt?.answers ?? [];
	const questions = useMemo(() => answers.map(a => a.question).filter(Boolean), [answers]);
	const hasQuestions = questions.length > 0;
	const totalQuestions = questions.length;
	const activeSessionNumber = Number(mockSession) || Number(attempt?.currentSession) || 1;
	const sessionStartNumber = useMemo(
		() => (isMockExam ? getMockSessionStartNumber(mockExamData, activeSessionNumber) : 1),
		[isMockExam, mockExamData, activeSessionNumber]
	);

	const buildGroups = useCallback((ans) => {
		const out = [];
		let i = 0;
		let vignetteGroupNumber = 0;
		while (i < ans.length) {
			const a = ans[i];
			const pid = a?.question?.parentId;
			if (pid && a?.question?.parent) {
				vignetteGroupNumber += 1;
				const group = {
					type: 'vignette',
					vignetteText: a.question.parent.vignetteText || '',
					answers: [],
					vignetteGroupNumber
				};
				while (i < ans.length && ans[i]?.question?.parentId === pid) {
					group.answers.push(ans[i]);
					i++;
				}
				out.push(group);
			} else {
				out.push({ type: 'single', vignetteText: null, answers: [ans[i]] });
				i++;
			}
		}
		return out;
	}, []);

	const groups = useMemo(() => buildGroups(answers), [buildGroups, answers]);

	// Paginate by groups (never split a vignette group)
	// IMPORTANT: Each vignette/case-study bundle must occupy its OWN page.
	// This matches CFA-style layout and prevents mixing vignette bundles with unrelated questions.
	const { pageGroups, totalPages, pageStart: pageStartAnswerIndex, allPages } = useMemo(() => {
		let count = 0;
		const pages = [];
		let current = [];
		const flush = () => {
			if (current.length > 0) pages.push(current);
			current = [];
			count = 0;
		};

		for (const g of groups) {
			const n = g.answers.length;
			if (g.type === 'vignette') {
				// Vignette bundles always on their own page
				flush();
				pages.push([g]);
				continue;
			}
			// Singles packed by QUESTIONS_PER_PAGE
			if (count + n > QUESTIONS_PER_PAGE && current.length > 0) {
				flush();
			}
			current.push(g);
			count += n;
		}
		flush();

		const total = Math.max(1, pages.length);
		let start = 0;
		for (let p = 0; p < currentPage && p < pages.length; p++) {
			start += pages[p].reduce((s, gr) => s + gr.answers.length, 0);
		}
		return {
			pageGroups: pages[currentPage] || [],
			totalPages: total,
			pageStart: start,
			allPages: pages
		};
	}, [groups, currentPage]);

	const flatPageItems = useMemo(() => {
		const items = [];
		let idx = pageStartAnswerIndex;
		for (const group of pageGroups) {
			const isVignetteGroup = group.type === 'vignette';
			for (let subIdx = 0; subIdx < group.answers.length; subIdx++) {
				const ans = group.answers[subIdx];
				items.push({
					ans,
					q: ans?.question,
					globalIdx: idx,
					questionNumber: sessionStartNumber + idx,
					subIdx,
					groupType: group.type,
					vignetteGroupNumber: isVignetteGroup ? group.vignetteGroupNumber : null,
					showVignette: isVignetteGroup && subIdx === 0,
					vignetteText: group.vignetteText
				});
				idx++;
			}
		}
		return items;
	}, [pageGroups, pageStartAnswerIndex, sessionStartNumber]);

	const pageStart = pageStartAnswerIndex;
	const pageEnd = pageStartAnswerIndex + flatPageItems.length;

	// Build navigation items: each group (vignette = 1 item, single = 1 item) gets one pill
	// Also map each group to its page index
	const navItems = useMemo(() => {
		// Build group-to-page mapping from allPages
		const groupPageMap = new Map(); // group ref -> page index
		for (let pIdx = 0; pIdx < allPages.length; pIdx++) {
			for (const g of allPages[pIdx]) {
				groupPageMap.set(g, pIdx);
			}
		}

		const items = [];
		let ansIdx = 0;
		for (const g of groups) {
			const groupAnswers = g.answers;
			const isAnswered = groupAnswers.every(a => isAnswerConfirmed(a));
			const questionStart = sessionStartNumber + ansIdx;
			const questionEnd = questionStart + groupAnswers.length - 1;
			items.push({
				type: g.type,
				label: formatQuestionRange(questionStart, questionEnd),
				questionStart,
				questionEnd,
				answerStartIdx: ansIdx,
				answerCount: groupAnswers.length,
				isAnswered,
				vignetteGroupNumber: g.vignetteGroupNumber,
				pageIdx: groupPageMap.get(g) ?? 0
			});
			ansIdx += groupAnswers.length;
		}
		return items;
	}, [groups, allPages, isAnswerConfirmed, sessionStartNumber]);

	// Total display items (vignettes count as 1, singles count as 1)
	const displayTotalItems = navItems.length;

	// Answered count based on nav items (each vignette/single = 1 if all sub-Qs answered)
	const answeredNavCount = useMemo(() => navItems.filter(n => n.isAnswered).length, [navItems]);

	// Scroll to top when page changes
	useEffect(() => {
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}, [currentPage]);

	const scorePct = Math.round(attempt?.scorePercent ?? 0);
	const passed = scorePct >= 70;
	const answeredCount = useMemo(() => answers.filter(a => isAnswerConfirmed(a)).length, [answers, isAnswerConfirmed]);
	const unansweredCount = Math.max(0, totalQuestions - answeredCount);

	const handleBeginExam = async () => {
		if (beginLoading) return;
		setBeginError('');
		if (!securePolicyEnabled) {
			setShowInstructions(false);
			window.scrollTo({ top: 0, behavior: 'smooth' });
			return;
		}
		setBeginLoading(true);
		try {
			if (activePolicy?.requireFullscreen) {
				const fullscreenOk = await integrity.requestFullscreen();
				if (!fullscreenOk && integrity.fullscreenSupported) {
					setBeginError('Full-screen mode is required for this examination. Allow full-screen access in your browser and try again.');
					setBeginLoading(false);
					return;
				}
			}
			const result = await integrity.startSecureSession({
				mode: 'exam',
				session: mockSession || attempt?.currentSession || 1
			});
			if (result?.blocked) {
				if (result?.code === 'ATTEMPT_EXPIRED' || result?.code === 'ATTEMPT_NOT_ACTIVE') {
					setShowInstructions(false);
					try {
						const res = await api.get(`/api/exams/attempts/${attemptId}`);
						if (res.data?.attempt) {
							setAttempt(res.data.attempt);
							if (isTerminalAttemptStatus(res.data.attempt.status)) {
								await completeMockOrShowResult(res.data.attempt);
							}
						}
					} catch { /* attempt state will be reconciled on the next load */ }
				} else if (result?.error && result.code !== 'DUPLICATE_ATTEMPT') {
					setBeginError(result.error);
				}
				setBeginLoading(false);
				return;
			}
			if (result?.secure === false) {
				setIntegrityActive(false);
				setIntegritySecure(false);
				setShowInstructions(false);
				window.scrollTo({ top: 0, behavior: 'smooth' });
				return;
			}
			if (result?.attempt) {
				setAttempt(prev => prev ? {
					...prev,
					deadlineAt: result.attempt.deadlineAt || prev.deadlineAt,
					secureMode: true,
					integrity: result.integrity || prev.integrity,
					integrityPolicy: result.policy || prev.integrityPolicy
				} : prev);
			}
			try {
				const fresh = await api.get(`/api/exams/attempts/${attemptId}?secure=1`);
				if (fresh.data?.attempt) {
					setAttempt(fresh.data.attempt);
					syncServerClock(fresh.data.attempt.serverTime);
				}
			} catch { /* keep previously loaded attempt if refresh fails */ }
			setIntegritySecure(true);
			setIntegrityActive(true);
			setShowInstructions(false);
			window.scrollTo({ top: 0, behavior: 'smooth' });
		} catch (e) {
			setBeginError(e?.response?.data?.error || 'Unable to start the secure examination. Please try again.');
		} finally {
			setBeginLoading(false);
		}
	};

	const handleProceedToSession2 = async () => {
		if (breakProceeding) return;
		setBreakProceeding(true);
		try {
			const { data } = await api.post(`/api/exams/mock/${mockExamId}/start-session`, { session: 2 });
			setShowSession2Prompt(false);
			navigate(`/student/exam/${data.attempt.id}?mode=mock&mockExamId=${mockExamId}&session=2`);
		} catch (err) {
			const errMsg = err.response?.data?.error || 'Failed to start Session 2';
			message.error(errMsg);
			if (err.response?.data?.code === 'BREAK_EXPIRED') {
				setShowSession2Prompt(false);
				try { await integrity.endSecureSession(); } catch { /* ignore */ }
				setIntegrityActive(false);
				setIntegritySecure(false);
				navigate(window.location.pathname.startsWith('/student/') ? '/student/mock-exams' : -1);
			}
		} finally {
			setBreakProceeding(false);
		}
	};

	const handleWarningReturn = async () => {
		if (warningReturning) return;
		setWarningReturning(true);
		try {
			await integrity.acknowledgeWarning();
		} finally {
			setWarningReturning(false);
		}
	};

	const handleEmergencyExit = async () => {
		if (integrity.isFullscreen) {
			await integrity.exitFullscreen();
		}
	};

	const integrityWarningModal = (
		<ExamIntegrityWarningModal
			warning={integrity.warning}
			onReturn={handleWarningReturn}
			returning={warningReturning}
			fullscreenError={integrity.fullscreenError}
		/>
	);

	if (!attempt && loadError) {
		return (
			<SecureExamLayout active={isMockExam || examModeRoute}>
				<div className="min-h-screen flex items-center justify-center px-4">
					<div className="max-w-lg w-full rounded-2xl border border-red-200 bg-white p-6 text-center shadow-lg">
						<AlertCircle className="mx-auto h-10 w-10 text-red-600" aria-hidden="true" />
						<Typography.Title level={4} className="!mt-3 !mb-2" style={{ color: '#102540' }}>
							Unable to load examination
						</Typography.Title>
						<Typography.Paragraph type="secondary" className="!mb-5">
							{loadError}
						</Typography.Paragraph>
						<Space wrap className="justify-center">
							<Button
								type="primary"
								icon={<RefreshCw className="h-4 w-4" />}
								onClick={() => {
									setLoadError('');
									setLoadRetryKey(key => key + 1);
								}}
							>
								Retry
							</Button>
							<Button onClick={() => navigate(isMockExam ? '/student/mock-exams' : '/student/exams')}>
								Back to Exams
							</Button>
						</Space>
					</div>
				</div>
			</SecureExamLayout>
		);
	}

	if (!attempt) {
		return (
			<SecureExamLayout active={isMockExam || examModeRoute}>
				<div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading examination">
					<motion.div
						animate={{ rotate: 360 }}
						transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
						className="w-12 h-12 rounded-full border-4 border-[#102540] border-t-transparent"
					/>
				</div>
			</SecureExamLayout>
		);
	}

	// Dedicated secure scheduled break between mock exam sessions
	if (showSession2Prompt) {
		return (
			<SecureExamLayout active={securePolicyEnabled}>
				<ExamBreakScreen
					mock={{
						...(mockExamData || {}),
						breakdown: instructionsData?.breakdown || [],
						hierarchy: instructionsHierarchy
					}}
					level={mockExamData?.course?.level || examLevel || attempt?.exam?.level || 'LEVEL1'}
					courseName={courseName}
					breakEndsAt={breakExpiresAt}
					serverOffsetMs={serverClockOffsetRef.current}
					allowEarlySession2={activePolicy?.allowEarlySession2 !== false}
					monitoring={Boolean(securePolicyEnabled && activePolicy?.monitorSessionBreaks !== false)}
					isFullscreen={integrity.isFullscreen}
					requireFullscreen={Boolean(activePolicy?.requireFullscreen)}
					onRestoreFullscreen={() => integrity.requestFullscreen()}
					onProceed={handleProceedToSession2}
					proceeding={breakProceeding}
				/>
				{integrityWarningModal}
			</SecureExamLayout>
		);
	}

	// Examination briefing / secure exam instructions screen
	if (showInstructions && examModeRoute && attempt.status === 'IN_PROGRESS') {
		return (
			<SecureExamLayout active={securePolicyEnabled}>
				<ExamInstructions
					attempt={attempt}
					mock={mockExamData}
					level={mockExamData?.course?.level || examLevel || 'LEVEL1'}
					currentSession={mockSession || attempt?.currentSession || 1}
					courseName={courseName}
					breakdown={instructionsData?.breakdown || []}
					hierarchy={instructionsHierarchy}
					policy={activePolicy}
					fullscreenSupported={integrity.fullscreenSupported}
					beginLoading={beginLoading}
					beginError={beginError}
					onBegin={handleBeginExam}
				/>
				{integrityWarningModal}
			</SecureExamLayout>
		);
	}

	const onSelectOption = async (questionId, optionId) => {
		const nextSequence = (answerSaveSeqRef.current.get(questionId) || 0) + 1;
		answerSaveSeqRef.current.set(questionId, nextSequence);
		setAnswerSaveState(questionId, 'saving');
		setAttempt(prev => {
			if (!prev) return prev;
			const updatedAnswers = (prev.answers || []).map(a =>
				a.questionId === questionId ? { ...a, selectedOptionId: optionId } : a
			);
			return { ...prev, answers: updatedAnswers };
		});

		let savePromise;
		savePromise = (async () => {
			try {
				const res = await api.post(`/api/exams/attempts/${attemptId}/answers`, {
					questionId,
					selectedOptionId: optionId
				});
				if (answerSaveSeqRef.current.get(questionId) !== nextSequence) return false;
				const savedAnswer = res.data?.answer;
				setAttempt(prev => {
					if (!prev) return prev;
					return {
						...prev,
						answers: (prev.answers || []).map(a =>
							a.questionId === questionId ? { ...a, ...(savedAnswer || { selectedOptionId: optionId }) } : a
						)
					};
				});
				setAnswerSaveState(questionId, 'saved');

				if (mode === 'practice') {
					setReviewedQuestions(prev => new Set([...prev, questionId]));
					const question = answers.find(a => a.questionId === questionId)?.question;
					const correctOption = question?.options?.find(o => o.isCorrect);
					if (savedAnswer?.isCorrect === false && correctOption) {
						addToMistakeBank(questionId, optionId, correctOption.id);
					}
				}
				return true;
			} catch (err) {
				if (answerSaveSeqRef.current.get(questionId) !== nextSequence) return false;
				setAnswerSaveState(questionId, 'error');
				const detail = err?.response?.data?.error;
				message.error(typeof detail === 'string' ? detail : 'Failed to save answer. Your selection is kept locally; retry or check your connection.');
				return false;
			} finally {
				if (answerSavePromisesRef.current.get(questionId) === savePromise) {
					answerSavePromisesRef.current.delete(questionId);
				}
			}
		})();
		answerSavePromisesRef.current.set(questionId, savePromise);
		return savePromise;
	};

	const onSaveTextAnswer = async (questionId, text) => {
		const nextSequence = (answerSaveSeqRef.current.get(questionId) || 0) + 1;
		answerSaveSeqRef.current.set(questionId, nextSequence);
		setAnswerSaveState(questionId, 'saving');
		setAttempt(prev => {
			if (!prev) return prev;
			const updatedAnswers = (prev.answers || []).map(a =>
				a.questionId === questionId ? { ...a, textAnswer: text ?? '' } : a
			);
			return { ...prev, answers: updatedAnswers };
		});
		let savePromise;
		savePromise = (async () => {
			try {
				const res = await api.post(`/api/exams/attempts/${attemptId}/answers`, {
					questionId,
					textAnswer: text ?? ''
				});
				if (answerSaveSeqRef.current.get(questionId) !== nextSequence) return false;
				const savedAnswer = res.data?.answer;
				setAttempt(prev => {
					if (!prev) return prev;
					return {
						...prev,
						answers: (prev.answers || []).map(a =>
							a.questionId === questionId ? { ...a, ...(savedAnswer || { textAnswer: text ?? '' }) } : a
						)
					};
				});
				setAnswerSaveState(questionId, 'saved');
				return true;
			} catch (err) {
				if (answerSaveSeqRef.current.get(questionId) !== nextSequence) return false;
				setAnswerSaveState(questionId, 'error');
				const detail = err?.response?.data?.error;
				message.error(typeof detail === 'string' ? detail : 'Failed to save answer. Your draft is kept locally; retry before submitting.');
				return false;
			} finally {
				if (answerSavePromisesRef.current.get(questionId) === savePromise) {
					answerSavePromisesRef.current.delete(questionId);
				}
			}
		})();
		answerSavePromisesRef.current.set(questionId, savePromise);
		return savePromise;
	};

	const retryAnswerSave = (question, answer) => {
		if (!question || !answer) return;
		if (question.type === 'CONSTRUCTED_RESPONSE') {
			const draft = constructedDrafts[question.id];
			const text = draft !== undefined ? draft : (answer.textAnswer ?? '');
			return onSaveTextAnswer(question.id, text);
		}
		if (answer.selectedOptionId) {
			return onSelectOption(question.id, answer.selectedOptionId);
		}
	};

	const scrollToQuestion = (globalIdx) => {
		const scrollTarget = () => {
			const ref = questionRefs.current[globalIdx];
			if (!ref) return;
			const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--milven-global-header-height')) || 64;
			const toolbarHeight = document.querySelector('.exam-toolbar')?.getBoundingClientRect().height || 0;
			const top = ref.getBoundingClientRect().top + window.scrollY - headerHeight - toolbarHeight - 12;
			window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
		};
		const targetPage = Math.floor(globalIdx / QUESTIONS_PER_PAGE);
		if (targetPage !== currentPage) {
			setCurrentPage(targetPage);
			setTimeout(scrollTarget, 100);
		} else {
			scrollTarget();
		}
	};

	// Ensure any in-progress constructed responses are saved before final submit
	const saveAllConstructedDrafts = async () => {
		const toSave = [];
		for (const a of answers) {
			const q = a?.question;
			if (q?.type !== 'CONSTRUCTED_RESPONSE') continue;
			const draft = constructedDrafts[q.id];
			if (typeof draft === 'string') {
				const current = a?.textAnswer ?? '';
				if (draft !== current) {
					toSave.push(onSaveTextAnswer(q.id, draft));
				}
			}
		}
		if (toSave.length > 0) {
			const results = await Promise.all(toSave);
			if (!results.every(Boolean)) return false;
		}
		return true;
	};

	const waitForPendingAnswerSaves = async (timeoutMs = 15000) => {
		const pending = [...answerSavePromisesRef.current.values()];
		if (!pending.length) return true;
		let timeoutId = null;
		try {
			return await Promise.race([
				Promise.allSettled(pending).then(() => true),
				new Promise(resolve => {
					timeoutId = setTimeout(() => resolve(false), timeoutMs);
				})
			]);
		} finally {
			if (timeoutId) clearTimeout(timeoutId);
		}
	};

	const reconcileServerFinalizedAttempt = async () => {
		try {
			const res = await api.get(`/api/exams/attempts/${attemptId}`);
			const latest = res.data?.attempt;
			if (latest && latest.status !== 'IN_PROGRESS') {
				await completeMockOrShowResult(latest);
				return true;
			}
		} catch { /* leave submit retry available */ }
		return false;
	};

	const submit = async ({ automatic = false } = {}) => {
		if (submitRef.current) return false;
		submitRef.current = true;
		if (!automatic) setSubmitting(true);
		try {
			// Make sure any unsaved constructed answers are persisted first
			const draftsSaved = await saveAllConstructedDrafts();
			if (!draftsSaved) {
				if (automatic) {
					const reconciled = await reconcileServerFinalizedAttempt();
					if (reconciled) return true;
				}
				message.error(automatic
					? 'Time is up, but some answers could not be saved. The examination will retry submission.'
					: 'Some answers could not be saved. Retry them before submitting.');
				submitRef.current = false;
				return false;
			}

			if (answerSavePromisesRef.current.size > 0) {
				if (!automatic) message.info('Waiting for answers to finish saving...');
				const settled = await waitForPendingAnswerSaves();
				if (!settled) {
					if (automatic) {
						const reconciled = await reconcileServerFinalizedAttempt();
						if (reconciled) return true;
					}
					message.error(automatic
						? 'Time is up, but some answers are still saving. The examination will retry submission.'
						: 'Some answers are still saving. Check your connection and retry submission.');
					submitRef.current = false;
					return false;
				}
			}

			if (Object.values(answerSaveStatesRef.current).some(state => state === 'error')) {
				if (automatic) {
					const reconciled = await reconcileServerFinalizedAttempt();
					if (reconciled) return true;
				}
				message.error(automatic
					? 'Time is up, but some answers failed to save. The examination will retry submission.'
					: 'Some answers failed to save. Retry them before submitting.');
				submitRef.current = false;
				return false;
			}

			const submitRes = await api.post(`/api/exams/attempts/${attemptId}/submit`);
			let submittedAttempt = submitRes?.data?.attempt || null;
			try {
				const res = await api.get(`/api/exams/attempts/${attemptId}`);
				if (res.data?.attempt) submittedAttempt = res.data.attempt;
			} catch {
				// The submit response is sufficient to continue finalisation.
				submittedAttempt = submittedAttempt
					? { ...(attemptRef.current || {}), ...submittedAttempt }
					: submittedAttempt;
			}
			if (!submittedAttempt?.id) throw new Error('Submission response missing attempt');
			await completeMockOrShowResult(submittedAttempt);
			return true;
		} catch (err) {
			const detail = err?.response?.data?.error;
			message.error(typeof detail === 'string'
				? detail
				: 'Unable to submit the examination. Your answers remain saved; please retry submission.');
			submitRef.current = false;
			return false;
		} finally {
			if (!automatic) setSubmitting(false);
		}
	};

	const performSubmission = async ({ automatic = false } = {}) => {
		if (submitRef.current) return false;
		return submit({ automatic });
	};

	const openSubmitConfirmation = () => {
		if (submitRef.current || submitting || timeUp) return;
		if (typeof document !== 'undefined') {
			const activeFullscreenElement = document.fullscreenElement || document.webkitFullscreenElement || null;
			submitPortalContainerRef.current = getExamPortalContainer(activeFullscreenElement);
		}
		setSubmitConfirmOpen(true);
	};

	const confirmSubmit = () => {
		setSubmitConfirmOpen(false);
		submit();
	};

	const closeResultModal = () => {
		setResultModalOpen(false);
		setResultAttempt(null);
	};

	const openAnswersDrawer = () => {
		setAnswersDrawerAttempt(resultAttempt);
		closeResultModal();
		setAnswersDrawerOpen(true);
	};

	const closeAnswersDrawer = () => {
		setAnswersDrawerOpen(false);
		setAnswersDrawerAttempt(null);
	};

	const getTimerColor = () => {
		if (remainingSec == null) return '#102540';
		if (remainingSec <= 60) return '#ef4444';
		if (remainingSec <= 300) return '#f59e0b';
		return '#10b981';
	};

	return (
		<SecureExamLayout active={secureLayoutActive}>
		<div className="exam-workspace min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40">
			{/* Sticky Header */}
			{!isSubmitted && (
				<div
					className="exam-toolbar sticky backdrop-blur-xl"
					style={{
						top: 'var(--milven-global-header-height, 64px)',
						background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 40%, #234567 100%)',
						boxShadow: '0 2px 12px rgba(16, 37, 64, 0.2)'
					}}
				>
					{/* First row: exam identity and compact timer */}
					<div className="exam-toolbar-top border-b border-white/10">
						<div className="exam-toolbar-row">
							<div className="exam-toolbar-identity">
								<div className="exam-toolbar-icon bg-gradient-to-br from-cyan-400 to-blue-500">
									<BookOutlined className="text-white text-base" />
								</div>
								<div className="min-w-0">
									<div className="flex items-center gap-1.5 leading-none">
										<span className="exam-toolbar-label">
											{mode === 'practice' ? 'Practice Mode' : mode === 'exam' ? 'Exam Mode' : 'Exam In Progress'}
										</span>
										{mode && (
											<Tag
												className="exam-toolbar-mode-tag border-0 rounded-full"
												style={{
													background: mode === 'practice' ? 'rgba(34, 197, 94, 0.3)' : 'rgba(59, 130, 246, 0.3)',
													color: 'white'
												}}
											>
												{mode === 'practice' ? <EyeOutlined className="mr-1" /> : <LockOutlined className="mr-1" />}
												{mode === 'practice' ? 'Learn' : 'Test'}
											</Tag>
										)}
									</div>
									<Typography.Title level={5} className="exam-toolbar-title">
										{courseName}
									</Typography.Title>
								</div>
							</div>

							{remainingSec != null && (
								<motion.div
									className="exam-toolbar-timer flex items-center gap-2 rounded-lg"
									style={{ background: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(10px)' }}
									animate={remainingSec <= 60 ? { scale: [1, 1.02, 1] } : {}}
									transition={{ repeat: remainingSec <= 60 ? Infinity : 0, duration: 0.5 }}
								>
									<Progress
										type="circle"
										percent={timeProgress}
										size={28}
										strokeColor={getTimerColor()}
										trailColor="rgba(255,255,255,0.2)"
										format={() => <ClockCircleOutlined style={{ color: getTimerColor(), fontSize: 14 }} />}
									/>
									<div className="leading-none">
										<span className="block text-[10px] leading-[1.15] text-white/60">Time Left</span>
										<span className="block font-mono text-base font-bold leading-tight" style={{ color: getTimerColor() }}>
											{formatRemaining(remainingSec)}
										</span>
									</div>
								</motion.div>
							)}
						</div>
					</div>

					{/* Second row: item navigation and exam actions */}
					<div className="exam-toolbar-nav">
						<div className="exam-toolbar-nav-row">
							<div className="exam-toolbar-pills thin-scrollbar">
								<div className="exam-toolbar-pills-row">
									<span className="exam-toolbar-pills-label hidden sm:inline">
										{navItems.some(n => n.type === 'vignette') ? 'Item Sets:' : 'Questions:'}
									</span>
									{navItems.map((nav, i) => {
										const isCurrent = nav.pageIdx === currentPage;
										const navLabel = nav.type === 'vignette'
											? (nav.questionStart === nav.questionEnd ? `Question ${nav.questionStart}` : `Questions ${nav.questionStart}\u2013${nav.questionEnd}`)
											: `Question ${nav.questionStart}`;
										return (
											<Tooltip key={i} title={`${navLabel}${nav.isAnswered ? ' (Answered)' : ' (Not answered)'}`}>
												<motion.button
													type="button"
													whileHover={{ scale: 1.06 }}
													whileTap={{ scale: 0.95 }}
													onClick={() => setCurrentPage(nav.pageIdx)}
													aria-label={`${navLabel}${nav.isAnswered ? ', answered' : ', not answered'}`}
													className={`
														inline-flex min-w-9 h-9 items-center justify-center rounded-lg px-2 text-xs font-semibold leading-none transition-all
														${nav.isAnswered
															? 'bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-sm'
															: isCurrent
																? 'bg-white/20 text-white ring-2 ring-cyan-400'
																: 'bg-white/10 text-white/70 hover:bg-white/20'
														}
													`}
												>
													{nav.label}
												</motion.button>
											</Tooltip>
										);
									})}
								</div>
							</div>

							<div className="exam-toolbar-actions">
								<div className="exam-toolbar-answered flex items-center gap-1.5 rounded-full bg-white/10 text-white/80 text-xs">
									<CheckCircleOutlined className="text-emerald-400 text-xs" />
									<span>{answeredNavCount}/{displayTotalItems}</span>
								</div>

								{secureLayoutActive && (
									<span
										className={`exam-integrity-status-pill${integrity.flagged || (integrity.warningCount > 0 && integrity.warningCount >= integrity.maxWarnings) ? ' is-flagged' : ''}`}
										title={`Examination integrity warnings: ${integrity.warningCount} of ${integrity.maxWarnings}`}
										aria-label={`Integrity warnings ${integrity.warningCount} of ${integrity.maxWarnings}`}
									>
										<ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" />
										<span>{integrity.warningCount}/{integrity.maxWarnings}</span>
									</span>
								)}

								{secureLayoutActive && (
									<button
										type="button"
										className="exam-emergency-exit-btn"
										onClick={handleEmergencyExit}
										aria-label="Emergency exit full-screen mode"
										title="Emergency exit full-screen mode"
									>
										<LogOut size={14} strokeWidth={1.9} aria-hidden="true" />
										<span className="hidden sm:inline">Emergency Exit</span>
									</button>
								)}

								<Tooltip title="Calculator">
									<motion.button
										type="button"
										aria-label="Calculator"
										whileHover={{ scale: 1.05 }}
										whileTap={{ scale: 0.95 }}
										onClick={() => setShowCalc(!showCalc)}
										className={`
											exam-toolbar-icon-btn flex items-center justify-center transition-all
											${showCalc
												? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm'
												: 'bg-white/10 text-white hover:bg-white/20'
											}
										`}
									>
										<CalculatorOutlined className="text-base" />
									</motion.button>
								</Tooltip>

								<button
									type="button"
									onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
									disabled={currentPage <= 0}
									aria-label="Previous"
									className="exam-nav-btn"
								>
									<LeftOutlined />
									<span className="hidden sm:inline">Previous</span>
									<span className="sm:hidden">Prev</span>
								</button>
								<button
									type="button"
									onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
									disabled={currentPage >= totalPages - 1}
									aria-label="Next"
									className="exam-nav-btn"
								>
									<span>Next</span>
									<RightOutlined />
								</button>

								<motion.button
									type="button"
									whileHover={{ scale: 1.03 }}
									whileTap={{ scale: 0.97 }}
									onClick={openSubmitConfirmation}
									disabled={timeUp || submitting}
									aria-label={timeUp ? "Time's up" : 'Submit Exam'}
									className={`
										exam-submit-btn flex items-center gap-1.5 font-semibold transition-all
										${timeUp || submitting
											? 'bg-gray-400 text-white cursor-not-allowed'
											: 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white shadow-sm hover:shadow-md'
										}
									`}
								>
									<SendOutlined />
									<span className="hidden sm:inline">{timeUp ? "Time's up" : submitting ? 'Submitting...' : 'Submit Exam'}</span>
									<span className="sm:hidden">{timeUp ? "Time's up" : submitting ? 'Submitting...' : 'Submit'}</span>
								</motion.button>

								<AnimatePresence>
									{showCalc && <ScientificCalculator visible={showCalc} onClose={() => setShowCalc(false)} />}
								</AnimatePresence>
							</div>
						</div>
					</div>

					{/* Progress Bar */}
					<div className="exam-toolbar-progress">
						<motion.div
							className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-400"
							initial={{ width: 0 }}
							animate={{ width: `${(answeredCount / totalQuestions) * 100}%` }}
							transition={{ duration: 0.3 }}
						/>
					</div>
				</div>
			)}

			{integrity.technicalNotice && (
				<div className="exam-integrity-technical-banner" role="status" aria-live="polite">
					<WifiOff size={16} aria-hidden="true" />
					<span>{integrity.technicalNotice}</span>
				</div>
			)}

			{/* Main Content */}
			<div className={`${secureLayoutActive ? 'max-w-none' : 'max-w-6xl'} mx-auto px-2.5 pb-4 pt-2 sm:px-3 sm:pt-2.5`}>
				{isSubmitted ? (
					hasConstructedPending ? (
						<motion.div
							initial={{ opacity: 0, y: 20 }}
							animate={{ opacity: 1, y: 0 }}
							className="max-w-lg mx-auto"
						>
							<Card
								className="overflow-hidden border-0 shadow-2xl"
								style={{ borderRadius: 24 }}
								styles={{ body: { padding: 0 } }}
							>
								<div
									className="p-8 text-center"
									style={{ background: 'linear-gradient(135deg, #1e40af 0%, #3b82f6 50%, #60a5fa 100%)' }}
								>
									<motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.2 }}>
										<TrophyOutlined className="text-6xl text-white/90 mb-4" />
									</motion.div>
									<Typography.Title level={2} className="!text-white !mb-2">
										Responses submitted
									</Typography.Title>
									<Typography.Paragraph className="!text-white/90 !mb-0 text-base" style={{ maxWidth: 360, margin: '0 auto' }}>
										Your responses have been submitted for marking. You will be notified when the admin is done marking.
									</Typography.Paragraph>
								</div>
								<div className="p-6 bg-white">
									<Space direction="vertical" size={12} className="w-full">
										<Button
											size="large"
											block
											onClick={() => navigate(window.location.pathname.startsWith('/student/') ? '/student' : -1)}
											className="h-12 rounded-xl font-semibold"
										>
											Back to Dashboard
										</Button>
									</Space>
								</div>
							</Card>
						</motion.div>
					) : (
						<motion.div
							initial={{ opacity: 0, y: 20 }}
							animate={{ opacity: 1, y: 0 }}
							className="max-w-lg mx-auto"
						>
							<Card
								className="overflow-hidden border-0 shadow-2xl"
								style={{ borderRadius: 24 }}
								styles={{ body: { padding: 0 } }}
							>
								<div
									className="p-8 text-center"
									style={{
										background: passed
											? 'linear-gradient(135deg, #059669 0%, #10b981 50%, #34d399 100%)'
											: 'linear-gradient(135deg, #dc2626 0%, #ef4444 50%, #f87171 100%)'
									}}
								>
									<motion.div
										initial={{ scale: 0 }}
										animate={{ scale: 1 }}
										transition={{ type: 'spring', delay: 0.2 }}
									>
										<TrophyOutlined className="text-6xl text-white/90 mb-4" />
									</motion.div>
									<Typography.Title level={2} className="!text-white !mb-2">
										Exam Complete!
									</Typography.Title>
									<Typography.Text className="text-white/80 text-lg">
										Your final score
									</Typography.Text>
									<motion.div
										initial={{ scale: 0.5, opacity: 0 }}
										animate={{ scale: 1, opacity: 1 }}
										transition={{ delay: 0.3, type: 'spring' }}
									>
										<Typography.Title level={1} className="!text-white !text-7xl !my-4 font-bold">
											{scorePct}%
										</Typography.Title>
									</motion.div>
									<Tag
										className="text-lg px-4 py-1 border-0"
										style={{
											background: 'rgba(255,255,255,0.2)',
											color: 'white',
											borderRadius: 20
										}}
									>
										{passed ? '🎉 Congratulations! You Passed!' : '📚 Keep Practicing!'}
									</Tag>
								</div>
								<div className="p-6 bg-white">
									<Space direction="vertical" size={12} className="w-full">
										<Button
											type="primary"
											size="large"
											block
											onClick={() => { setAnswersDrawerAttempt(attempt); setAnswersDrawerOpen(true); }}
											className="h-12 rounded-xl font-semibold"
											style={{ background: '#102540' }}
										>
											View Correct Answers
										</Button>
										<Button
											size="large"
											block
											onClick={() => navigate(window.location.pathname.startsWith('/student/') ? '/student' : -1)}
											className="h-12 rounded-xl font-semibold"
										>
											Back to Dashboard
										</Button>
									</Space>
								</div>
							</Card>
						</motion.div>
					)
				) : hasQuestions ? (
					<div className="exam-paper">
						{(() => {
							const renderedItems = [];
							for (let idx = 0; idx < flatPageItems.length; idx += 1) {
								const item = flatPageItems[idx];
								const { ans, q, globalIdx, showVignette, vignetteText, subIdx, groupType, vignetteGroupNumber } = item;

								if (groupType === 'vignette' && showVignette) {
									const vignetteItems = [item];
									let nextIdx = idx + 1;
									while (
										nextIdx < flatPageItems.length &&
										flatPageItems[nextIdx]?.groupType === 'vignette' &&
										!flatPageItems[nextIdx]?.showVignette
									) {
										vignetteItems.push(flatPageItems[nextIdx]);
										nextIdx += 1;
									}

									const caseStudyAnswered = vignetteItems.every(({ ans: subAns }) => isAnswerConfirmed(subAns));

									renderedItems.push(
										<motion.div
											key={`vignette-${q?.parent?.id || q?.id || globalIdx}`}
											initial={{ opacity: 0, y: 20 }}
											animate={{ opacity: 1, y: 0 }}
											transition={{ delay: idx * 0.05 }}
											className="exam-question-card-wrap"
										>
											<Card
												className={`exam-vignette-card overflow-hidden rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all ${caseStudyAnswered ? 'ring-2 ring-emerald-400/50' : ''}`}
												styles={{ body: { padding: 0 } }}
											>
												<div
													ref={(el) => { questionRefs.current[globalIdx] = el; }}
													className="exam-question-card-header flex items-center justify-between"
													style={{
														background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)'
													}}
												>
													<div className="flex min-w-0 items-center gap-2">
														<div className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-md bg-white/20">
															<span className="text-white text-xs font-bold">{vignetteGroupNumber}</span>
														</div>
														<Typography.Text className="whitespace-nowrap text-[15px] font-semibold leading-tight text-white/95">
															Case Study {vignetteGroupNumber}
														</Typography.Text>
														{caseStudyAnswered && (
															<Tag className="exam-case-answered !m-0 rounded-full border-0 bg-white/20 !px-2 !py-0 !text-[11px] !leading-5 text-white">
																<CheckCircleOutlined className="mr-1" /> Answered
															</Tag>
														)}
													</div>
													<span className="exam-case-indicator">Item Set {currentPage + 1} of {totalPages}</span>
												</div>

												<div className="exam-case-body">
													<div
														className="exam-case-text exam-rich-text prose max-w-none text-slate-800"
														dangerouslySetInnerHTML={{ __html: formatProseWithMath(cleanVignetteHtml(vignetteText || q?.parent?.vignetteText || '')) }}
													/>

													<div className="exam-case-divider" role="separator" />

													<div className="exam-question-list">
														{vignetteItems.map(({ ans: subAns, q: subQ, globalIdx: subGlobalIdx, questionNumber: subQuestionNumber }, subRenderIdx) => {
															const subConstructed = subQ?.type === 'CONSTRUCTED_RESPONSE';
															const subAnswered = isAnswerConfirmed(subAns);

															return (
																																<div
																	key={subQ?.id || subGlobalIdx}
																	ref={(el) => { questionRefs.current[subGlobalIdx] = el; }}
																	className="exam-question-block"
																>
																	<div className="exam-question-head">
																		<div
																			className="exam-question-stem exam-stem-text exam-rich-text prose max-w-none text-slate-600"
																			dangerouslySetInnerHTML={{ __html: `<p>${formatQuestionNumber(subQuestionNumber)} ${formatProseWithMath(prepareQuestionStem(examLevel === 'LEVEL1' ? stripLeadingVolumeTitle(subQ?.stem) || '' : subQ?.stem || ''))}</p>` }}
																		/>
																		{(answerSaveStates[subQ?.id] || subAnswered) && (
																			<div className="exam-question-status">
																				<AnswerSaveStatus
																					status={answerSaveStates[subQ?.id]}
																					answered={subAnswered}
																					onRetry={() => retryAnswerSave(subQ, subAns)}
																				/>
																			</div>
																		)}
																	</div>

																	{subConstructed ? (
																		<div className="flex flex-col">
																			<RichTextEditor
																				value={constructedDrafts[subQ?.id] !== undefined ? constructedDrafts[subQ?.id] : (subAns?.textAnswer ?? '')}
																				onChange={(value) => setConstructedDrafts(prev => ({ ...prev, [subQ?.id]: value }))}
																			onBlur={(value) => {
																				onSaveTextAnswer(subQ.id, value);
																				setConstructedDrafts(prev => ({ ...prev, [subQ?.id]: undefined }));
																			}}
																				placeholder="Type your answer here..."
																				minHeight={200}
																			/>
																		</div>
																	) : (
																		<CompactAnswerGroup
																			options={subQ?.options || []}
																			value={subAns?.selectedOptionId}
																			onChange={(optionId) => onSelectOption(subQ.id, optionId)}
																			name={`sub-question-${subQ.id}`}
																			ariaLabel={`Answer options for question ${subQuestionNumber}`}
																			renderOption={(option) => <span>{option.text}</span>}
																		/>
																	)}

																	<AnimatePresence>
																		<SmartReviewPanel
																			answer={subAns}
																			question={subQ}
																			visible={mode === 'practice' && subAnswered && reviewedQuestions.has(subQ?.id)}
																			onAddToRevision={handleAddToRevision}
																			onAddToWeakTopic={handleAddToWeakTopic}
																			mode={mode}
																		/>
																	</AnimatePresence>
																</div>
															);
														})}
													</div>
												</div>
											</Card>
										</motion.div>
									);

									idx = nextIdx - 1;
									continue;
								}

								const isConstructed = q?.type === 'CONSTRUCTED_RESPONSE';
								const isAnswered = isAnswerConfirmed(ans);
								const globalQuestionNumber = sessionStartNumber + globalIdx;

								renderedItems.push(
																		<motion.div
										key={q?.id || globalIdx}
										ref={(el) => { questionRefs.current[globalIdx] = el; }}
										initial={{ opacity: 0, y: 20 }}
										animate={{ opacity: 1, y: 0 }}
										transition={{ delay: idx * 0.05 }}
										className="exam-question-card-wrap"
									>
										<Card
											className={`exam-question-card overflow-hidden rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all ${isAnswered ? 'ring-2 ring-emerald-400/50' : ''}`}
											styles={{ body: { padding: 0 } }}
										>
											<div
												className="exam-question-card-header flex items-center justify-between"
												style={{
													background: isAnswered
														? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
														: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)'
												}}
											>
												<div className="flex items-center gap-2.5">
													<div className="flex h-[26px] min-w-[26px] flex-none items-center justify-center rounded-md bg-white/20 px-1">
														<span className="text-white text-xs font-bold">{formatQuestionNumber(globalQuestionNumber)}</span>
													</div>
													<AnswerSaveStatus
														status={answerSaveStates[q?.id]}
														answered={isAnswered}
														onRetry={() => retryAnswerSave(q, ans)}
													/>
												</div>
											</div>

											<div className="exam-question-card-body">
												<div
													className="exam-question-card-stem exam-stem-text exam-rich-text prose max-w-none text-slate-800"
													dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(examLevel === 'LEVEL1' ? stripLeadingVolumeTitle(q?.stem) || '' : q?.stem || '')) }}
												/>

												{isConstructed ? (
													<div className="flex flex-col">
														<RichTextEditor
															value={constructedDrafts[q?.id] !== undefined ? constructedDrafts[q?.id] : (ans?.textAnswer ?? '')}
															onChange={(value) => setConstructedDrafts(prev => ({ ...prev, [q?.id]: value }))}
															onBlur={(value) => {
																onSaveTextAnswer(q.id, value);
																setConstructedDrafts(prev => ({ ...prev, [q?.id]: undefined }));
															}}
															placeholder="Type your answer here..."
															minHeight={200}
														/>
													</div>
												) : (
													<CompactAnswerGroup
														options={q?.options || []}
														value={ans?.selectedOptionId}
														onChange={(optionId) => onSelectOption(q.id, optionId)}
														name={`question-${q.id}`}
														ariaLabel={`Answer options for question ${globalQuestionNumber}`}
														renderOption={(option) => (
															<span
																className="exam-rich-text prose prose-sm max-w-none question-preview-content"
																dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text) }}
															/>
														)}
													/>
												)}

												<AnimatePresence>
													<SmartReviewPanel
														answer={ans}
														question={q}
														visible={mode === 'practice' && isAnswered && reviewedQuestions.has(q?.id)}
														onAddToRevision={handleAddToRevision}
														onAddToWeakTopic={handleAddToWeakTopic}
														mode={mode}
													/>
												</AnimatePresence>
											</div>
										</Card>
									</motion.div>
								);
							}

							return renderedItems;
						})()}

					</div>
				) : (
					<Card className="text-center p-8 border-0 shadow-lg" style={{ borderRadius: 20 }}>
						<ThunderboltOutlined className="text-5xl text-slate-300 mb-4" />
						<Typography.Title level={4} className="!text-slate-600">
							No questions available
						</Typography.Title>
						<Typography.Paragraph type="secondary" className="mb-6">
							This exam has no questions yet. You can still submit to finish.
						</Typography.Paragraph>
						<Button
							type="primary"
							size="large"
							danger
							onClick={openSubmitConfirmation}
							disabled={timeUp || submitting}
							loading={submitting}
							className="rounded-xl px-8"
						>
							{timeUp ? "Time's up" : 'Submit Exam'}
						</Button>
					</Card>
				)}
			</div>

			{/* Submit Confirmation Modal */}
			<Modal
				title="Submit Examination?"
				open={submitConfirmOpen}
				onCancel={() => setSubmitConfirmOpen(false)}
				onOk={confirmSubmit}
				okText="Submit Exam"
				cancelText="Cancel"
				confirmLoading={submitting}
				centered
				destroyOnClose
				getContainer={() => submitPortalContainerRef.current || getExamPortalContainer()}
			>
				<Space direction="vertical" size={10} className="w-full">
					<Typography.Text strong>
						{activeSessionNumber === 2 ? 'Submit Session 2 examination?' : 'Submit examination?'}
					</Typography.Text>
					<Typography.Text>
						{unansweredCount > 0
							? `You have ${unansweredCount} unanswered question${unansweredCount === 1 ? '' : 's'}.`
							: 'All questions have been answered.'}
					</Typography.Text>
					<Typography.Text type="secondary">Once submitted, your answers cannot be changed.</Typography.Text>
				</Space>
			</Modal>

			{/* Result Modal */}
			<Modal
				title={null}
				open={resultModalOpen}
				onCancel={closeResultModal}
				footer={null}
				width={440}
				centered
				destroyOnClose
				getContainer={getExamPortalContainer}
				styles={{ body: { padding: 0 } }}
				className="result-modal"
			>
				{(() => {
					const hasConstructedPending = (resultAttempt?.answers || []).some(
						(a) => a?.question?.type === 'CONSTRUCTED_RESPONSE' && a.marksAwarded == null
					);
					if (hasConstructedPending) {
						const setMarkingPref = async (pref) => {
							try {
								await api.post(`/api/exams/attempts/${resultAttempt.id}/marking-preference`, { preference: pref });
								if (pref === 'SELF') {
									closeResultModal();
									navigate(`/student/exams/result/${resultAttempt.id}?selfMark=1`);
								} else {
									closeResultModal();
									navigate(window.location.pathname.startsWith('/student/') ? '/student' : -1);
								}
							} catch {
								message.error('Failed to set marking preference');
							}
						};
						return (
							<>
								<div
									className="p-8 text-center"
									style={{ background: 'linear-gradient(135deg, #1e40af 0%, #3b82f6 50%, #60a5fa 100%)' }}
								>
									<motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.5 }}>
										<TrophyOutlined className="text-6xl text-white/90 mb-4" />
									</motion.div>
									<Typography.Title level={3} className="!text-white !mb-2">
										Responses submitted
									</Typography.Title>
									<Typography.Paragraph className="!text-white/90 !mb-0 text-base" style={{ maxWidth: 320, margin: '0 auto' }}>
										Your constructed responses need marking. How would you like them to be marked?
									</Typography.Paragraph>
								</div>
								<div className="p-6 bg-white">
									<Space direction="vertical" size={12} className="w-full">
										<Button
											type="primary"
											size="large"
											block
											onClick={() => setMarkingPref('SELF')}
											className="h-12 rounded-xl font-semibold"
											style={{ background: 'linear-gradient(135deg, #059669, #10b981)' }}
										>
											Mark it myself
										</Button>
										{isMockExam && mode === 'exam' && (
											<Button
												size="large"
												block
												onClick={() => setMarkingPref('ADMIN')}
												className="h-12 rounded-xl font-semibold"
												style={{ background: 'linear-gradient(135deg, #1e40af, #3b82f6)', color: '#fff', border: 'none' }}
											>
												Submit to admin for marking
											</Button>
										)}
										{isMockExam && mode === 'exam' && (
											<Typography.Text type="secondary" className="text-center block text-xs mt-1">
												If you choose admin marking, you will be notified when marking is complete.
											</Typography.Text>
										)}
										{!isMockExam && (
											<Typography.Text type="secondary" className="text-center block text-xs mt-1">
												Self-mark your constructed responses using the model answer and guidelines provided.
											</Typography.Text>
										)}
									</Space>
								</div>
							</>
						);
					}
					const scorePct = Math.round(resultAttempt?.scorePercent ?? 0);
					const passed = scorePct >= 70;
					const terminated = resultAttempt?.integrityStatus === 'TERMINATED';
					return (
						<>
							<div
								className="p-8 text-center"
								style={{
									background: terminated || !passed
										? 'linear-gradient(135deg, #dc2626 0%, #ef4444 50%, #f87171 100%)'
										: 'linear-gradient(135deg, #059669 0%, #10b981 50%, #34d399 100%)'
								}}
							>
								<motion.div initial={{ scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', duration: 0.6 }}>
									<TrophyOutlined className="text-6xl text-white/90 mb-4" />
								</motion.div>
								<Typography.Title level={3} className="!text-white !mb-2">
									{terminated ? 'Examination Terminated' : 'Exam Complete!'}
								</Typography.Title>
								{terminated ? (
									<Typography.Paragraph className="!text-white/90 !mb-0 text-sm">
										This examination was terminated under the configured examination integrity policy and has been flagged for administrator review.
									</Typography.Paragraph>
								) : (
									<>
										<Typography.Text className="text-white/80">Your final score</Typography.Text>
										<motion.div initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.2, type: 'spring' }}>
											<Typography.Title level={1} className="!text-white !text-6xl !my-4 font-bold">
												{scorePct}%
											</Typography.Title>
										</motion.div>
										{passed ? (
											<Tag className="bg-white/20 text-white border-0 text-base px-4 py-1 rounded-full">🎉 Congratulations! You Passed!</Tag>
										) : scorePct > 0 ? (
											<Tag className="bg-white/20 text-white border-0 text-base px-4 py-1 rounded-full">📚 Keep Practicing!</Tag>
										) : null}
									</>
								)}
							</div>
							<div className="p-6 bg-white">
								<Space direction="vertical" size={12} className="w-full">
									<Button
										type="primary"
										size="large"
										block
										onClick={() => { closeResultModal(); navigate(`/student/exams/result/${resultAttempt?.id || attemptId}`); }}
										className="h-12 rounded-xl font-semibold"
										style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}
									>
										View Detailed Results
									</Button>
									<Button size="large" block onClick={() => { closeResultModal(); navigate(window.location.pathname.startsWith('/student/') ? '/student' : -1); }} className="h-12 rounded-xl font-semibold">
										Back to Dashboard
									</Button>
								</Space>
							</div>
						</>
					);
				})()}
			</Modal>

			{/* Answers Drawer */}
			<Drawer
				title={
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
							<CheckCircleOutlined className="text-white text-lg" />
						</div>
						<div>
							<Typography.Text className="text-slate-500 text-xs block">Review</Typography.Text>
							<Typography.Text className="font-semibold text-lg">Correct Answers</Typography.Text>
						</div>
					</div>
				}
				placement="right"
				width={Math.min(520, typeof window !== 'undefined' ? window.innerWidth * 0.92 : 520)}
				open={answersDrawerOpen}
				onClose={closeAnswersDrawer}
				destroyOnClose
				getContainer={getExamPortalContainer}
				styles={{ body: { padding: '16px', background: '#f8fafc' } }}
			>
				{!answersDrawerAttempt ? (
					<Typography.Text type="secondary">No data.</Typography.Text>
				) : (
					<Space direction="vertical" size={16} className="w-full">
						{(() => {
							const ansList = answersDrawerAttempt.answers || [];
							const total = ansList.length || 1;
							const correctCount = ansList.filter(x => {
								if (x?.question?.type === 'CONSTRUCTED_RESPONSE') return x.marksAwarded != null;
								return x.isCorrect === true;
							}).length;
							const pct = Math.round(answersDrawerAttempt.scorePercent ?? (total ? (correctCount / total) * 100 : 0));
							const isPassed = pct >= 70;
							return (
								<div
									className="rounded-2xl p-6 text-center"
									style={{
										background: isPassed
											? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
											: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)'
									}}
								>
									<Typography.Text className="text-white/70 text-xs uppercase tracking-wider block mb-2">
										Final Score
									</Typography.Text>
									<Typography.Title level={1} className="!text-white !m-0 !text-5xl font-bold">
										{pct}%
									</Typography.Title>
									<div className="mt-3 flex items-center justify-center gap-3">
										<Tag className="bg-white/20 text-white border-0 rounded-full">
											{isPassed ? '✓ Passed' : '✗ Below 70%'}
										</Tag>
										<Tag className="bg-white/20 text-white border-0 rounded-full">
											{correctCount}/{total} Correct
										</Tag>
									</div>
								</div>
							);
						})()}

						<Typography.Text className="text-slate-500 block text-center">
							Review each question with the correct answer highlighted
						</Typography.Text>

						{(answersDrawerAttempt.answers || []).length === 0 ? (
							<Typography.Text type="secondary" className="text-center block">No answers to review.</Typography.Text>
						) : (
							(answersDrawerAttempt.answers || []).map((a, idx) => {
								const isConstructed = a?.question?.type === 'CONSTRUCTED_RESPONSE';
								const correct = isConstructed ? (a.marksAwarded != null) : (a.isCorrect === true);
								const correctOpt = (a?.question?.options || []).find(o => o.isCorrect);
								const correctText = correctOpt?.text ?? '—';
								const yourText = isConstructed ? (a?.textAnswer || '—') : (a?.selectedOption?.text ?? '—');
								const maxMarks = a?.question?.marks ?? 1;
								const awarded = a?.marksAwarded ?? null;
								const questionNumber = sessionStartNumber + idx;
								return (
									<Card
										key={a.id || idx}
										className="border-0 shadow-sm overflow-hidden"
										style={{ borderRadius: 16 }}
										styles={{ body: { padding: 0 } }}
									>
										<div
											className="px-4 py-3 flex items-center gap-3 flex-wrap"
											style={{
												background: correct
													? 'linear-gradient(135deg, #059669 0%, #10b981 100%)'
													: isConstructed && awarded == null
														? 'linear-gradient(135deg, #64748b 0%, #475569 100%)'
														: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)'
											}}
										>
											{correct ? (
												<CheckCircleOutlined className="text-white text-lg" />
											) : (
												<CloseCircleOutlined className="text-white text-lg" />
											)}
											<Typography.Text className="text-white font-semibold">
												{formatQuestionNumber(questionNumber)}
											</Typography.Text>
											{isConstructed ? (
												<>
													{awarded != null ? (
														<Tag className="bg-white/20 text-white border-0 rounded-full text-xs">
															Points: {awarded} / {maxMarks}
														</Tag>
													) : (
														<Tag className="bg-white/20 text-white border-0 rounded-full text-xs">
															Pending grading
														</Tag>
													)}
												</>
											) : (
												<Tag className="bg-white/20 text-white border-0 rounded-full ml-auto text-xs">
													{correct ? 'Correct' : 'Incorrect'}
												</Tag>
											)}
										</div>
										<div className="p-4">
											<div className="text-slate-700 font-medium mb-4 prose max-w-none text-sm rich-content-display" dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(a?.question?.stem || '')) }} />
											<div className="space-y-2">
												<div className={`p-3 rounded-xl ${correct ? 'bg-emerald-50 border border-emerald-200' : isConstructed && awarded == null ? 'bg-slate-50 border border-slate-200' : 'bg-red-50 border border-red-200'}`}>
													<Typography.Text className="text-slate-500 text-xs block mb-1">Your Answer</Typography.Text>
													{isConstructed ? (
														<Typography.Paragraph className="!mb-0 text-slate-700 whitespace-pre-wrap">{yourText}</Typography.Paragraph>
													) : (
														<Typography.Text className={correct ? 'text-emerald-700' : 'text-red-700'}>{yourText}</Typography.Text>
													)}
												</div>
												{isConstructed && awarded != null && (
													<div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
														<Typography.Text className="text-blue-600 text-xs block mb-1">Points awarded</Typography.Text>
														<Typography.Text className="text-blue-800 font-semibold">{awarded} / {maxMarks}</Typography.Text>
													</div>
												)}
												{!isConstructed && !correct && (
													<div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
														<Typography.Text className="text-slate-500 text-xs block mb-1">Correct Answer</Typography.Text>
														<Typography.Text className="text-emerald-700 font-medium">{correctText}</Typography.Text>
													</div>
												)}
												{!correct && !(isConstructed && awarded == null) && (
													<AIHelpPanel
														questionId={a?.question?.id}
														selectedOptionId={a?.selectedOptionId}
														selectedOptionText={a?.selectedOption?.text}
														textAnswer={isConstructed ? a?.textAnswer : undefined}
														mode="result_review"
													/>
												)}
											</div>
										</div>
									</Card>
								);
							})
						)}
					</Space>
				)}
			</Drawer>

			{/* Mode Selection Modal */}
			<ModeSelectionModal
				visible={showModeSelection}
				onSelect={handleModeSelect}
				examName={courseName}
			/>
		</div>
		{integrityWarningModal}
		</SecureExamLayout>
	);
}
