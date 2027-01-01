import { useMemo, useState } from 'react';
import { Button, Card, Collapse, Space, Tag, Typography, message } from 'antd';
import {
	BulbOutlined,
	CalculatorOutlined,
	CheckCircleOutlined,
	CloseCircleOutlined,
	FileTextOutlined,
	RobotOutlined,
	RocketOutlined,
	StarOutlined
} from '@ant-design/icons';
import { api } from '../../lib/api';
import { hasMilvenNotesAcademicContext } from '../../lib/milvenNotes';
import { formatFormulaHtml, formatProseWithMath, safeHtml } from '../../lib/formatFormula';
import {
	fixNestedNumbering,
	formatQuestionNumber,
	numberReviewGroups,
	prepareQuestionStem
} from '../../lib/questionNumbering.js';
import { AIHelpPanel } from '../AIHelpPanel.jsx';
import { MilvenNotesButton } from '../MilvenNotesButton.jsx';
import { MilvenSlidesButton } from '../MilvenSlidesButton.jsx';
import './exam-spacing.css';

export { fixNestedNumbering };

export function ReviewDetails({ question }) {
	if (!question) return null;
	const fields = [
		['Why the correct answer is correct', question.correctAnswerExplanation],
		['Why the other options are incorrect', question.incorrectOptionsExplanation],
		['Common mistake', question.commonMistake],
		['Concepts tested', question.conceptsTested],
		['Source concept', question.sourceConcept]
	].filter(([, value]) => value);
	if (!fields.length) return null;
	return (
		<div className="space-y-1.5">
			{fields.map(([label, value]) => (
				<div key={label} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
					<Typography.Text strong className="text-slate-800 text-sm">{label}</Typography.Text>
					<div className="exam-rich-text prose prose-sm question-preview-content text-slate-700 max-w-none mt-1" dangerouslySetInnerHTML={{ __html: formatProseWithMath(value) }} />
				</div>
			))}
		</div>
	);
}

function isConstructed(answer) {
	return answer?.question?.type === 'CONSTRUCTED_RESPONSE';
}

function yourOptionText(answer) {
	const opts = answer?.question?.options || [];
	const selectedId = answer?.selectedOptionId;
	const idx = opts.findIndex(option => option.id === selectedId);
	const text = answer?.selectedOption?.text ?? '—';
	if (idx >= 0) return `${String.fromCharCode(65 + idx)}. ${text}`;
	return text;
}

function correctOptionText(answer) {
	const opts = answer?.question?.options || [];
	const idx = opts.findIndex(option => option.isCorrect);
	if (idx < 0) return '—';
	const letter = String.fromCharCode(65 + idx);
	return `${letter}. ${opts[idx].text}`;
}

export function groupAnswersByCaseStudy(answers = []) {
	const list = Array.isArray(answers) ? answers : [];
	const groups = [];
	let i = 0;
	let caseStudyNum = 0;
	while (i < list.length) {
		const answer = list[i];
		const parentId = answer?.question?.parentId;
		if (parentId && answer?.question?.parent) {
			caseStudyNum += 1;
			const group = {
				type: 'vignette',
				parentId,
				vignetteText: answer.question.parent.vignetteText || '',
				parentType: answer.question.parent.type,
				caseStudyNum,
				answers: []
			};
			while (i < list.length && list[i]?.question?.parentId === parentId) {
				group.answers.push(list[i]);
				i += 1;
			}
			groups.push(group);
		} else {
			caseStudyNum += 1;
			groups.push({ type: 'single', caseStudyNum, answers: [answer] });
			i += 1;
		}
	}
	return groups;
}

export function ExamReviewList({ answers = [], aiHints = {}, startNumber = 1 }) {
	const answerGroups = useMemo(
		() => numberReviewGroups(groupAnswersByCaseStudy(answers), startNumber),
		[answers, startNumber]
	);
	const [revisionBusy, setRevisionBusy] = useState(() => new Set());
	const [revisionAdded, setRevisionAdded] = useState(() => new Set());

	const addToRevision = async questionId => {
		if (!questionId || revisionBusy.has(questionId) || revisionAdded.has(questionId)) return;
		setRevisionBusy(previous => new Set(previous).add(questionId));
		try {
			await api.post('/api/exams/revision', { questionId, priority: 2 });
			setRevisionAdded(previous => new Set(previous).add(questionId));
			message.success('Added to revision list');
		} catch (error) {
			message.error(error?.response?.data?.error || 'Failed to add to revision list');
		} finally {
			setRevisionBusy(previous => {
				const next = new Set(previous);
				next.delete(questionId);
				return next;
			});
		}
	};

	return (
		<div className="exam-paper">
			{answerGroups.map((group) => {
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
										<Typography.Text className="text-sm font-semibold text-white/90">Case Study {group.caseStudyNum}</Typography.Text>
									</div>
								</div>
								<div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200">
									<div className="exam-rich-text prose prose-sm max-w-none text-slate-700" dangerouslySetInnerHTML={{ __html: formatProseWithMath(group.vignetteText || '') }} />
								</div>
							</>
						)}
						<div className="divide-y divide-slate-200">
							{group.answers.map((a, subIdx) => {
								const constructed = isConstructed(a);
								const maxMarks = a?.question?.marks ?? 1;
								const correct = constructed ? (a.marksAwarded != null && a.marksAwarded >= maxMarks) : (a.isCorrect === true);
								const failed = !constructed ? !a.isCorrect : (a.marksAwarded != null && a.marksAwarded < maxMarks);
								const correctText = correctOptionText(a);
								const yourText = constructed ? (a?.textAnswer ?? '—') : yourOptionText(a);
								const keyFormulas = a?.question?.keyFormulas;
								const workedSolution = a?.question?.workedSolution;
								const traceSection = a?.question?.traceSection;
								const tracePage = a?.question?.tracePage;
								const hasExplanation = keyFormulas || workedSolution || traceSection || tracePage || a?.question?.correctAnswerExplanation || a?.question?.incorrectOptionsExplanation || a?.question?.commonMistake || a?.question?.conceptsTested;
								const marksAwarded = a?.marksAwarded;
								const questionId = a?.question?.id;
								const inRevision = questionId && revisionAdded.has(questionId);

								return (
									<div key={a.id || subIdx} className="exam-review-question" style={{ borderLeftWidth: 4, borderLeftColor: correct ? '#22c55e' : (constructed && marksAwarded == null ? '#eab308' : '#ef4444') }}>
										<div className="flex items-start gap-3 mb-2">
											<div className="flex-shrink-0 min-w-7 h-7 px-1.5 rounded-lg flex items-center justify-center text-white font-semibold text-sm bg-slate-600">{formatQuestionNumber(a.questionNumber)}</div>
											<div className="flex-1 min-w-0">
												<div className="exam-stem-text exam-rich-text prose prose-sm question-preview-content text-slate-700 max-w-none" dangerouslySetInnerHTML={{ __html: formatProseWithMath(prepareQuestionStem(a?.question?.stem || '')) }} />
											</div>
										</div>
										<div className="exam-review-answer-box rounded-lg bg-slate-50 border border-slate-200">
											<div className="flex items-start gap-2">
												{constructed ? (marksAwarded != null ? <CheckCircleOutlined className="text-green-600 mt-0.5 text-lg flex-shrink-0" /> : <Tag color="gold" className="flex-shrink-0">Pending</Tag>) : correct ? <CheckCircleOutlined className="text-green-600 mt-0.5 text-lg flex-shrink-0" /> : <CloseCircleOutlined className="text-red-500 mt-0.5 text-lg flex-shrink-0" />}
												<div className="flex-1 min-w-0">
													<Typography.Text type="secondary" className="text-xs uppercase tracking-wide">Your answer</Typography.Text>
													{constructed ? <div className="mt-1 text-slate-800 whitespace-pre-wrap">{yourText}</div> : <div className="exam-rich-text mt-1 prose prose-sm question-preview-content max-w-none" dangerouslySetInnerHTML={{ __html: safeHtml(yourText) || '—' }} />}
												</div>
											</div>
										</div>
										{constructed && marksAwarded != null && (<div className="mt-3 flex items-center gap-2"><Tag color="green">Points: {marksAwarded} / {maxMarks}</Tag></div>)}
										{constructed && marksAwarded == null && (
											<div className="mt-3 flex items-center gap-2"><Tag color="gold">Awaiting marking</Tag></div>
										)}
										{!constructed && !correct && correctText && (
											<div className="mt-1.5 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
												<Typography.Text strong className="text-emerald-800 text-sm">Correct answer</Typography.Text>
												<div className="exam-rich-text mt-1 prose prose-sm question-preview-content text-emerald-900 max-w-none" dangerouslySetInnerHTML={{ __html: safeHtml(correctText) }} />
											</div>
										)}
										{failed && (
											<div className="mt-1.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
												<Typography.Text strong className="text-slate-700 text-xs uppercase tracking-wide block mb-2">Additional Info</Typography.Text>
												<Space direction="vertical" size={8} style={{ width: '100%' }}>
													{a?.question?.los && (
														<div>
															<Typography.Text type="secondary" className="text-xs">LOS</Typography.Text>
															<div className="text-slate-800 text-sm mt-0.5">{a.question.los}</div>
														</div>
													)}
													{a?.question?.topic?.name && (
														<div>
															<Typography.Text type="secondary" className="text-xs">Topic</Typography.Text>
															<div className="text-slate-800 text-sm mt-0.5">{a.question.topic.name}</div>
														</div>
													)}
													{a?.question?.topic?.moduleName && (
														<div>
															<Typography.Text type="secondary" className="text-xs">Learning Module</Typography.Text>
															<div className="text-slate-800 text-sm mt-0.5">{a.question.topic.moduleName}</div>
														</div>
													)}
													{tracePage && (
														<div>
															<Typography.Text type="secondary" className="text-xs">Page in Curriculum</Typography.Text>
															<div className="text-slate-800 text-sm mt-0.5">Page {tracePage}</div>
														</div>
													)}
													{hasMilvenNotesAcademicContext(a?.question) && (
														<Space wrap size={8}>
															<MilvenNotesButton
																question={a.question}
																className="rounded-xl mt-2"
																style={{ background: '#f0f4f8', borderColor: '#cbd5e1', color: '#102540' }}
															/>
															<MilvenSlidesButton
																question={a.question}
																className="rounded-xl mt-2"
																style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}
															/>
														</Space>
													)}
													{questionId && (
														<Button
															size="small"
															icon={<StarOutlined />}
															loading={revisionBusy.has(questionId)}
															disabled={inRevision}
															onClick={() => addToRevision(questionId)}
															className="rounded-lg"
															style={{
																background: inRevision ? '#f0fdf4' : '#f0f9ff',
																borderColor: inRevision ? '#86efac' : '#bae6fd',
																color: inRevision ? '#15803d' : '#0284c7'
															}}
														>
															{inRevision ? 'Added to Revision List' : 'Add to Revision List'}
														</Button>
													)}
												</Space>
											</div>
										)}
										{failed && (<AIHelpPanel questionId={a?.question?.id} selectedOptionId={a?.selectedOptionId} selectedOptionText={a?.selectedOption?.text} textAnswer={constructed ? a?.textAnswer : undefined} mode="result_review" />)}
										{failed && aiHints[a.id]?.hint && !hasExplanation && (
											<div className="mt-2 p-2.5 rounded-xl border border-violet-200 bg-violet-50/80">
												<div className="flex items-center gap-2 mb-2"><RobotOutlined className="text-violet-600" /><Typography.Text strong className="text-violet-800">AI hint</Typography.Text></div>
												<div className="text-slate-800 text-sm">{aiHints[a.id].hint}</div>
											</div>
										)}
										{hasExplanation && (
											<div className="mt-2">
												{failed ? (
													<div className="rounded-xl border-2 border-amber-200 bg-amber-50/80 overflow-hidden">
														<div className="px-4 py-2 bg-amber-100 border-b border-amber-200 flex items-center gap-2"><RocketOutlined className="text-amber-700" /><Typography.Text strong className="text-amber-900">Learn from this question</Typography.Text></div>
														<div className="p-3 space-y-3">
															{(traceSection || tracePage) && (<div><Typography.Text strong className="text-purple-700 text-sm">Reference</Typography.Text><div className="text-slate-700 mt-1">{traceSection && <span>{traceSection}</span>}{traceSection && tracePage && <span>, </span>}{tracePage && <span>Page {tracePage}</span>}</div></div>)}
															{keyFormulas && (<div><div className="flex items-center gap-2 mb-2"><CalculatorOutlined className="text-blue-600" /><Typography.Text strong className="text-blue-800">Key Formula(s)</Typography.Text></div><div className="exam-rich-text prose prose-sm question-preview-content p-3 rounded-lg bg-blue-50/80 border border-blue-200 text-slate-800 max-w-none" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(keyFormulas) }} /></div>)}
															{workedSolution && (<div><div className="flex items-center gap-2 mb-2"><BulbOutlined className="text-green-600" /><Typography.Text strong className="text-green-800">Worked Solution</Typography.Text></div><div className="exam-rich-text prose prose-sm question-preview-content p-3 rounded-lg bg-green-50/80 border border-green-200 text-slate-800 max-w-none" dangerouslySetInnerHTML={{ __html: formatProseWithMath(workedSolution) }} /></div>)}
															<ReviewDetails question={a?.question} />
															{hasMilvenNotesAcademicContext(a?.question) && (
																<div className="flex flex-wrap gap-2">
																	<MilvenNotesButton question={a.question} size="small" className="rounded-lg" style={{ background: '#f0f4f8', borderColor: '#cbd5e1', color: '#102540' }} />
																	<MilvenSlidesButton question={a.question} size="small" className="rounded-lg" style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }} />
																</div>
															)}
															{aiHints[a.id]?.hint && (<div><div className="flex items-center gap-2 mb-2"><RobotOutlined className="text-violet-600" /><Typography.Text strong className="text-violet-800">AI hint</Typography.Text></div><div className="p-4 rounded-lg bg-violet-50/80 border border-violet-200 text-slate-800 text-sm">{aiHints[a.id].hint}</div></div>)}
														</div>
													</div>
												) : (
													<Collapse size="small" className="bg-slate-50 rounded-lg border border-slate-200" items={[{ key: 'explanation', label: (<span className="flex items-center gap-2"><BulbOutlined className="text-slate-500" /><Typography.Text>View explanation</Typography.Text></span>), children: (<Space direction="vertical" size={8} style={{ width: '100%' }}>{(traceSection || tracePage) && (<div><Typography.Text strong className="text-purple-700 text-sm">Reference</Typography.Text><div className="text-slate-600 mt-1">{traceSection && <span>{traceSection}</span>}{traceSection && tracePage && <span>, </span>}{tracePage && <span>Page {tracePage}</span>}</div></div>)}{keyFormulas && (<div><Typography.Text strong className="text-blue-700 text-sm">Key Formula(s)</Typography.Text><div className="exam-rich-text prose prose-sm question-preview-content mt-1 p-3 rounded bg-blue-50/50 border border-blue-100" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(keyFormulas) }} /></div>)}{workedSolution && (<div><Typography.Text strong className="text-green-700 text-sm">Worked Solution</Typography.Text><div className="exam-rich-text prose prose-sm question-preview-content mt-1 p-3 rounded bg-green-50/50 border border-green-100" dangerouslySetInnerHTML={{ __html: formatProseWithMath(workedSolution) }} /></div>)}<ReviewDetails question={a?.question} />{hasMilvenNotesAcademicContext(a?.question) && (<div className="flex flex-wrap gap-2"><MilvenNotesButton question={a.question} size="small" className="rounded-lg" style={{ background: '#f0f4f8', borderColor: '#cbd5e1', color: '#102540' }} /><MilvenSlidesButton question={a.question} size="small" className="rounded-lg" style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }} /></div>)}</Space>) }]} />
												)}
											</div>
										)}
									</div>
								);
							})}
						</div>
					</Card>
				);
			})}
		</div>
	);
}
