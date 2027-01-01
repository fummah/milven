import { useEffect, useMemo, useState } from 'react';
import { Button, Typography, Space, Modal, Radio, message, Tooltip, Pagination, Tag } from 'antd';
import {
	ExclamationCircleOutlined,
	ReloadOutlined,
	DeleteOutlined,
	CheckCircleOutlined,
	CloseCircleOutlined,
	RocketOutlined,
	ClockCircleOutlined,
	FireOutlined
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { formatProseWithMath } from '../../lib/formatFormula';
import { prepareQuestionStem } from '../../lib/questionNumbering.js';
import { CompactAnswerGroup, CompactAnswerReview } from '../../components/exam/CompactAnswerGroup.jsx';
import {
	CompactReviewEmpty,
	CompactReviewHeader,
	CompactReviewLoading,
	CompactReviewQuestionHeader,
	CompactReviewStats,
	CompactReviewTabs,
	CompactReviewCaseStudy
} from '../../components/exam/CompactReviewLayout.jsx';
import { AIHelpPanel } from '../../components/AIHelpPanel.jsx';
import { MilvenNotesButton } from '../../components/MilvenNotesButton.jsx';
import { MilvenSlidesButton } from '../../components/MilvenSlidesButton.jsx';
import { hasMilvenNotesAcademicContext } from '../../lib/milvenNotes';
import { groupReviewEntries, paginateReviewGroups } from '../../lib/reviewGroups';
import { useNavigate } from 'react-router-dom';

const MISTAKES_PAGE_SIZE = 8;

export default function StudentMistakes() {
	const navigate = useNavigate();
	const [loading, setLoading] = useState(true);
	const [mistakes, setMistakes] = useState([]);
	const [stats, setStats] = useState({ total: 0, unreviewedCount: 0 });
	const [activeTab, setActiveTab] = useState('all');
	const [currentPage, setCurrentPage] = useState(1);
	const [retestModalOpen, setRetestModalOpen] = useState(false);
	const [retestConfig, setRetestConfig] = useState({ questionCount: 10, timeLimitMinutes: 20 });
	const [creatingRetest, setCreatingRetest] = useState(false);
	const [practiceQuestion, setPracticeQuestion] = useState(null);
	const [practiceAnswer, setPracticeAnswer] = useState(null);
	const [showPracticeResult, setShowPracticeResult] = useState(false);

	useEffect(() => {
		loadMistakes();
	}, []);

	const loadMistakes = async () => {
		setLoading(true);
		try {
			const res = await api.get('/api/exams/mistakes/me');
			setMistakes(res.data.mistakes || []);
			setStats({ total: res.data.total || 0, unreviewedCount: res.data.unreviewedCount || 0 });
		} catch {
			message.error('Failed to load mistakes');
		}
		setLoading(false);
	};

	const handleDelete = async (questionId) => {
		try {
			await api.delete(`/api/exams/mistakes/${questionId}`);
			setMistakes(prev => prev.filter(m => m.questionId !== questionId));
			message.success('Removed from mistake bank');
		} catch {
			message.error('Failed to remove');
		}
	};

	const handleCreateRetest = async () => {
		setCreatingRetest(true);
		try {
			const res = await api.post('/api/exams/mistakes/retest', retestConfig);
			message.success('Retest exam created!');
			setRetestModalOpen(false);
			// Start the exam
			const attemptRes = await api.post(`/api/exams/${res.data.examId}/attempts`);
			navigate(`/student/exam/${attemptRes.data.attempt.id}?mode=practice`);
		} catch (err) {
			message.error(err.response?.data?.error || 'Failed to create retest');
		}
		setCreatingRetest(false);
	};

	const startQuickPractice = (mistake) => {
		setPracticeQuestion(mistake.question);
		setPracticeAnswer(null);
		setShowPracticeResult(false);
	};

	const handlePracticeAnswer = async (optionId) => {
		setPracticeAnswer(optionId);
		setShowPracticeResult(true);

		const isCorrect = practiceQuestion?.options?.find(o => o.id === optionId)?.isCorrect;

		// Mark as retested
		try {
			await api.put(`/api/exams/mistakes/${practiceQuestion.id}/retest`, { correct: isCorrect });
			// Update local state
			setMistakes(prev => prev.map(m =>
				m.questionId === practiceQuestion.id
					? { ...m, retested: true, retestedCorrect: isCorrect }
					: m
			));
		} catch {}
	};

	const filteredMistakes = activeTab === 'all'
		? mistakes
		: activeTab === 'unreviewed'
			? mistakes.filter(m => !m.retested)
			: mistakes.filter(m => m.retested);

	const groupedMistakes = useMemo(
		() => groupReviewEntries(filteredMistakes),
		[filteredMistakes]
	);
	const reviewPages = useMemo(
		() => paginateReviewGroups(groupedMistakes, MISTAKES_PAGE_SIZE),
		[groupedMistakes]
	);
	const totalPages = Math.max(1, reviewPages.length);
	const paginatedGroups = reviewPages[currentPage - 1] || [];

	useEffect(() => {
		if (currentPage > totalPages) setCurrentPage(totalPages);
	}, [currentPage, totalPages]);

	const difficultyColors = {
		EASY: { bg: '#dcfce7', text: '#166534', border: '#86efac' },
		MEDIUM: { bg: '#fef3c7', text: '#92400e', border: '#fcd34d' },
		HARD: { bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' }
	};

	const statsItems = [
		{ key: 'total', label: 'Total Mistakes', value: stats.total, icon: <CloseCircleOutlined />, tone: 'red' },
		{ key: 'pending', label: 'Pending Review', value: stats.unreviewedCount, icon: <ClockCircleOutlined />, tone: 'amber' },
		{ key: 'reviewed', label: 'Reviewed', value: stats.total - stats.unreviewedCount, icon: <CheckCircleOutlined />, tone: 'green' }
	];

	const tabItems = [
		{ key: 'all', label: `All (${mistakes.length})` },
		{ key: 'unreviewed', label: `Pending (${stats.unreviewedCount})` },
		{ key: 'reviewed', label: `Reviewed (${stats.total - stats.unreviewedCount})` }
	];

	return (
		<div className="compact-review-page mistakes-page">
			<CompactReviewHeader
				icon={<ExclamationCircleOutlined />}
				tone="red"
				title="My Mistakes"
				description="Review and retest questions you got wrong"
				actions={(
					<Space size={8}>
						<Button
							icon={<ReloadOutlined />}
							onClick={loadMistakes}
							className="compact-review-action-btn"
						>
							Refresh
						</Button>
						<Button
							type="primary"
							icon={<RocketOutlined />}
							onClick={() => setRetestModalOpen(true)}
							disabled={stats.unreviewedCount === 0}
							className="compact-review-action-btn compact-review-primary-btn"
						>
							Start Retest ({stats.unreviewedCount})
						</Button>
					</Space>
				)}
			/>

			<CompactReviewStats items={statsItems} />

			<CompactReviewTabs
				activeKey={activeTab}
				onChange={(key) => {
					setActiveTab(key);
					setCurrentPage(1);
				}}
				items={tabItems}
			/>

			{loading ? (
				<CompactReviewLoading />
			) : filteredMistakes.length === 0 ? (
				<CompactReviewEmpty
					description={(
						<Typography.Text className="text-slate-500 block">
							{activeTab === 'all'
								? 'No mistakes yet! Keep practicing.'
								: activeTab === 'unreviewed'
									? 'All mistakes reviewed!'
									: 'No reviewed mistakes yet'}
						</Typography.Text>
					)}
				/>
			) : (
				<>
					<div className="compact-review-groups">
						<AnimatePresence>
							{paginatedGroups.map((group, groupIdx) => (
								<motion.div
									key={group.key}
									initial={{ opacity: 0, y: 14 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, x: -80 }}
									transition={{ delay: groupIdx * 0.02 }}
								>
									<article className="compact-review-group mistakes-card">
										{group.type === 'vignette' && group.vignetteText && (
											<CompactReviewCaseStudy text={group.vignetteText} />
										)}
										{group.entries.map((mistake) => {
											const q = mistake.question;
											const diffStyle = difficultyColors[q?.difficulty] || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
											const academicLabel = q?.topic?.name || q?.topic?.moduleName || q?.topic?.module?.name || null;
											return (
												<div
													key={mistake.id || mistake.questionId}
													className={`compact-review-question-block${mistake.retested ? ' is-muted' : ''}`}
												>
													<CompactReviewQuestionHeader
														difficulty={q?.difficulty}
														difficultyStyle={diffStyle}
														academicLabel={academicLabel}
														extra={mistake.retested ? (
															<Tag
																className="border-0 rounded-full compact-question-status-tag"
																style={{
																	background: mistake.retestedCorrect ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
																	color: mistake.retestedCorrect ? '#86efac' : '#fca5a5'
																}}
															>
																{mistake.retestedCorrect ? <CheckCircleOutlined className="mr-1" /> : <CloseCircleOutlined className="mr-1" />}
																{mistake.retestedCorrect ? 'Got it right!' : 'Still learning'}
															</Tag>
														) : null}
														actions={(
															<Tooltip title="Remove from mistakes">
																<Button
																	type="text"
																	size="small"
																	aria-label="Remove from mistakes"
																	icon={<DeleteOutlined />}
																	onClick={() => handleDelete(mistake.questionId)}
																	className="compact-review-delete"
																/>
															</Tooltip>
														)}
													/>

													<div className="compact-question-body">
														<div
															className="compact-question-stem exam-stem-text exam-rich-text prose max-w-none question-preview-content"
															dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(q?.stem || '')) }}
														/>

														<div className="compact-review-question-actions">
															{!mistake.retested && (
																<Button
																	type="primary"
																	size="small"
																	icon={<FireOutlined />}
																	onClick={() => startQuickPractice(mistake)}
																	className="compact-review-practice-btn"
																>
																	Quick Practice
																</Button>
															)}
															{hasMilvenNotesAcademicContext(q) && (
																<MilvenNotesButton
																	question={q}
																	className="compact-review-notes-btn"
																	style={{ background: '#f0f4f8', borderColor: '#cbd5e1', color: '#102540' }}
																/>
															)}
															{hasMilvenNotesAcademicContext(q) && (
																<MilvenSlidesButton
																	question={q}
																	className="compact-review-notes-btn"
																	style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}
																/>
															)}
														</div>
														<div className="compact-review-ai">
															<AIHelpPanel
																questionId={q?.id}
																mode="mistake_review"
															/>
														</div>
													</div>
												</div>
											);
										})}
									</article>
								</motion.div>
							))}
						</AnimatePresence>
					</div>
					<Pagination
						current={currentPage}
						pageSize={1}
						total={totalPages}
						onChange={setCurrentPage}
						showSizeChanger={false}
						hideOnSinglePage
						className="flex justify-end"
					/>
				</>
			)}

			{/* Retest Configuration Modal */}
			<Modal
				title={(
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
							<RocketOutlined className="text-white text-lg" />
						</div>
						<div>
							<Typography.Text className="text-slate-500 text-xs block">Create</Typography.Text>
							<Typography.Text className="font-semibold text-lg">Retest Exam</Typography.Text>
						</div>
					</div>
				)}
				open={retestModalOpen}
				onCancel={() => setRetestModalOpen(false)}
				footer={null}
				width={480}
			>
				<div className="py-4 space-y-6">
					<div>
						<Typography.Text className="text-slate-600 block mb-3">Number of Questions</Typography.Text>
						<Radio.Group
							value={retestConfig.questionCount}
							onChange={e => setRetestConfig(prev => ({ ...prev, questionCount: e.target.value }))}
							className="w-full"
						>
							<Space direction="vertical" className="w-full">
								{[5, 10, 20, stats.unreviewedCount].filter((v, i, arr) => arr.indexOf(v) === i && v <= stats.unreviewedCount).map(count => (
									<Radio key={count} value={count} className="w-full p-3 border rounded-xl hover:bg-slate-50">
										{count === stats.unreviewedCount ? `All (${count})` : `${count} questions`}
									</Radio>
								))}
							</Space>
						</Radio.Group>
					</div>

					<div>
						<Typography.Text className="text-slate-600 block mb-3">Time Limit</Typography.Text>
						<Radio.Group
							value={retestConfig.timeLimitMinutes}
							onChange={e => setRetestConfig(prev => ({ ...prev, timeLimitMinutes: e.target.value }))}
							className="w-full"
						>
							<Space wrap>
								{[10, 20, 30, 45, 60].map(mins => (
									<Radio.Button key={mins} value={mins} className="rounded-lg">
										{mins} min
									</Radio.Button>
								))}
							</Space>
						</Radio.Group>
					</div>

					<Button
						type="primary"
						size="large"
						block
						loading={creatingRetest}
						onClick={handleCreateRetest}
						className="h-12 rounded-xl font-semibold"
						style={{ background: 'linear-gradient(135deg, #102540, #1b3a5b)' }}
					>
						Start Retest
					</Button>
				</div>
			</Modal>

			{/* Quick Practice Modal */}
			<Modal
				title={null}
				open={!!practiceQuestion}
				onCancel={() => setPracticeQuestion(null)}
				footer={null}
				width={600}
				centered
				styles={{ body: { padding: 0 } }}
			>
				{practiceQuestion && (
					<div>
						<div
							className="p-5"
							style={{ background: 'linear-gradient(135deg, #102540 0%, #1e3a5f 100%)' }}
						>
							<div className="flex items-center gap-3">
								<div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
									<FireOutlined className="text-white text-lg" />
								</div>
								<div>
									<Typography.Text className="text-white/60 text-xs block">Quick Practice</Typography.Text>
									<Typography.Text className="text-white font-semibold">Answer this question</Typography.Text>
								</div>
							</div>
						</div>

						<div className="p-4 sm:p-5">
							<div
								className="exam-rich-text text-slate-800 font-medium text-base mb-3 prose max-w-none question-preview-content"
								dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(practiceQuestion.stem || '')) }}
							/>

							{showPracticeResult ? (
								<CompactAnswerReview
									options={practiceQuestion.options || []}
									selectedId={practiceAnswer}
									correctId={(practiceQuestion.options || []).find((option) => option.isCorrect)?.id}
									ariaLabel="Practice answer review"
									renderOption={(option) => (
										<span
											className="exam-rich-text prose max-w-none question-preview-content"
											dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text || '') }}
										/>
									)}
								/>
							) : (
								<CompactAnswerGroup
									options={practiceQuestion.options || []}
									value={practiceAnswer}
									onChange={handlePracticeAnswer}
									name={`practice-question-${practiceQuestion.id}`}
									ariaLabel="Practice answer options"
									renderOption={(option) => (
										<span
											className="exam-rich-text prose max-w-none question-preview-content"
											dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text || '') }}
										/>
									)}
								/>
							)}

							{/* Result & Explanation */}
							{showPracticeResult && (
								<motion.div
									initial={{ opacity: 0, y: 10 }}
									animate={{ opacity: 1, y: 0 }}
									className="mt-4"
								>
									<div className={`p-3 rounded-xl ${practiceQuestion.options.find(o => o.id === practiceAnswer)?.isCorrect ? 'bg-emerald-50 border border-emerald-200' : 'bg-red-50 border border-red-200'}`}>
										<div className="flex items-center gap-2 mb-2">
											{practiceQuestion.options.find(o => o.id === practiceAnswer)?.isCorrect ? (
												<>
													<CheckCircleOutlined className="text-emerald-600" />
													<Typography.Text className="text-emerald-700 font-semibold">Correct!</Typography.Text>
												</>
											) : (
												<>
													<CloseCircleOutlined className="text-red-600" />
													<Typography.Text className="text-red-700 font-semibold">Incorrect</Typography.Text>
												</>
											)}
										</div>
										{practiceQuestion.workedSolution && (
											<div
												className="exam-rich-text text-slate-600 text-sm prose max-w-none question-preview-content"
												dangerouslySetInnerHTML={{ __html: formatProseWithMath(practiceQuestion.workedSolution || '') }}
											/>
										)}
										{practiceQuestion.correctAnswerExplanation && (
											<div className="mt-2">
												<Typography.Text strong className="text-emerald-700 text-sm">Why the correct answer is correct</Typography.Text>
												<div className="exam-rich-text text-slate-600 text-sm prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(practiceQuestion.correctAnswerExplanation) }} />
											</div>
										)}
										{practiceQuestion.incorrectOptionsExplanation && (
											<div className="mt-2">
												<Typography.Text strong className="text-rose-700 text-sm">Why the other options are incorrect</Typography.Text>
												<div className="exam-rich-text text-slate-600 text-sm prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(practiceQuestion.incorrectOptionsExplanation) }} />
											</div>
										)}
										{practiceQuestion.commonMistake && (
											<div className="mt-2">
												<Typography.Text strong className="text-orange-700 text-sm">Common mistake</Typography.Text>
												<div className="exam-rich-text text-slate-600 text-sm prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(practiceQuestion.commonMistake) }} />
											</div>
										)}
										{practiceQuestion.conceptsTested && (
											<div className="mt-2">
												<Typography.Text strong className="text-sky-700 text-sm">Concepts tested</Typography.Text>
												<div className="exam-rich-text text-slate-600 text-sm prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(practiceQuestion.conceptsTested) }} />
											</div>
										)}
										{!practiceQuestion.options.find(o => o.id === practiceAnswer)?.isCorrect && (
											<AIHelpPanel
												questionId={practiceQuestion?.id}
												selectedOptionId={practiceAnswer}
												selectedOptionText={practiceQuestion?.options?.find(o => o.id === practiceAnswer)?.text}
												mode="mistake_review"
											/>
										)}
									</div>

									<Button
										type="primary"
										block
										onClick={() => setPracticeQuestion(null)}
										className="mt-3 h-11 rounded-xl"
										style={{ background: '#102540' }}
									>
										Continue
									</Button>
								</motion.div>
							)}
						</div>
					</div>
				)}
			</Modal>
		</div>
	);
}
