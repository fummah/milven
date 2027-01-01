import { useEffect, useMemo, useState } from 'react';
import { Button, Typography, Tag, Input, Select, message, Tooltip, Collapse, Pagination } from 'antd';
import {
	BookOutlined,
	ReloadOutlined,
	DeleteOutlined,
	CheckCircleOutlined,
	StarOutlined,
	StarFilled,
	EditOutlined,
	BulbOutlined,
	FileTextOutlined,
	ExperimentOutlined
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { formatFormulaHtml, formatProseWithMath } from '../../lib/formatFormula';
import { prepareQuestionStem } from '../../lib/questionNumbering.js';
import { CompactAnswerReview } from '../../components/exam/CompactAnswerGroup.jsx';
import {
	CompactReviewCaseStudy,
	CompactReviewEmpty,
	CompactReviewHeader,
	CompactReviewLoading,
	CompactReviewQuestionHeader,
	CompactReviewStats,
	CompactReviewTabs
} from '../../components/exam/CompactReviewLayout.jsx';
import { AIHelpPanel } from '../../components/AIHelpPanel.jsx';
import { MilvenNotesButton } from '../../components/MilvenNotesButton.jsx';
import { MilvenSlidesButton } from '../../components/MilvenSlidesButton.jsx';
import { hasMilvenNotesAcademicContext } from '../../lib/milvenNotes';
import { groupReviewEntries, paginateReviewGroups } from '../../lib/reviewGroups';

const REVISION_PAGE_SIZE = 8;

export default function StudentRevision() {
	const [loading, setLoading] = useState(true);
	const [entries, setEntries] = useState([]);
	const [stats, setStats] = useState({ total: 0, unreviewedCount: 0 });
	const [activeTab, setActiveTab] = useState('all');
	const [currentPage, setCurrentPage] = useState(1);
	const [editingNote, setEditingNote] = useState(null);
	const [noteText, setNoteText] = useState('');

	useEffect(() => {
		loadRevision();
	}, []);

	const loadRevision = async () => {
		setLoading(true);
		try {
			const res = await api.get('/api/exams/revision/me');
			setEntries(res.data.entries || []);
			setStats({ total: res.data.total || 0, unreviewedCount: res.data.unreviewedCount || 0 });
		} catch {
			message.error('Failed to load revision list');
		}
		setLoading(false);
	};

	const handleDelete = async (questionId) => {
		try {
			await api.delete(`/api/exams/revision/${questionId}`);
			setEntries(prev => prev.filter(e => e.questionId !== questionId));
			message.success('Removed from revision list');
		} catch {
			message.error('Failed to remove');
		}
	};

	const handleMarkReviewed = async (questionId) => {
		try {
			await api.put(`/api/exams/revision/${questionId}`, { reviewed: true });
			setEntries(prev => prev.map(e =>
				e.questionId === questionId ? { ...e, reviewed: true } : e
			));
			message.success('Marked as reviewed');
		} catch {
			message.error('Failed to update');
		}
	};

	const handleUpdatePriority = async (questionId, priority) => {
		try {
			await api.put(`/api/exams/revision/${questionId}`, { priority });
			setEntries(prev => prev.map(e =>
				e.questionId === questionId ? { ...e, priority } : e
			));
		} catch {
			message.error('Failed to update priority');
		}
	};

	const handleSaveNote = async (questionId) => {
		try {
			await api.put(`/api/exams/revision/${questionId}`, { note: noteText });
			setEntries(prev => prev.map(e =>
				e.questionId === questionId ? { ...e, note: noteText } : e
			));
			setEditingNote(null);
			setNoteText('');
			message.success('Note saved');
		} catch {
			message.error('Failed to save note');
		}
	};

	const filteredEntries = activeTab === 'all'
		? entries
		: activeTab === 'pending'
			? entries.filter(e => !e.reviewed)
			: activeTab === 'high'
				? entries.filter(e => e.priority === 3)
				: entries.filter(e => e.reviewed);

	const groupedEntries = useMemo(
		() => groupReviewEntries(filteredEntries),
		[filteredEntries]
	);
	const reviewPages = useMemo(
		() => paginateReviewGroups(groupedEntries, REVISION_PAGE_SIZE),
		[groupedEntries]
	);
	const totalPages = Math.max(1, reviewPages.length);
	const paginatedGroups = reviewPages[currentPage - 1] || [];

	useEffect(() => {
		if (currentPage > totalPages) setCurrentPage(totalPages);
	}, [currentPage, totalPages]);

	const priorityConfig = {
		1: { label: 'Low', color: '#64748b', bg: '#f1f5f9' },
		2: { label: 'Medium', color: '#b45309', bg: '#fef3c7' },
		3: { label: 'High', color: '#dc2626', bg: '#fee2e2' }
	};

	const difficultyColors = {
		EASY: { bg: '#dcfce7', text: '#166534', border: '#86efac' },
		MEDIUM: { bg: '#fef3c7', text: '#92400e', border: '#fcd34d' },
		HARD: { bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' }
	};

	const highPriorityCount = entries.filter(e => e.priority === 3).length;
	const statsItems = [
		{ key: 'total', label: 'Total Items', value: stats.total, icon: <BookOutlined />, tone: 'blue' },
		{ key: 'pending', label: 'Pending Review', value: stats.unreviewedCount, icon: <StarOutlined />, tone: 'amber' },
		{ key: 'high', label: 'High Priority', value: highPriorityCount, icon: <StarFilled />, tone: 'red' },
		{ key: 'reviewed', label: 'Reviewed', value: stats.total - stats.unreviewedCount, icon: <CheckCircleOutlined />, tone: 'green' }
	];

	const tabItems = [
		{ key: 'all', label: `All (${entries.length})` },
		{ key: 'pending', label: `Pending (${stats.unreviewedCount})` },
		{ key: 'high', label: `High Priority (${highPriorityCount})` },
		{ key: 'reviewed', label: `Reviewed (${stats.total - stats.unreviewedCount})` }
	];

	return (
		<div className="compact-review-page revision-page">
			<CompactReviewHeader
				icon={<BookOutlined />}
				tone="blue"
				title="Revision List"
				description="Questions saved for focused review"
				actions={(
					<Button
						icon={<ReloadOutlined />}
						onClick={loadRevision}
						className="compact-review-action-btn"
					>
						Refresh
					</Button>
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
			) : filteredEntries.length === 0 ? (
				<CompactReviewEmpty
					description={(
						<Typography.Text className="text-slate-500">
							{activeTab === 'all'
								? 'No items in revision list yet'
								: 'No items match this filter'}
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
									<article className="compact-review-group revision-card">
										{group.type === 'vignette' && group.vignetteText && (
											<CompactReviewCaseStudy text={group.vignetteText} />
										)}
										{group.entries.map((entry) => {
											const q = entry.question;
											const diffStyle = difficultyColors[q?.difficulty] || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
											const prioConfig = priorityConfig[entry.priority] || priorityConfig[1];
											const academicLabel = q?.topic?.name || q?.topic?.moduleName || q?.topic?.module?.name || null;
											return (
												<div
													key={entry.id || entry.questionId}
													className={`compact-review-question-block${entry.reviewed ? ' is-muted' : ''}`}
												>
													<CompactReviewQuestionHeader
														difficulty={q?.difficulty}
														difficultyStyle={diffStyle}
														academicLabel={academicLabel}
														extra={(
															<>
																<Tag
																	className="compact-question-tag compact-question-priority-tag"
																	style={{
																		background: prioConfig.bg,
																		color: prioConfig.color,
																		border: 'none',
																		margin: 0
																	}}
																>
																	<StarFilled className="mr-1" />
																	{prioConfig.label}
																</Tag>
																<Select
																	size="small"
																	value={entry.priority}
																	onChange={(val) => handleUpdatePriority(entry.questionId, val)}
																	options={[
																		{ value: 1, label: 'Low' },
																		{ value: 2, label: 'Medium' },
																		{ value: 3, label: 'High' }
																	]}
																	className="compact-review-priority-select"
																/>
															</>
														)}
														actions={(
															<Tooltip title="Remove">
																<Button
																	type="text"
																	size="small"
																	aria-label="Remove from revision list"
																	icon={<DeleteOutlined />}
																	onClick={() => handleDelete(entry.questionId)}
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

														<Collapse
															ghost
															className="compact-review-collapse"
															items={[
																{
																	key: 'details',
																	label: <span className="text-slate-600 font-medium">View Details & Answer</span>,
																	children: (
																		<div className="compact-review-details">
																			<CompactAnswerReview
																				options={q?.options || []}
																				correctId={(q?.options || []).find((option) => option.isCorrect)?.id}
																				ariaLabel="Revision answer review"
																				renderOption={(option) => (
																					<span
																						className="exam-rich-text prose max-w-none question-preview-content"
																						dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text || '') }}
																					/>
																				)}
																			/>

																			{q?.workedSolution && (
																				<div className="compact-review-info-block is-amber">
																					<div className="compact-review-info-title">
																						<BulbOutlined />
																						<span>Worked Solution</span>
																					</div>
																					<div
																						className="exam-rich-text text-slate-700 prose max-w-none question-preview-content"
																						dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.workedSolution || '') }}
																					/>
																				</div>
																			)}
																			{q?.correctAnswerExplanation && (
																				<div className="compact-review-info-block is-green">
																					<div className="compact-review-info-title">Why the Correct Answer Is Correct</div>
																					<div className="exam-rich-text text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.correctAnswerExplanation) }} />
																				</div>
																			)}
																			{q?.incorrectOptionsExplanation && (
																				<div className="compact-review-info-block is-rose">
																					<div className="compact-review-info-title">Why the Other Options Are Incorrect</div>
																					<div className="exam-rich-text text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.incorrectOptionsExplanation) }} />
																				</div>
																			)}
																			{q?.commonMistake && (
																				<div className="compact-review-info-block is-orange">
																					<div className="compact-review-info-title">Common Mistake</div>
																					<div className="exam-rich-text text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.commonMistake) }} />
																				</div>
																			)}
																			{q?.conceptsTested && (
																				<div className="compact-review-info-block is-sky">
																					<div className="compact-review-info-title">Concepts Tested</div>
																					<div className="exam-rich-text text-slate-700 prose max-w-none question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.conceptsTested) }} />
																				</div>
																			)}

																			{(q?.los || q?.traceSection) && (
																				<div className="compact-review-reference-grid">
																					{q?.los && (
																						<div className="compact-review-info-block is-blue">
																							<div className="compact-review-info-title">
																								<FileTextOutlined />
																								<span>LOS Reference</span>
																							</div>
																							<div className="compact-review-reference-value">{q.los}</div>
																						</div>
																					)}
																					{q?.traceSection && (
																						<div className="compact-review-info-block is-purple">
																							<div className="compact-review-info-title">
																								<BookOutlined />
																								<span>Section</span>
																							</div>
																							<div className="compact-review-reference-value">
																								{q.traceSection}
																								{q?.tracePage && ` (p. ${q.tracePage})`}
																							</div>
																						</div>
																					)}
																				</div>
																			)}

																			{q?.keyFormulas && (
																				<div className="compact-review-info-block is-indigo">
																					<div className="compact-review-info-title">
																						<ExperimentOutlined />
																						<span>Key Formulas</span>
																					</div>
																					<div className="text-slate-700 font-mono text-sm whitespace-pre-wrap formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(q.keyFormulas) }} />
																				</div>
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

																			<div className="compact-review-ai">
																				<AIHelpPanel questionId={q?.id} mode="revision_review" />
																			</div>
																		</div>
																	)
																}
															]}
														/>

														{editingNote === entry.questionId ? (
															<div className="compact-review-note-edit">
																<Input.TextArea
																	value={noteText}
																	onChange={e => setNoteText(e.target.value)}
																	placeholder="Add a note..."
																	autoSize={{ minRows: 2 }}
																/>
																<div className="compact-review-note-edit-actions">
																	<Button
																		type="primary"
																		size="small"
																		onClick={() => handleSaveNote(entry.questionId)}
																		className="rounded-lg"
																	>
																		Save
																	</Button>
																	<Button
																		size="small"
																		onClick={() => { setEditingNote(null); setNoteText(''); }}
																		className="rounded-lg"
																	>
																		Cancel
																	</Button>
																</div>
															</div>
														) : entry.note ? (
															<div className="compact-review-note">
																<div className="flex items-start justify-between gap-3">
																	<div className="min-w-0">
																		<span className="compact-review-note-label">Your Note</span>
																		<span className="compact-review-note-text">{entry.note}</span>
																	</div>
																	<Button
																		type="text"
																		size="small"
																		aria-label="Edit note"
																		icon={<EditOutlined />}
																		onClick={() => { setEditingNote(entry.questionId); setNoteText(entry.note || ''); }}
																	/>
																</div>
															</div>
														) : null}

														<div className="compact-review-question-actions">
															{!entry.note && editingNote !== entry.questionId && (
																<Button
																	size="small"
																	icon={<EditOutlined />}
																	onClick={() => { setEditingNote(entry.questionId); setNoteText(''); }}
																	className="rounded-lg"
																>
																	Add Note
																</Button>
															)}
															{!entry.reviewed && (
																<Button
																	type="primary"
																	size="small"
																	icon={<CheckCircleOutlined />}
																	onClick={() => handleMarkReviewed(entry.questionId)}
																	className="rounded-lg compact-review-reviewed-btn"
																>
																	Mark as Reviewed
																</Button>
															)}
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
		</div>
	);
}
