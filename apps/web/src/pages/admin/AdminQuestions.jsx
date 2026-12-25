import React, { useEffect, useMemo, useState } from 'react';
import { Card, Form, Input, Button, Select, Space, Typography, Table, Upload, Modal, Drawer, Tag, Tooltip, Radio, Divider, Spin, Collapse, Tabs, InputNumber, Row, Col, Checkbox } from 'antd';
import { DownloadOutlined, UploadOutlined, PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, PictureOutlined, DeleteFilled, FilterOutlined, QuestionCircleOutlined, BookOutlined, SearchOutlined, CalendarOutlined, CheckCircleOutlined, DownOutlined, UpOutlined, RobotOutlined, ThunderboltOutlined, TagsOutlined } from '@ant-design/icons';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api, API_URL } from '../../lib/api';
import { formatDate } from '../../lib/dateFormat';
import { formatPoints } from '../../lib/points.js';
import { safeHtml, formatFormulaHtml, formatProseWithMath, cleanVignetteHtml } from '../../lib/formatFormula';
import { RichTextEditor } from '../../components/RichTextEditor.jsx';
import { ModuleNotesDrawer } from '../../components/ModuleNotesDrawer.jsx';
import AIQuestionEditModal from '../../components/AIQuestionEditModal.jsx';
import { DataTable } from '../../components/ui/data-table';
import { MilvenIconButton } from '../../components/ui/MilvenUI.jsx';
import { ModalInlineError } from '../../components/ui/modal-inline-error.jsx';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

function QuestionDetails({ question }) {
	if (!question) return null;
	const fields = [
		['Case-study title', question.caseStudyTitle],
		['Source set', question.sourceSetId],
		['Verification', question.answerVerificationStatus],
		['Correct answer explanation', question.correctAnswerExplanation],
		['Incorrect options explanation', question.incorrectOptionsExplanation],
		['Common mistake', question.commonMistake],
		['Concepts tested', question.conceptsTested],
		['Source concept', question.sourceConcept],
		['Verified concepts', (question.concepts || []).map(concept => concept.name || concept.id).join(', ')]
	].filter(([, value]) => value);
	if (!fields.length) return null;
	return (
		<div style={{ marginTop: 8, borderTop: '1px solid #f0f0f0', paddingTop: 8 }}>
			{fields.map(([label, value]) => (
				<div key={label} style={{ fontSize: 13, marginTop: 4 }}>
					<Typography.Text strong>{label}: </Typography.Text>
					<span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(value) }} />
				</div>
			))}
		</div>
	);
}

export function AdminQuestions() {
	const [form] = Form.useForm();
	const [bulkForm] = Form.useForm();
	const [searchParams, setSearchParams] = useSearchParams();
	const navigate = useNavigate();

	const [topics, setTopics] = useState([]);
	const [courses, setCourses] = useState([]);
	const [questions, setQuestions] = useState([]);
	const [loading, setLoading] = useState(false);
	const [bulkOpen, setBulkOpen] = useState(false);
	const [bulkResult, setBulkResult] = useState(null);
	const [bulkError, setBulkError] = useState('');
	const [bulkUploading, setBulkUploading] = useState(false);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewQuestion, setPreviewQuestion] = useState(null);
	const [previewLoading, setPreviewLoading] = useState(false);
	const [listTab, setListTab] = useState('all'); // 'all' | 'ai'
	const [aiGenerateModalOpen, setAiGenerateModalOpen] = useState(false);
	const [aiGenerateLoading, setAiGenerateLoading] = useState(false);
	const [aiGenerateError, setAiGenerateError] = useState('');
	const [aiGenerateCourseId, setAiGenerateCourseId] = useState('');
	const [aiGenerateVolumeId, setAiGenerateVolumeId] = useState('');
	const [aiGenerateModuleId, setAiGenerateModuleId] = useState('');
	const [curriculumDocs, setCurriculumDocs] = useState([]);
	const [aiModels, setAiModels] = useState([]);
	const [aiModelsLoading, setAiModelsLoading] = useState(false);
	const [aiProviders, setAiProviders] = useState([]);
	const [aiActiveProvider, setAiActiveProvider] = useState('openai');
	const [aiPreviewOpen, setAiPreviewOpen] = useState(false);
	const [aiPreview, setAiPreview] = useState(null);
	const [aiAcceptLoading, setAiAcceptLoading] = useState(false);
	const [aiSelectedIndices, setAiSelectedIndices] = useState([]);
	const [aiEditModal, setAiEditModal] = useState(null); // { type, bundleIdx, qIdx, value } or null
	const [aiQuestionEdit, setAiQuestionEdit] = useState(null); // { bundleIdx, qIdx } for the full-question editor
	const [drawerMode, setDrawerMode] = useState('single'); // 'single' | 'bundle'
	const [aiForm] = Form.useForm();
	const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
	const [notesDrawerTopicId, setNotesDrawerTopicId] = useState(null);
	const [notesDrawerTopicName, setNotesDrawerTopicName] = useState(null);
	const openNotesDrawer = (topicId, topicName) => { setNotesDrawerTopicId(topicId); setNotesDrawerTopicName(topicName); setNotesDrawerOpen(true); };
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [total, setTotal] = useState(0); // underlying questions (for pagination)
	const [logicalTotal, setLogicalTotal] = useState(0); // vignette bundles + non-vignette
	const [showOptionalFields, setShowOptionalFields] = useState(false);
	const [vignettePanelsOpen, setVignettePanelsOpen] = useState([]);
	const [constructedPanelsOpen, setConstructedPanelsOpen] = useState([]);

	// Filters
	const [filtersVisible, setFiltersVisible] = useState(false);
	const [courseId, setCourseId] = useState(searchParams.get('courseId') || '');
	const [filterVolumeId, setFilterVolumeId] = useState(searchParams.get('volumeId') || '');
	const [filterModuleId, setFilterModuleId] = useState(searchParams.get('moduleId') || '');
	const [topicId, setTopicId] = useState(() => {
		const topicIds = searchParams.get('topicIds');
		const topicId = searchParams.get('topicId');
		if (topicIds) return topicIds.split(',').filter(Boolean);
		if (topicId) return topicId;
		return '';
	});
	const [difficulty, setDifficulty] = useState(() => {
		const difficulties = searchParams.get('difficulties');
		const difficulty = searchParams.get('difficulty');
		if (difficulties) return difficulties.split(',').filter(Boolean);
		if (difficulty) return difficulty;
		return '';
	});
	const [questionType, setQuestionType] = useState(() => {
		const types = searchParams.get('types');
		const type = searchParams.get('type');
		if (types) return types.split(',').filter(Boolean);
		if (type) return type;
		return '';
	});
	const [wording, setWording] = useState(searchParams.get('q') || '');

	const [volumes, setVolumes] = useState([]);

	const loadMeta = async () => {
		try {
			const [{ data: t }, { data: c }, { data: v }, { data: d }] = await Promise.all([
				api.get('/api/cms/topics'),
				api.get('/api/cms/courses'),
				api.get('/api/cms/volumes'),
				api.get('/api/cms/curriculum-documents')
			]);
			setTopics(t?.topics || []);
			setCourses(c?.courses || []);
			setVolumes(v?.volumes || []);
			setCurriculumDocs(Array.isArray(d?.documents) ? d.documents : []);
		} catch {
			setTopics([]);
			setCourses([]);
			setVolumes([]);
			setCurriculumDocs([]);
		}
	};

	const loadQuestions = async () => {
		if (loading) return;
		setLoading(true);
		try {
			const params = {
				page,
				pageSize,
				...(listTab === 'ai' ? { aiGenerated: true } : {}),
				...(courseId ? { courseId } : {}),
				...(filterVolumeId ? { volumeId: filterVolumeId } : {}),
				...(filterModuleId ? { moduleId: filterModuleId } : {}),
				...(topicId ? (Array.isArray(topicId) ? { topicIds: topicId.join(',') } : { topicId }) : {}),
				...(difficulty ? (Array.isArray(difficulty) ? { difficulties: difficulty.join(',') } : { difficulty }) : {}),
				...(questionType ? (Array.isArray(questionType) ? { types: questionType.join(',') } : { type: questionType }) : {}),
				...(wording ? { q: wording } : {})
			};
			const { data } = await api.get('/api/cms/questions', { params });
			console.log(data);
			setQuestions(data?.questions || []);
			setTotal(data?.total ?? 0);
			setLogicalTotal(data?.logicalTotal ?? data?.total ?? 0);
		} catch {
			setQuestions([]);
			setTotal(0);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		loadMeta();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		loadQuestions();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [page, pageSize, listTab, courseId, filterVolumeId, filterModuleId, topicId, difficulty, questionType, wording]);

	// Initialize from URL params on mount
	useEffect(() => {
		const drawerParam = searchParams.get('drawer');
		if (drawerParam === 'open') {
			setDrawerOpen(true);
		}
		const urlCourseId = searchParams.get('courseId');
		if (urlCourseId && !courseId) {
			setCourseId(urlCourseId);
			// Pre-populate course in drawer form
			form.setFieldsValue({ courseId: urlCourseId });
		}
		const urlTopicId = searchParams.get('topicId');
		const urlTopicIds = searchParams.get('topicIds');
		if (urlTopicIds && !topicId) {
			setTopicId(urlTopicIds.split(',').filter(Boolean));
		} else if (urlTopicId && !topicId) {
			setTopicId(urlTopicId);
		}
		const urlDifficulty = searchParams.get('difficulty');
		const urlDifficulties = searchParams.get('difficulties');
		if (urlDifficulties && !difficulty) {
			setDifficulty(urlDifficulties.split(',').filter(Boolean));
		} else if (urlDifficulty && !difficulty) {
			setDifficulty(urlDifficulty);
		}
		const urlWording = searchParams.get('q');
		if (urlWording && !wording) {
			setWording(urlWording);
		}
		const urlType = searchParams.get('type');
		const urlTypes = searchParams.get('types');
		if (urlTypes && !questionType) {
			setQuestionType(urlTypes.split(',').filter(Boolean));
		} else if (urlType && !questionType) {
			setQuestionType(urlType);
		}
		// Clean up drawer param from URL
		if (drawerParam === 'open') {
			const newParams = new URLSearchParams(searchParams);
			newParams.delete('drawer');
			setSearchParams(newParams, { replace: true });
		}
		// Only run on mount
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// State to track if filters should auto-apply
	const [applyFilters, setApplyFilters] = useState(false);

	// Debounced effect for filters to prevent excessive API calls
	useEffect(() => {
		if (!applyFilters) return; // Don't auto-apply until user clicks filter button or finishes typing
		const timeoutId = setTimeout(() => {
			const params = new URLSearchParams();
			if (courseId) params.set('courseId', courseId);
			if (Array.isArray(topicId) && topicId.length > 0) {
				params.set('topicIds', topicId.join(','));
			} else if (topicId && !Array.isArray(topicId)) {
				params.set('topicId', topicId);
			}
			if (Array.isArray(difficulty) && difficulty.length > 0) {
				params.set('difficulties', difficulty.join(','));
			} else if (difficulty && !Array.isArray(difficulty)) {
				params.set('difficulty', difficulty);
			}
			if (Array.isArray(questionType) && questionType.length > 0) {
				params.set('types', questionType.join(','));
			} else if (questionType && !Array.isArray(questionType)) {
				params.set('type', questionType);
			}
			if (wording) params.set('q', wording);
			// Build current params string (excluding drawer)
			const currentParamsStr = Array.from(searchParams.entries())
				.filter(([key]) => key !== 'drawer')
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, val]) => `${key}=${val}`)
				.join('&');
			const newParamsStr = Array.from(params.entries())
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, val]) => `${key}=${val}`)
				.join('&');
			if (currentParamsStr !== newParamsStr) {
				setSearchParams(params, { replace: true });
			}
			if (page !== 1) {
				setPage(1);
			} else {
				loadQuestions();
			}
			setApplyFilters(false);
		}, 500); // 500ms debounce

		return () => clearTimeout(timeoutId);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [applyFilters, courseId, topicId, difficulty, questionType, wording]);

	// Auto-apply filters for wording (search input) as user types
	useEffect(() => {
		const timeoutId = setTimeout(() => {
			if (wording !== undefined) {
				setApplyFilters(true);
			}
		}, 800); // Longer debounce for search
		return () => clearTimeout(timeoutId);
	}, [wording]);

	const filterVolumeOptions = useMemo(() => {
		if (!courseId) return [];
		const filteredTopics = topics.filter(t => t.courseId === courseId);
		const volumeIds = Array.from(new Set(filteredTopics.map(t => t.module?.volumeId).filter(Boolean)));
		return volumeIds
			.map(vid => {
				const vol = (volumes || []).find(v => v.id === vid);
				return vol ? { value: vol.id, label: vol.description ? `${vol.name} - ${vol.description}` : vol.name } : null;
			})
			.filter(Boolean);
	}, [topics, volumes, courseId]);

	const filterModuleOptions = useMemo(() => {
		let filtered = courseId ? topics.filter(t => t.courseId === courseId) : [];
		if (filterVolumeId) {
			filtered = filtered.filter(t => t.module?.volumeId === filterVolumeId);
		}
		const moduleMap = new Map();
		filtered.forEach(t => {
			if (t.module?.id && !moduleMap.has(t.module.id)) {
				moduleMap.set(t.module.id, { value: t.module.id, label: t.module.name || t.module.id });
			}
		});
		return Array.from(moduleMap.values());
	}, [topics, courseId, filterVolumeId]);

	const filteredTopicOptions = useMemo(() => {
		let filtered = courseId
			? topics.filter(t => t.courseId === courseId)
			: topics;
		if (filterVolumeId) {
			filtered = filtered.filter(t => t.module?.volumeId === filterVolumeId);
		}
		if (filterModuleId) {
			filtered = filtered.filter(t => t.moduleId === filterModuleId || t.module?.id === filterModuleId);
		}
		return filtered.map(t => ({ value: t.id, label: t.name }));
	}, [topics, courseId, filterVolumeId, filterModuleId]);

	const filteredCoursesOptions = useMemo(() => {
		return (courses || [])
			.slice()
			.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
			.map(c => ({ value: c.id, label: `${c.name} (${c.level})` }));
	}, [courses]);

	const selectedDrawerCourseId = Form.useWatch('courseId', form);
	const selectedDrawerVolumeId = Form.useWatch('volumeId', form);
	const selectedDrawerModuleId = Form.useWatch('learningModuleId', form);
	const drawerVolumeOptions = useMemo(() => {
		const filteredTopics = selectedDrawerCourseId
			? topics.filter(t => t.courseId === selectedDrawerCourseId || t.course?.id === selectedDrawerCourseId)
			: [];
		const volumeIds = Array.from(new Set(filteredTopics.map(t => t.module?.volumeId).filter(Boolean)));
		return volumeIds
			.map((volumeId) => {
				const volume = (volumes || []).find((v) => v.id === volumeId);
				return volume ? { value: volume.id, label: volume.description ? `${volume.name} - ${volume.description}` : volume.name } : null;
			})
			.filter(Boolean);
	}, [topics, volumes, selectedDrawerCourseId]);
	const drawerModuleOptions = useMemo(() => {
		let filtered = selectedDrawerCourseId
			? topics.filter(t => t.courseId === selectedDrawerCourseId || t.course?.id === selectedDrawerCourseId)
			: [];
		if (selectedDrawerVolumeId) {
			filtered = filtered.filter(t => t.module?.volumeId === selectedDrawerVolumeId);
		}
		const moduleMap = new Map();
		filtered.forEach(t => {
			if (t.module?.id && !moduleMap.has(t.module.id)) {
				moduleMap.set(t.module.id, { value: t.module.id, label: t.module.name || t.module.id });
			}
		});
		return Array.from(moduleMap.values());
	}, [topics, selectedDrawerCourseId, selectedDrawerVolumeId]);
	const drawerTopicOptions = useMemo(() => {
		let filtered = selectedDrawerCourseId
			? topics.filter(t => t.courseId === selectedDrawerCourseId || t.course?.id === selectedDrawerCourseId)
			: topics;
		if (selectedDrawerVolumeId) {
			filtered = filtered.filter((t) => t.module?.volumeId === selectedDrawerVolumeId);
		}
		if (selectedDrawerModuleId) {
			filtered = filtered.filter((t) => t.moduleId === selectedDrawerModuleId || t.module?.id === selectedDrawerModuleId);
		}
		return filtered.map(t => ({ value: t.id, label: t.name }));
	}, [topics, selectedDrawerCourseId, selectedDrawerVolumeId, selectedDrawerModuleId]);

	const selectedDrawerTopicIds = Form.useWatch('topicIds', form);
	const drawerConceptOptions = useMemo(() => {
		const tIds = Array.isArray(selectedDrawerTopicIds) ? selectedDrawerTopicIds : (selectedDrawerTopicIds ? [selectedDrawerTopicIds] : []);
		if (tIds.length === 0) return [];
		const concepts = [];
		tIds.forEach(tid => {
			const topic = (topics || []).find(t => t.id === tid);
			if (topic?.concepts) {
				topic.concepts.forEach(c => concepts.push({ value: c.id, label: `${c.name}${topic.name ? ` (${topic.name})` : ''}` }));
			}
		});
		return concepts;
	}, [topics, selectedDrawerTopicIds]);

	// Restrict question types in the manual "Add Question" drawer based on selected course level
	const drawerQuestionTypeOptions = useMemo(() => {
		if (!selectedDrawerCourseId) {
			return [
				{ value: 'MCQ', label: 'MCQ' },
				{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
				{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed Response' }
			];
		}
		const course = (courses || []).find(c => c.id === selectedDrawerCourseId);
		const level = course?.level;
		if (level === 'LEVEL1') {
			return [{ value: 'MCQ', label: 'MCQ' }];
		}
		if (level === 'LEVEL2') {
			return [{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' }];
		}
		if (level === 'LEVEL3') {
			return [
				{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
				{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed Response' }
			];
		}
		return [
			{ value: 'MCQ', label: 'MCQ' },
			{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
			{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed Response' }
		];
	}, [courses, selectedDrawerCourseId]);

	const selectedTopic = useMemo(() => (topics || []).find(t => t.id === topicId) || null, [topics, topicId]);

	// Watch AI form topicIds so the concept options are reactive when topics change
	const aiFormTopicIds = Form.useWatch('topicIds', aiForm);
	const aiConceptOptions = useMemo(() => {
		const tIds = Array.isArray(aiFormTopicIds) && aiFormTopicIds.length > 0 ? aiFormTopicIds : [];
		// Only show concepts when at least one topic is selected
		if (tIds.length === 0) return [];
		const concepts = [];
		tIds.forEach(tid => {
			const topic = (topics || []).find(t => t.id === tid);
			if (topic?.concepts) {
				topic.concepts.forEach(c => concepts.push({ value: c.id, label: `${c.name} (${topic.name})` }));
			}
		});
		return concepts;
	}, [topics, aiFormTopicIds]);

	// Restrict AI "Generate questions" type list based on selected course level
	const aiQuestionTypeOptions = useMemo(() => {
		if (!aiGenerateCourseId) {
			return [
				{ value: 'MCQ', label: 'MCQ' },
				{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
				{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed response' }
			];
		}
		const course = (courses || []).find(c => c.id === aiGenerateCourseId);
		const level = course?.level;
		if (level === 'LEVEL1') {
			return [{ value: 'MCQ', label: 'MCQ' }];
		}
		if (level === 'LEVEL2') {
			return [{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' }];
		}
		if (level === 'LEVEL3') {
			return [
				{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
				{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed response' }
			];
		}
		return [
			{ value: 'MCQ', label: 'MCQ' },
			{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
			{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed response' }
		];
	}, [courses, aiGenerateCourseId]);

	// Sync form questionType when available options change (ensures value matches label)
	useEffect(() => {
		if (aiQuestionTypeOptions.length > 0) {
			const currentVal = aiForm.getFieldValue('questionType');
			const validValues = aiQuestionTypeOptions.map(o => o.value);
			if (!validValues.includes(currentVal)) {
				aiForm.setFieldsValue({ questionType: validValues[0] });
			}
		}
	}, [aiQuestionTypeOptions, aiForm]);

	const submit = async (values, mode = 'close') => {
		try {
			setSubmitting(true);
			const chosenTopicIds = Array.isArray(values.topicIds) ? values.topicIds : (values.topicIds ? [values.topicIds] : []);
			if (chosenTopicIds.length === 0) { toast.error('Select at least one topic'); return; }
			const t = (topics || []).find(x => x.id === chosenTopicIds[0]);

			// Constructed Response bundle: case study parent + sub-questions created in one call
			if (values.type === 'CONSTRUCTED_RESPONSE' && values.bundleMode === 'bundle') {
				const caseStudyText = String(values.caseStudyText || '').trim();
				const subs = Array.isArray(values.constructedSubQuestions)
					? values.constructedSubQuestions
						.map(s => ({
							stem: String(s?.stem || '').trim(),
							marks: s?.marks != null && String(s.marks).trim() !== '' ? Number(s.marks) : 1
						}))
						.filter(s => s.stem.length >= 5)
					: [];
				if (caseStudyText.length < 5) {
					toast.error('Case Study Description is required');
					return;
				}
				if (subs.length === 0) {
					toast.error('Add at least one sub question');
					return;
				}

				await api.post('/api/cms/questions', {
					stem: '(Case study parent)',
					type: 'CONSTRUCTED_RESPONSE',
					level: t?.level ?? 'LEVEL1',
					difficulty: values.difficulty,
					topicIds: chosenTopicIds,
					conceptIds: Array.isArray(values.conceptIds) ? values.conceptIds : [],
					marks: 1,
					vignetteText: caseStudyText,
					subQuestions: subs,
					qid: values.qid || null,
					los: values.los || null,
					traceSection: values.traceSection || null,
					tracePage: values.tracePage || null,
					keyFormulas: values.keyFormulas || null,
					workedSolution: values.workedSolution || null
				});

				toast.success(`Created ${subs.length} sub question${subs.length > 1 ? 's' : ''} under one case study`);
				form.resetFields();
				setShowOptionalFields(false);
				setDrawerOpen(false);
				setConstructedPanelsOpen([]);
				loadQuestions();
				return;
			}
			// Vignette MCQ: parent + sub-questions created in one call
			if (values.type === 'VIGNETTE_MCQ' && Array.isArray(values.vignetteQuestions) && values.vignetteQuestions.length > 0) {
				const subQuestions = values.vignetteQuestions
					.filter(qItem => qItem && qItem.stem)
					.map(qItem => ({
						stem: qItem.stem,
						marks: values.marks ? Number(values.marks) : 1,
						options: (qItem.options || []).map(o => ({ text: o.text, isCorrect: !!o.isCorrect }))
					}));
				if (subQuestions.length === 0) {
					toast.error('Add at least one vignette question');
					return;
				}
				await api.post('/api/cms/questions', {
					stem: '(Vignette parent)',
					type: 'VIGNETTE_MCQ',
					level: t?.level ?? 'LEVEL1',
					difficulty: values.difficulty,
					topicIds: chosenTopicIds,
					conceptIds: Array.isArray(values.conceptIds) ? values.conceptIds : [],
					marks: 1,
					vignetteText: values.vignetteText || '',
					subQuestions,
					qid: values.qid || null,
					los: values.los || null,
					traceSection: values.traceSection || null,
					tracePage: values.tracePage || null,
					keyFormulas: values.keyFormulas || null,
					workedSolution: values.workedSolution || null
				});
				toast.success(`Created vignette with ${subQuestions.length} question${subQuestions.length > 1 ? 's' : ''}`);
				form.resetFields();
				setShowOptionalFields(false);
				setDrawerOpen(false);
				loadQuestions();
				return;
			}

			// Default single-question path (MCQ / standalone Constructed)
			const payload = {
				stem: values.stem,
				type: values.type,
				level: t?.level ?? 'LEVEL1',
				difficulty: values.difficulty,
				topicIds: chosenTopicIds,
				conceptIds: Array.isArray(values.conceptIds) ? values.conceptIds : [],
				marks: values.marks ? Number(values.marks) : undefined,
				options: values.type !== 'CONSTRUCTED_RESPONSE'
					? (values.options || []).map(o => ({ text: o.text, isCorrect: !!o.isCorrect }))
					: [],
				qid: values.qid || null,
				los: values.los || null,
				traceSection: values.traceSection || null,
				tracePage: values.tracePage || null,
				keyFormulas: values.keyFormulas || null,
				workedSolution: values.workedSolution || null
			};
			await api.post('/api/cms/questions', payload);
			toast.success('Question created');

			form.resetFields();
			setShowOptionalFields(false);
			setDrawerOpen(false);

			loadQuestions();
		} catch (e) {
			toast.error(e?.response?.data?.error || 'Failed (admin only)');
		} finally {
			setSubmitting(false);
		}
	};

	const deleteQuestion = async (recordOrId) => {
		const questionId = typeof recordOrId === 'string' ? recordOrId : recordOrId?.id;
		if (!questionId) return;
		try {
			await api.delete(`/api/cms/questions/${questionId}`);
			toast.success('Question deleted');
			loadQuestions();
		} catch (e) {
			const errMsg = e?.response?.data?.error || e?.message || 'Delete failed';
			toast.error(typeof errMsg === 'string' ? errMsg : 'Delete failed - question may be used in exams');
		}
	};

	const openPreview = async (record) => {
		console.log(record);
		setPreviewOpen(true);
		setPreviewQuestion(null);
		setPreviewLoading(true);
		try {
			const { data } = await api.get(`/api/cms/questions/${record.id}`);
			const q = data.question;
			console.log(data);
			const hasChildren = Array.isArray(q?.children) && q.children.length > 0;
			if (hasChildren && q.type === 'VIGNETTE_MCQ') {
				setPreviewQuestion({
					mode: 'VIGNETTE_BUNDLE',
					parent: q,
					vignetteText: q.vignetteText || '',
					questions: q.children
				});
			} else if (hasChildren && q.type === 'CONSTRUCTED_RESPONSE') {
				setPreviewQuestion({
					mode: 'CONSTRUCTED_BUNDLE',
					vignetteText: q.vignetteText || '',
					questions: q.children
				});
			} else {
				setPreviewQuestion({
					mode: 'SINGLE',
					question: q
				});
			}
		} catch {
			toast.error('Failed to load question');
			setPreviewOpen(false);
		} finally {
			setPreviewLoading(false);
		}
	};

	const downloadTemplate = async () => {
		try {
			const res = await api.get('/api/cms/questions/template.xlsx', { responseType: 'blob' });
			const blob = new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
			const url = window.URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = 'question_template.xlsx';
			a.click();
			window.URL.revokeObjectURL(url);
		} catch {
			toast.error('Could not download template');
		}
	};

	const doBulkUpload = async (content, isExcel = false) => {
		try {
			setBulkUploading(true);
			setBulkError('');
			const payload = isExcel ? { xlsx: content } : { csv: content };
			const { data } = await api.post('/api/cms/questions/bulk-upload', payload);
			setBulkResult(data);
			toast.success(`Created ${data?.created ?? 0} questions`);
			loadQuestions();
		} catch (e) {
			const message = e?.response?.data?.error || 'Upload failed';
			setBulkError(message);
			toast.error(message);
		} finally {
			setBulkUploading(false);
		}
	};

	const fetchAiConfig = async () => {
		try {
			const { data } = await api.get('/api/settings/ai-config');
			setAiProviders(data.providers || []);
			const prov = data.activeProvider || 'openai';
			setAiActiveProvider(prov);
			if (!aiForm.getFieldValue('provider')) aiForm.setFieldsValue({ provider: prov });
			if (!aiForm.getFieldValue('model') && data.activeModel) aiForm.setFieldsValue({ model: data.activeModel });
			// auto-load models for active provider
			fetchAiModels(prov);
		} catch { /* ignore */ }
	};

	const fetchAiModels = async (provider) => {
		const prov = provider || aiForm.getFieldValue('provider') || aiActiveProvider || 'openai';
		setAiModelsLoading(true);
		setAiModels([]);
		try {
			const { data } = await api.get(`/api/settings/ai-models?provider=${prov}`);
			const all = data.models || [];
			// For OpenAI, filter to curated list of recommended models
			const filtered = prov === 'openai'
				? all.filter(m => ['gpt-5.5', 'gpt-5.5-pro', 'gpt-5.4-pro', 'o3', 'o1-pro', 'gpt-5.4', 'gpt-5.2-pro', 'gpt-5.2', 'gpt-4.1', 'gpt-4o', 'gpt-4-turbo', 'gpt-5-mini', 'gpt-5.4-mini', 'o4-mini', 'gpt-4.1-mini', 'gpt-4o-mini'].some(approved => m.id.startsWith(approved)))
				: all;
			setAiModels(filtered);
			// auto-set default if form doesn't have one yet
			if (!aiForm.getFieldValue('model') && filtered.length > 0) {
				aiForm.setFieldsValue({ model: filtered[0].id });
			}
		} catch {
			// silent — user can still type a model manually
		} finally {
			setAiModelsLoading(false);
		}
	};

	const doAiGenerate = async (values) => {
		try {
			setAiGenerateLoading(true);
			setAiGenerateError('');
			const apiKey = values.openaiApiKey?.trim();
			if (apiKey) {
				const prov = values.provider || aiActiveProvider || 'openai';
				const keySettingKey = prov === 'anthropic' ? 'ai.anthropic.apiKey' : 'ai.openai.apiKey';
				await api.put('/api/settings', { [keySettingKey]: apiKey });
				setAiModels([]); // clear cache so next open re-fetches for the new key
			}
			const diffs = Array.isArray(values.difficulties)
				? values.difficulties.filter(Boolean)
				: (values.difficulty ? [values.difficulty] : []);
			// Resolve topicIds: if none selected, auto-populate from course/volume/module filters
			let resolvedTopicIds = Array.isArray(values.topicIds) && values.topicIds.length > 0
				? values.topicIds
				: (values.topicId ? [values.topicId] : []);
			if (resolvedTopicIds.length === 0 && values.courseId) {
				let filtered = (topics || []).filter(t => t.courseId === values.courseId || t.course?.id === values.courseId);
				if (values.volumeId) filtered = filtered.filter(t => t.module?.volumeId === values.volumeId);
				const moduleFilter = values.aiModuleId || aiGenerateModuleId;
				if (moduleFilter) filtered = filtered.filter(t => t.moduleId === moduleFilter || t.module?.id === moduleFilter);
				resolvedTopicIds = filtered.map(t => t.id);
			}
			if (resolvedTopicIds.length === 0) {
				const message = 'No topics found for the selected filters. Please select at least one topic.';
				setAiGenerateError(message);
				toast.warning(message);
				setAiGenerateLoading(false);
				return;
			}
			const resolvedConceptIds = Array.isArray(values.conceptIds) && values.conceptIds.length > 0 ? values.conceptIds : undefined;
			const payload = {
				courseId: values.courseId,
				volumeId: values.volumeId || undefined,
				topicIds: resolvedTopicIds,
				conceptIds: resolvedConceptIds,
				questionType: values.questionType,
				constructedMode: values.questionType === 'CONSTRUCTED_RESPONSE' ? (values.constructedMode || 'bundle') : undefined,
				difficulties: diffs.length ? diffs : undefined,
				// Send the exact selected difficulty; when a single difficulty is chosen
				// it is sent as `difficulty` so the generator targets it precisely.
				difficulty: diffs.length === 1 ? diffs[0] : (!diffs.length && values.difficulty ? values.difficulty : undefined),
				count: values.count ?? 3,
				model: values.model || undefined,
				provider: values.provider || undefined
			};

			// Prefer preview flow (admin review before save)
			// Uses fetch+SSE so heartbeats keep the connection alive
			const previewController = new AbortController();
			// Rolling timeout: resets on every received chunk (heartbeats every 10s keep it alive)
			let previewTimeout = setTimeout(() => previewController.abort(), 120_000);
			const resetTimeout = () => { clearTimeout(previewTimeout); previewTimeout = setTimeout(() => previewController.abort(), 120_000); };
			try {
				const response = await fetch(`${API_URL}/api/cms/questions/generate-ai/preview`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'Authorization': `Bearer ${localStorage.getItem('token') || ''}`,
					},
					body: JSON.stringify(payload),
					signal: previewController.signal,
				});
				if (!response.ok) {
					const errBody = await response.json().catch(() => ({}));
					throw new Error(errBody?.error || `Server error ${response.status}`);
				}
				// Read the SSE stream: ignore :heartbeat comments, handle result/error events
				const reader = response.body.getReader();
				const decoder = new TextDecoder();
				let buffer = '';
				let data = null;
				let sseError = null;
				outer: while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					resetTimeout(); // keep alive as long as data flows
					buffer += decoder.decode(value, { stream: true });
					const parts = buffer.split('\n\n');
					buffer = parts.pop() ?? '';
					for (const part of parts) {
						if (part.startsWith('event: result\ndata: ')) {
							data = JSON.parse(part.slice('event: result\ndata: '.length));
							break outer;
						} else if (part.startsWith('event: error\ndata: ')) {
							const errObj = JSON.parse(part.slice('event: error\ndata: '.length));
							sseError = errObj?.error || 'AI generation failed';
							break outer;
						}
					}
				}
				if (sseError) throw new Error(sseError);
				if (!data) throw new Error('No response received from server');
				// Strip stacked <br> / empty blocks from AI HTML before it is shown or saved
				const cleanGenerated = (g) => {
					if (!g) return g;
					const cc = (v) => (typeof v === 'string' ? cleanVignetteHtml(v) : v);
					const cleanSub = (sq) => {
						const n = { ...sq };
						['stem', 'explanation', 'workedSolution', 'keyFormulas', 'questionGuidelines', 'output']
							.forEach(f => { if (typeof n[f] === 'string' && n[f]) n[f] = cc(n[f]); });
						if (Array.isArray(n.options)) n.options = n.options.map(o => ({ ...o, text: cc(o.text) }));
						return n;
					};
					if (Array.isArray(g.bundles)) {
						return { ...g, bundles: g.bundles.map(b => ({
							...b,
							vignetteText: cc(b.vignetteText),
							questions: Array.isArray(b.questions) ? b.questions.map(cleanSub) : b.questions
						})) };
					}
					if (Array.isArray(g.items)) {
						return { ...g, items: g.items.map(it => ({
							...cleanSub(it),
							vignetteText: cc(it.vignetteText)
						})) };
					}
					return g;
				};
				const gen = cleanGenerated(data?.generated || null);
				setAiPreview({
					questionType: values.questionType,
					generated: gen,
					promptSent: data?.promptSent || ''
				});
				// bundles = array of case studies (for VIGNETTE_MCQ / constructed bundle)
				// items = flat array of questions (for MCQ / single constructed)
				const itemCount = Array.isArray(gen?.bundles)
					? gen.bundles.length
					: (gen?.items || []).length;
				setAiSelectedIndices(Array.from({ length: itemCount }, (_, i) => i));
				setAiPreviewOpen(true);
				clearTimeout(previewTimeout);
				return;
			} catch (previewErr) {
				clearTimeout(previewTimeout);
				// If the SSE preview fails, fall through to legacy direct-save endpoint
				if (previewErr?.message && previewErr.message !== 'No response received from server') {
					throw previewErr;
				}
			}

			const { data } = await api.post('/api/cms/questions/generate-ai', payload, { timeout: 600000 });
			console.log(data);
			toast.success(`Generated ${data?.created ?? 0} question(s)`);
			setAiGenerateModalOpen(false);
			setAiGenerateError('');
			setListTab('ai');
			setPage(1);
			loadQuestions();
		} catch (e) {
			const errMsg = e?.response?.data?.error
				|| e?.message
				|| (typeof e === 'string' ? e : 'AI generation failed');
			console.error('[AI Generate Error]', e);
			setAiGenerateError(errMsg);
			toast.error(errMsg, 8);
		} finally {
			setAiGenerateLoading(false);
		}
	};

	// Helper: change which option is correct in the AI preview
	const changePreviewCorrectOption = (bundleIdx, qIdx, optIdx) => {
		setAiPreview(prev => {
			if (!prev?.generated) return prev;
			const gen = JSON.parse(JSON.stringify(prev.generated));
			let opts;
			if (bundleIdx != null && gen.bundles?.[bundleIdx]?.questions?.[qIdx]) {
				opts = gen.bundles[bundleIdx].questions[qIdx].options;
			} else if (gen.items?.[qIdx]) {
				opts = gen.items[qIdx].options;
			}
			if (!Array.isArray(opts)) return prev;
			opts.forEach((o, i) => { o.isCorrect = i === optIdx; });
			return { ...prev, generated: gen };
		});
	};

	// Helper: edit option text in the AI preview
	const editPreviewOptionText = (bundleIdx, qIdx, optIdx, newText) => {
		setAiPreview(prev => {
			if (!prev?.generated) return prev;
			const gen = JSON.parse(JSON.stringify(prev.generated));
			let opts;
			if (bundleIdx != null && gen.bundles?.[bundleIdx]?.questions?.[qIdx]) {
				opts = gen.bundles[bundleIdx].questions[qIdx].options;
			} else if (gen.items?.[qIdx]) {
				opts = gen.items[qIdx].options;
			}
			if (!Array.isArray(opts) || !opts[optIdx]) return prev;
			opts[optIdx].text = newText;
			return { ...prev, generated: gen };
		});
	};

	// Helper: edit any text field in the AI preview (sub-question level)
	const editPreviewField = (bundleIdx, qIdx, field, newText) => {
		setAiPreview(prev => {
			if (!prev?.generated) return prev;
			const gen = JSON.parse(JSON.stringify(prev.generated));
			if (bundleIdx != null && gen.bundles?.[bundleIdx]?.questions?.[qIdx]) {
				gen.bundles[bundleIdx].questions[qIdx][field] = newText;
			} else if (gen.items?.[qIdx]) {
				gen.items[qIdx][field] = newText;
			}
			return { ...prev, generated: gen };
		});
	};

	// Helper: edit vignetteText in a bundle
	const editPreviewVignetteText = (bundleIdx, newText) => {
		setAiPreview(prev => {
			if (!prev?.generated) return prev;
			const gen = JSON.parse(JSON.stringify(prev.generated));
			if (gen.bundles?.[bundleIdx]) {
				gen.bundles[bundleIdx].vignetteText = newText;
			}
			return { ...prev, generated: gen };
		});
	};

	// Full-question editor state (used by Level 1 MCQ items AND Level 2/3 sub-questions)
	const editingQuestion = useMemo(() => {
		if (!aiQuestionEdit || !aiPreview?.generated) return null;
		const { bundleIdx, qIdx } = aiQuestionEdit;
		if (bundleIdx != null) return aiPreview.generated.bundles?.[bundleIdx]?.questions?.[qIdx] || null;
		return aiPreview.generated.items?.[qIdx] || null;
	}, [aiQuestionEdit, aiPreview]);

	const openQuestionEditor = (bundleIdx, qIdx) => setAiQuestionEdit({ bundleIdx, qIdx });

	const saveEditedQuestion = (updated) => {
		if (!aiQuestionEdit) return;
		const { bundleIdx, qIdx } = aiQuestionEdit;
		setAiPreview(prev => {
			if (!prev?.generated) return prev;
			const gen = JSON.parse(JSON.stringify(prev.generated));
			if (bundleIdx != null && gen.bundles?.[bundleIdx]?.questions?.[qIdx]) {
				gen.bundles[bundleIdx].questions[qIdx] = { ...gen.bundles[bundleIdx].questions[qIdx], ...updated };
			} else if (gen.items?.[qIdx]) {
				gen.items[qIdx] = { ...gen.items[qIdx], ...updated };
			}
			return { ...prev, generated: gen };
		});
		setAiQuestionEdit(null);
		toast.success('Question updated in preview');
	};

	const acceptAiPreview = async (indices) => {
		if (!aiPreview?.questionType || !aiPreview?.generated) return;
		const toSend = indices || aiSelectedIndices;
		if (!toSend || toSend.length === 0) {
			toast.warning('Select at least one question to add');
			return;
		}
		try {
			setAiAcceptLoading(true);
			const { data } = await api.post('/api/cms/questions/generate-ai/accept', {
				questionType: aiPreview.questionType,
				generated: aiPreview.generated,
				selectedIndices: toSend
			});
			console.log(data);
			const dupes = data?.skippedDuplicates || [];
			if (dupes.length > 0) {
				toast.warning(`Saved ${data?.created ?? 0} question(s). ${dupes.length} duplicate(s) skipped.`);
			} else {
				toast.success(`Saved ${data?.created ?? 0} AI question(s)`);
			}
			setAiPreviewOpen(false);
			setAiGenerateModalOpen(false);
			setAiPreview(null);
			setAiSelectedIndices([]);
			setListTab('ai');
			setPage(1);
			loadQuestions();
		} catch (e) {
			toast.error(e?.response?.data?.error || 'Failed to save generated questions');
		} finally {
			setAiAcceptLoading(false);
		}
	};

	const bundledQuestions = useMemo(() => {
		// Backend returns only top-level questions (parentId IS NULL) with _childCount.
		return questions.map(q => {
			const childCount = q._childCount || 0;
			if (childCount > 0 && q.type === 'VIGNETTE_MCQ') {
				return { ...q, _isVignetteBundle: true, _bundleCount: childCount };
			}
			if (childCount > 0 && q.type === 'CONSTRUCTED_RESPONSE') {
				return { ...q, _isConstructedBundle: true, _bundleCount: childCount };
			}
			return q;
		});
	}, [questions]);

	const [rowSelection, setRowSelection] = useState({});
	const selectedQuestions = useMemo(
		() => Object.keys(rowSelection).map(id => bundledQuestions.find(q => q.id === id)).filter(Boolean),
		[rowSelection, bundledQuestions]
	);

	const exportSelectedQuestions = () => {
		if (!selectedQuestions.length) return;
		const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
		const rows = [
			['Question', 'Type', 'Difficulty', 'Points', 'Topics', 'Concepts', 'Created'],
			...selectedQuestions.map(record => [
				(record.vignetteText || record.stem || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
				record.type,
				record.difficulty,
				record.marks || 1,
				(record.topics || []).map(topic => topic.name).join('; '),
				(record.concepts || []).map(concept => concept.name).join('; '),
				formatDate(record.createdAt, '')
			])
		];
		const csv = rows.map(row => row.map(escape).join(',')).join('\r\n');
		const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `milven-questions-${Date.now()}.csv`;
		link.click();
		URL.revokeObjectURL(url);
		toast.success(`Exported ${selectedQuestions.length} question${selectedQuestions.length === 1 ? '' : 's'}`);
	};

	const tableColumns = useMemo(() => [
		{
			accessorKey: 'stem',
			header: 'Question',
			size: 380,
			minSize: 300,
			enableSorting: false,
			cell: ({ row }) => {
				const record = row.original;
				const isVignette = record._isVignetteBundle;
				const isConstructedBundle = record._isConstructedBundle;
				const raw = (isVignette || isConstructedBundle) && record.vignetteText ? record.vignetteText : (record.stem || '');
				const plain = raw.replace(/<[^>]+>/g, '');
				const base = plain.length > 80 ? `${plain.substring(0, 80)}...` : plain;
				const text = isVignette
					? `Vignette (${record._bundleCount || 1} question${(record._bundleCount || 1) > 1 ? 's' : ''}): ${base}`
					: isConstructedBundle
						? `Case Study (${record._bundleCount || 1} question${(record._bundleCount || 1) > 1 ? 's' : ''}): ${base}`
						: base;
				return (
					<div className="flex items-start gap-3">
						<div className="icon-badge-sm icon-badge-purple flex-none">
							<QuestionCircleOutlined style={{ fontSize: 14 }} />
						</div>
						<div className="min-w-0">
							<Typography.Text style={{ display: 'block', color: '#1e293b' }}>{text}</Typography.Text>
							{record.qid && <Typography.Text type="secondary" style={{ fontSize: 11 }}>ID: {record.qid}</Typography.Text>}
						</div>
					</div>
				);
			}
		},
		{
			accessorKey: 'type',
			header: 'Type',
			size: 135,
			minSize: 120,
			enableSorting: false,
			cell: ({ row }) => {
				const record = row.original;
				const iconMap = { MCQ: <CheckCircleOutlined />, VIGNETTE_MCQ: <BookOutlined />, CONSTRUCTED_RESPONSE: <EditOutlined /> };
				return (
					<Space size={6} wrap>
						<Tag icon={iconMap[record.type]} color={record.type === 'MCQ' ? 'blue' : (record.type === 'VIGNETTE_MCQ' ? 'purple' : 'cyan')}>
							{record.type === 'CONSTRUCTED_RESPONSE' ? 'Constructed' : record.type}
						</Tag>
						{record.isAiGenerated && <Tag icon={<RobotOutlined />} color="purple">AI</Tag>}
					</Space>
				);
			}
		},
		{
			accessorKey: 'difficulty',
			header: 'Difficulty',
			size: 105,
			minSize: 95,
			enableSorting: false,
			cell: ({ row }) => (
				<Tag color={row.original.difficulty === 'EASY' ? 'success' : row.original.difficulty === 'MEDIUM' ? 'warning' : 'error'}>
					{row.original.difficulty}
				</Tag>
			)
		},
		{
			accessorKey: 'marks',
			header: 'Points',
			size: 70,
			minSize: 60,
			enableSorting: false,
			cell: ({ row }) => <Typography.Text strong style={{ color: '#3b82f6' }}>{row.original.marks || 1}</Typography.Text>
		},
		{
			id: 'topics',
			header: 'Topic(s)',
			size: 165,
			minSize: 140,
			enableSorting: false,
			cell: ({ row }) => {
				const record = row.original;
				const arr = Array.isArray(record.topics) && record.topics.length > 0
					? record.topics
					: (record.topicId ? [topics.find(t => t.id === record.topicId)].filter(Boolean) : []);
				if (arr.length === 0) return <Tag>—</Tag>;
				return (
					<span className="flex flex-wrap gap-0.5">
						{arr.slice(0, 2).map(t => (
							<Tag key={t.id} icon={<BookOutlined />} style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.name}>
								{t.name.length > 18 ? `${t.name.substring(0, 18)}…` : t.name}
							</Tag>
						))}
						{arr.length > 2 && <Tag>+{arr.length - 2}</Tag>}
					</span>
				);
			}
		},
		{
			id: 'concepts',
			header: 'Concept(s)',
			size: 145,
			minSize: 120,
			enableSorting: false,
			cell: ({ row }) => {
				const arr = Array.isArray(row.original.concepts) ? row.original.concepts : [];
				if (arr.length === 0) return <Tag>—</Tag>;
				return (
					<span className="flex flex-wrap gap-0.5">
						{arr.slice(0, 2).map(c => (
							<Tag key={c.id} icon={<TagsOutlined />} color="purple" style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.name}>
								{c.name.length > 16 ? `${c.name.substring(0, 16)}…` : c.name}
							</Tag>
						))}
						{arr.length > 2 && <Tag color="purple">+{arr.length - 2}</Tag>}
					</span>
				);
			}
		},
		{
			accessorKey: 'createdAt',
			header: 'Created',
			size: 110,
			minSize: 100,
			enableSorting: false,
			cell: ({ row }) => row.original.createdAt ? (
				<span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-[#64748b]">
					<CalendarOutlined />
					{formatDate(row.original.createdAt)}
				</span>
			) : '-'
		},
		{
			id: 'actions',
			header: 'Actions',
			size: 125,
			minSize: 115,
			enableSorting: false,
			enableHiding: false,
			cell: ({ row }) => (
				<Space size={8}>
					<MilvenIconButton
						label="Preview question"
						icon={<Eye size={17} strokeWidth={1.75} aria-hidden="true" />}
						onClick={() => openPreview(row.original)}
					/>
					<MilvenIconButton
						label="Edit question"
						icon={<Pencil size={17} strokeWidth={1.75} aria-hidden="true" />}
						onClick={() => navigate(`/admin/questions/${row.original.id}/edit`)}
					/>
					<MilvenIconButton
						label="Delete question"
						tone="delete"
						icon={<Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />}
						onClick={() => deleteQuestion(row.original)}
					/>
				</Space>
			)
		}
	], [topics, navigate]);

	// Check if any filters are active
	const hasActiveFilters = courseId || filterVolumeId || filterModuleId || (Array.isArray(topicId) ? topicId.length > 0 : topicId) || (Array.isArray(difficulty) ? difficulty.length > 0 : difficulty) || (Array.isArray(questionType) ? questionType.length > 0 : questionType) || wording;

	return (
		<Space key="admin-questions-page" direction="vertical" size={16} style={{ width: '100%' }}>
			{/* Page Header */}
			<div className="page-header">
				<div>
					<Typography.Title level={3} className="page-header-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
						<div className="icon-badge icon-badge-purple">
							<QuestionCircleOutlined style={{ fontSize: 20 }} />
						</div>
						Question Bank
					</Typography.Title>
					<Typography.Text type="secondary" className="page-header-subtitle">
						Manage exam questions, bulk upload, and organize by topic
					</Typography.Text>
				</div>
				<Space wrap size={10}>
					<Button
						icon={<DownloadOutlined />}
						onClick={downloadTemplate}
						style={{ borderRadius: 10 }}
					>
						Excel Template
					</Button>
					<Button
						icon={<UploadOutlined />}
						onClick={() => { setBulkError(''); setBulkOpen(true); setBulkResult(null); bulkForm.resetFields(); }}
						style={{ borderRadius: 10 }}
					>
						Bulk Upload
					</Button>
					<Button
						icon={<RobotOutlined />}
						onClick={() => {
							setAiGenerateError('');
							setAiGenerateModalOpen(true);
							setAiGenerateCourseId('');
							setAiGenerateVolumeId('');
							setAiGenerateModuleId('');
							aiForm.resetFields();
							aiForm.setFieldsValue({ questionType: 'MCQ', difficulties: ['MEDIUM'], count: 3, volumeId: undefined, aiModuleId: undefined, topicIds: undefined });
							fetchAiConfig();
						}}

					>
						Generate with AI
					</Button>
					<Button
						type="primary"
						icon={<PlusOutlined />}
						onClick={() => {
							setDrawerOpen(true);
							form.resetFields();
							setShowOptionalFields(false);
							form.setFieldsValue({ type: 'MCQ', difficulty: 'MEDIUM', marks: 1, options: [{ text: '', isCorrect: false }] });
						}}

					>
						Add Question
					</Button>
				</Space>
			</div>

			{/* Filter Toggle Button */}
			<div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
				<Button
					icon={<FilterOutlined />}
					onClick={() => setFiltersVisible(!filtersVisible)}
					type={hasActiveFilters ? 'primary' : 'default'}
					style={{ borderRadius: 10 }}
				>
					{filtersVisible ? 'Hide Filters' : 'Show Filters'}
					{hasActiveFilters && !filtersVisible && ' (Active)'}
				</Button>
				{hasActiveFilters && !filtersVisible && (
					<Button
						size="small"
						onClick={() => {
							setCourseId('');
							setTopicId('');
							setDifficulty('');
							setWording('');
							form.setFieldsValue({ courseId: undefined });
							setApplyFilters(true);
						}}
						style={{ borderRadius: 8 }}
					>
						Clear Filters
					</Button>
				)}
			</div>

			{/* Collapsible Filters */}
			{filtersVisible && (
				<Card size="small" className="modern-card">
					<Space wrap size={12}>
						<Form.Item label="Course" style={{ margin: 0 }}>
							<Select
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All courses"
								value={courseId || undefined}
								onChange={(v) => {
									setCourseId(v || '');
									setFilterVolumeId('');
									setFilterModuleId('');
									setTopicId('');
								}}
								options={filteredCoursesOptions}
								showSearch
								optionFilterProp="label"
							/>
						</Form.Item>
						<Form.Item label="Volume" style={{ margin: 0 }}>
							<Select
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All volumes"
								value={filterVolumeId || undefined}
								onChange={(v) => {
									setFilterVolumeId(v || '');
									setFilterModuleId('');
									setTopicId('');
								}}
								options={filterVolumeOptions}
								showSearch
								optionFilterProp="label"
								disabled={!courseId}
							/>
						</Form.Item>
						<Form.Item label="Learning Module" style={{ margin: 0 }}>
							<Select
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All modules"
								value={filterModuleId || undefined}
								onChange={(v) => {
									setFilterModuleId(v || '');
									setTopicId('');
								}}
								options={filterModuleOptions}
								showSearch
								optionFilterProp="label"
								disabled={!courseId}
							/>
						</Form.Item>
						<Form.Item label="Topic" style={{ margin: 0 }}>
							<Select
								mode="multiple"
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All topics"
								value={Array.isArray(topicId) ? topicId : (topicId ? [topicId] : [])}
								onChange={(v) => {
									setTopicId(Array.isArray(v) ? (v.length > 0 ? v : '') : (v || ''));
								}}
								options={filteredTopicOptions}
								showSearch
								optionFilterProp="label"
							/>
						</Form.Item>
						<Form.Item name="difficulty" label="Difficulty" style={{ margin: 0 }}>
							<Select
								mode="multiple"
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All"
								value={Array.isArray(difficulty) ? difficulty : (difficulty ? [difficulty] : [])}
								onChange={(v) => {
									setDifficulty(Array.isArray(v) ? (v.length > 0 ? v : '') : (v || ''));
								}}
								options={[
									{ value: 'EASY', label: 'Easy' },
									{ value: 'MEDIUM', label: 'Medium' },
									{ value: 'HARD', label: 'Hard' }
								]}
							/>
						</Form.Item>
						<Form.Item label="Question Type" style={{ margin: 0 }}>
							<Select
								mode="multiple"
								style={{ minWidth: 200, borderRadius: 10 }}
								allowClear
								placeholder="All types"
								value={Array.isArray(questionType) ? questionType : (questionType ? [questionType] : [])}
								onChange={(v) => {
									setQuestionType(Array.isArray(v) ? (v.length > 0 ? v : '') : (v || ''));
								}}
								options={[
									{ value: 'MCQ', label: 'MCQ' },
									{ value: 'VIGNETTE_MCQ', label: 'Vignette MCQ' },
									{ value: 'CONSTRUCTED_RESPONSE', label: 'Constructed' }
								]}
							/>
						</Form.Item>
						<Form.Item label="Search" style={{ margin: 0 }}>
							<Input
								style={{ minWidth: 200, borderRadius: 10 }}
								placeholder="Search in question text..."
								prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
								value={wording}
								onChange={(e) => setWording(e.target.value)}
							/>
						</Form.Item>
						<Button
							type="primary"
							onClick={() => setApplyFilters(true)}
							style={{ borderRadius: 10, background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)', border: 'none' }}
						>
							Apply Filters
						</Button>
						<Button
							onClick={() => {
								setCourseId('');
								setFilterVolumeId('');
								setFilterModuleId('');
								setTopicId('');
								setDifficulty('');
								setQuestionType('');
								setWording('');
								form.setFieldsValue({ courseId: undefined });
								setApplyFilters(true);
							}}
							style={{ borderRadius: 10 }}
						>
							Clear Filters
						</Button>
					</Space>
				</Card>
			)}

			{/* List view: All vs AI Generated */}
			<Tabs
				activeKey={listTab}
				onChange={(k) => { setListTab(k); setPage(1); }}
				items={[
					{ key: 'all', label: <span><QuestionCircleOutlined /> All questions</span> },
					{ key: 'ai', label: <span><RobotOutlined /> AI generated</span> }
				]}
				style={{ marginBottom: 0 }}
			/>

			{/* Questions Table — TanStack DataTable */}
			<div>
				<DataTable
					columns={tableColumns}
					data={bundledQuestions}
					loading={loading}
					getRowId={(row) => row.id}
					manualPagination
					pageCount={Math.max(1, Math.ceil(total / pageSize))}
					pagination={{ pageIndex: Math.max(0, page - 1), pageSize }}
					onPaginationChange={({ pageIndex, pageSize: nextSize }) => {
						setRowSelection({});
						if (nextSize !== pageSize) {
							setPageSize(nextSize);
							setPage(1);
							return;
						}
						setPage(pageIndex + 1);
					}}
					totalRows={total}
					searchValue={wording}
					onSearchChange={(value) => { setWording(value); setPage(1); }}
					searchPlaceholder="Search question text…"
					enableSelection
					rowSelection={rowSelection}
					onRowSelectionChange={setRowSelection}
					initialColumnVisibility={{ concepts: false, createdAt: false }}
					stickyHeader
					pageSizeOptions={[10, 20, 50, 100]}
					emptyTitle="No questions match these filters"
					emptyDescription="Adjust the filters or add a new question."
					toolbar={
						selectedQuestions.length > 0 ? (
							<Button size="small" icon={<DownloadOutlined />} onClick={exportSelectedQuestions} style={{ borderRadius: 10 }}>
								Export selected
							</Button>
						) : (
							<span className="text-xs text-muted-foreground">
								Showing {bundledQuestions.length} of {logicalTotal} questions
							</span>
						)
					}
				/>
			</div>

			<Modal
				title="Bulk Upload Questions (Excel/CSV)"
				open={bulkOpen}
				onCancel={() => { if (!bulkUploading) { setBulkOpen(false); setBulkError(''); } }}
				closable={!bulkUploading}
				maskClosable={false}
				onOk={() => {
					const csv = bulkForm.getFieldValue('csv');
					const xlsx = bulkForm.getFieldValue('xlsx');
					if (!csv && !xlsx) {
						const message = 'Upload an Excel file or paste CSV content.';
						setBulkError(message);
						toast.error(message);
						return;
					}
					if (xlsx) {
						doBulkUpload(xlsx, true);
					} else {
						doBulkUpload(csv, false);
					}
				}}
				okText={bulkUploading ? 'Uploading...' : 'Upload'}
				okButtonProps={{ loading: bulkUploading, style: { background: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)', border: 'none', borderRadius: 8 } }}
				cancelButtonProps={{ disabled: bulkUploading, style: { borderRadius: 8 } }}
				className="modern-modal"
			>
				<ModalInlineError message={bulkError} />
				<Spin spinning={bulkUploading} tip="Uploading questions...">
					<Form form={bulkForm} layout="vertical" onValuesChange={() => { if (bulkError) setBulkError(''); }}>
						<Form.Item label="Upload Excel File (Recommended)" name="xlsx">
							<Upload
								beforeUpload={(file) => {
									const reader = new FileReader();
									reader.onload = (e) => {
										const base64 = btoa(
											new Uint8Array(e.target?.result).reduce((data, byte) => data + String.fromCharCode(byte), '')
										);
										bulkForm.setFieldsValue({ xlsx: base64, csv: '' });
									};
									reader.readAsArrayBuffer(file);
									return false;
								}}
								maxCount={1}
								accept=".xlsx,.xls"
								disabled={bulkUploading}
							>
								<Button icon={<UploadOutlined />} disabled={bulkUploading}>Select Excel File (.xlsx)</Button>
							</Upload>
						</Form.Item>
						<Divider plain>Or paste CSV</Divider>
						<Form.Item label="Paste CSV Content" name="csv">
							<Input.TextArea rows={6} placeholder="Paste CSV here..." onChange={() => bulkForm.setFieldsValue({ xlsx: '' })} disabled={bulkUploading} />
						</Form.Item>
					</Form>
				</Spin>

				{bulkResult && (
					<div style={{ marginTop: 12 }}>
						<Typography.Text strong>Result</Typography.Text>
						<div>Created: {bulkResult.created ?? 0}</div>
						{(bulkResult.errors || []).length > 0 && (
							<div style={{ marginTop: 8 }}>
								<Typography.Text type="danger">Errors</Typography.Text>
								<Table
									rowKey={(r) => `${r.row}-${r.error}`}
									dataSource={bulkResult.errors}
									pagination={{ pageSize: 5 }}
									columns={[
										{ title: 'Row', dataIndex: 'row', width: 80 },
										{ title: 'Error', dataIndex: 'error' }
									]}
								/>
							</div>
						)}
					</div>
				)}
			</Modal>

			{/* Generate questions with AI */}
			<Modal
				title={<span><RobotOutlined style={{ marginRight: 8 }} />Generate questions with AI</span>}
				open={aiGenerateModalOpen}
				onCancel={() => { if (!aiGenerateLoading) { setAiGenerateModalOpen(false); setAiGenerateError(''); } }}
				closable={!aiGenerateLoading}
				maskClosable={false}
				footer={null}
				className="modern-modal"
				width={760}
			>
				<Form
					form={aiForm}
					layout="vertical"
					onFinish={doAiGenerate}
					onValuesChange={() => { if (aiGenerateError) setAiGenerateError(''); }}
					initialValues={{ questionType: 'MCQ', difficulties: ['MEDIUM'], count: 3, constructedMode: 'bundle' }}
				>
					<ModalInlineError message={aiGenerateError} />
					<Row gutter={16}>
						{/* Row 1: Course | Volume */}
						<Col span={12}>
							<Form.Item name="courseId" label="Course" rules={[{ required: true, message: 'Select a course' }]}>
								<Select
									placeholder="Select course"
									options={courses.map(c => ({ value: c.id, label: c.name }))}
									showSearch
									optionFilterProp="label"
									onChange={(v) => {
										setAiGenerateCourseId(v || '');
										setAiGenerateVolumeId('');
										setAiGenerateModuleId('');
										const selectedCourse = (courses || []).find(c => c.id === v);
										const lvl = selectedCourse?.level;
										const defaultType = (lvl === 'LEVEL2' || lvl === 'LEVEL3') ? 'VIGNETTE_MCQ' : 'MCQ';
										aiForm.setFieldsValue({ volumeId: undefined, aiModuleId: undefined, topicIds: undefined, topicId: undefined, questionType: defaultType });
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="volumeId" label="Volume">
								<Select
									allowClear
									placeholder="Select volume"
									showSearch
									optionFilterProp="label"
									options={(aiGenerateCourseId
										? (volumes || []).filter(v => (v.courseLinks || []).some(l => l.courseId === aiGenerateCourseId))
										: (volumes || [])
									).map(v => ({ value: v.id, label: v.description ? `${v.name} - ${v.description}` : v.name }))}
									onChange={(v) => {
										setAiGenerateVolumeId(v || '');
										setAiGenerateModuleId('');
										aiForm.setFieldsValue({ aiModuleId: undefined, topicIds: undefined, topicId: undefined });
									}}
								/>
							</Form.Item>
						</Col>

						{/* Curriculum doc indicator */}
						{aiGenerateCourseId && aiGenerateVolumeId && (() => {
							const hasDoc = curriculumDocs.some(d => d.courseId === aiGenerateCourseId && d.volumeId === aiGenerateVolumeId);
							return (
								<Col span={24} style={{ marginTop: -12, marginBottom: 8 }}>
									{hasDoc ? (
										<Tag icon={<CheckCircleOutlined />} color="success" style={{ fontSize: 12 }}>
											Curriculum document available — AI will use it to generate curriculum-aligned questions
										</Tag>
									) : (
										<Tag color="warning" style={{ fontSize: 12 }}>
											No curriculum document uploaded for this Course + Volume. <a href="/admin/documents" target="_blank" rel="noopener noreferrer">Upload one</a> for better question quality.
										</Tag>
									)}
								</Col>
							);
						})()}

						{/* Row 2: Learning Module | Topics */}
						<Col span={12}>
							<Form.Item name="aiModuleId" label="Learning Module">
								<Select
									allowClear
									placeholder="Select module (optional)"
									showSearch
									optionFilterProp="label"
									options={(() => {
										let filtered = aiGenerateCourseId
											? (topics || []).filter(t => (t.courseId === aiGenerateCourseId || t.course?.id === aiGenerateCourseId))
											: (topics || []);
										if (aiGenerateVolumeId) {
											filtered = filtered.filter(t => t.module?.volumeId === aiGenerateVolumeId);
										}
										const moduleMap = new Map();
										filtered.forEach(t => {
											if (t.module?.id && !moduleMap.has(t.module.id)) {
												moduleMap.set(t.module.id, { value: t.module.id, label: t.module.name || t.module.id });
											}
										});
										return Array.from(moduleMap.values());
									})()}
									onChange={(v) => {
										setAiGenerateModuleId(v || '');
										aiForm.setFieldsValue({ topicIds: undefined, topicId: undefined });
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="topicIds" label="Topics">
								<Select
									mode="multiple"
									placeholder="Select topics (optional)"
									showSearch
									optionFilterProp="label"
									options={(
										aiGenerateCourseId
											? (topics || []).filter(t => (t.courseId === aiGenerateCourseId || t.course?.id === aiGenerateCourseId))
											: (topics || [])
									)
										.filter(t => !aiGenerateVolumeId || t?.module?.volumeId === aiGenerateVolumeId)
										.filter(t => !aiGenerateModuleId || t?.moduleId === aiGenerateModuleId || t?.module?.id === aiGenerateModuleId)
										.map(t => ({ value: t.id, label: t.name }))}
									onChange={() => { aiForm.setFieldsValue({ conceptIds: undefined }); }}
								/>
							</Form.Item>
						</Col>

						{/* Row 3: Concepts | Question type */}
						<Col span={12}>
							<Form.Item name="conceptIds" label="Concepts (optional)">
								<Select
									mode="multiple"
									placeholder="Select concepts (optional)"
									showSearch
									optionFilterProp="label"
									options={aiConceptOptions}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="questionType" label="Question type" rules={[{ required: true }]} >
								<Select
									options={aiQuestionTypeOptions}
									onChange={(v) => {
										if (v === 'CONSTRUCTED_RESPONSE') {
											// Default Constructed format to "Case study with sub-questions"
											aiForm.setFieldsValue({ constructedMode: 'bundle' });
										}
									}}
								/>
							</Form.Item>
						</Col>

						{/* Row 4: Difficulty | Count */}
						<Col span={12}>
							<Form.Item name="difficulties" label="Difficulty" rules={[{ required: true, type: 'array', min: 1, message: 'Select at least one difficulty' }]} >
								<Select
									mode="multiple"
									options={[
										{ value: 'EASY', label: 'Easy' },
										{ value: 'MEDIUM', label: 'Medium' },
										{ value: 'HARD', label: 'Hard' }
									]}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="count" label="Number of questions" rules={[{ required: true }]} >
								<InputNumber min={1} max={10} style={{ width: '100%' }} />
							</Form.Item>
						</Col>

						{/* Row 5: Constructed format (conditional) | OpenAI API key */}
						<Form.Item noStyle shouldUpdate={(prev, cur) => prev.questionType !== cur.questionType}>
							{({ getFieldValue }) => (
								getFieldValue('questionType') === 'CONSTRUCTED_RESPONSE' ? (
									<Col span={12}>
										<Form.Item name="constructedMode" label="Constructed format" rules={[{ required: true, message: 'Select format' }]} >
											<Select
												options={[
													{ value: 'single', label: 'Single constructed question' },
													{ value: 'bundle', label: 'Case study with sub-questions' }
												]}
											/>
										</Form.Item>
									</Col>
								) : null
							)}
						</Form.Item>
						{/* Row 6: AI Provider + Model */}
						<Col span={12}>
							<Form.Item name="provider" label="AI Provider">
								<Select
									options={aiProviders.length > 0
										? aiProviders.map(p => ({ value: p.id, label: `${p.label}${p.hasKey ? '' : ' (no key)'}` }))
										: [{ value: 'openai', label: 'OpenAI' }, { value: 'anthropic', label: 'Anthropic (Claude)' }]
									}
									onChange={(val) => {
										setAiActiveProvider(val);
										aiForm.setFieldsValue({ model: undefined });
										fetchAiModels(val);
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="model" label="AI Model">
								<Select
									showSearch
									optionFilterProp="label"
									loading={aiModelsLoading}
									placeholder={aiModelsLoading ? 'Loading models…' : 'Select model'}
									options={aiModels.map(m => ({ value: m.id, label: m.display_name ? `${m.display_name} (${m.id})` : m.id }))}
									notFoundContent={aiModelsLoading ? 'Loading…' : 'No models found — check API key in Settings'}
								/>
							</Form.Item>
						</Col>

						{/* Row 7: API key override */}
						<Col span={12}>
							<Form.Item name="openaiApiKey" label="API key override (optional)">
								<Input.Password
									placeholder="Leave blank to use saved key from Settings"
									autoComplete="off"
								/>
							</Form.Item>
						</Col>
					</Row>
					<Form.Item style={{ marginBottom: 0 }}>
						<Space>
							<Button type="primary" htmlType="submit" loading={aiGenerateLoading} icon={<ThunderboltOutlined />}>
								Generate preview
							</Button>
							<Button onClick={() => setAiGenerateModalOpen(false)} disabled={aiGenerateLoading}>Cancel</Button>
						</Space>
					</Form.Item>
				</Form>
			</Modal>

			{/* AI preview modal */}
			<Modal
				title={<span><RobotOutlined style={{ marginRight: 8 }} />AI Generated Questions Preview</span>}
				open={aiPreviewOpen}
				onCancel={() => { if (!aiAcceptLoading) { setAiPreviewOpen(false); setAiSelectedIndices([]); } }}
				closable={!aiAcceptLoading}
				maskClosable={false}
				footer={null}
				width={1400}
				className="modern-modal"
			>
				{/* Select all / deselect all toggle */}
				{(() => {
					const hasBundles = Array.isArray(aiPreview?.generated?.bundles);
					const totalCount = hasBundles ? aiPreview.generated.bundles.length : (aiPreview?.generated?.items || []).length;
					const allSelected = aiSelectedIndices.length === totalCount && totalCount > 0;
					const typeLabel = aiPreview?.questionType === 'MCQ' ? 'MCQ' : aiPreview?.questionType === 'VIGNETTE_MCQ' ? 'Vignette MCQ' : hasBundles ? 'Constructed Case Study' : 'Constructed Response';
					return totalCount > 0 ? (
						<div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
							<Checkbox
								checked={allSelected}
								indeterminate={aiSelectedIndices.length > 0 && !allSelected}
								onChange={(e) => {
									if (e.target.checked) setAiSelectedIndices(Array.from({ length: totalCount }, (_, i) => i));
									else setAiSelectedIndices([]);
								}}
							>
								<Typography.Text strong>Select all ({aiSelectedIndices.length}/{totalCount})</Typography.Text>
							</Checkbox>
							<Typography.Text type="secondary" style={{ fontSize: 12 }}>
								{typeLabel}{hasBundles ? ` \u00b7 ${totalCount} case stud${totalCount === 1 ? 'y' : 'ies'}` : ''}
							</Typography.Text>
						</div>
					) : null;
				})()}
				<div style={{ maxHeight: '65vh', overflow: 'auto' }}>
					{Array.isArray(aiPreview?.generated?.bundles) && aiPreview.generated.bundles.length > 0 ? (
						<Space direction="vertical" style={{ width: '100%' }} size={16}>
							{aiPreview.generated.bundles.map((bundle, bIdx) => {
								const isChecked = aiSelectedIndices.includes(bIdx);
								const isVignette = aiPreview?.questionType === 'VIGNETTE_MCQ';
								return (
									<Card key={bIdx} size="small" style={{ borderRadius: 14, borderWidth: 2, borderColor: isChecked ? '#91caff' : '#d9d9d9', background: isChecked ? '#fafff5' : undefined }}>
										<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
											<Checkbox checked={isChecked} onChange={(e) => { if (e.target.checked) setAiSelectedIndices(prev => [...prev, bIdx].sort((a, b) => a - b)); else setAiSelectedIndices(prev => prev.filter(i => i !== bIdx)); }} />
											<Typography.Text strong style={{ fontSize: 15 }}>{isVignette ? `Vignette Case Study ${bIdx + 1}` : `Case Study ${bIdx + 1}`}</Typography.Text>
											<Tag color="blue">{(bundle.questions || []).length} sub-question{(bundle.questions || []).length !== 1 ? 's' : ''}</Tag>
											<div style={{ flex: 1 }} />
											<Button size="small" type="link" disabled={aiAcceptLoading} onClick={() => acceptAiPreview([bIdx])}>Add this case study</Button>
										</div>
										<Card size="small" style={{ borderRadius: 10, background: '#f0f5ff', borderColor: '#adc6ff', marginBottom: 12 }}>
											<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
												<Typography.Text strong style={{ color: '#1d39c4' }}>{isVignette ? 'Case Study Passage' : 'Case Study Scenario'}</Typography.Text>
												<EditOutlined style={{ fontSize: 13, color: '#1d39c4', cursor: 'pointer' }} onClick={() => setAiEditModal({ type: 'vignetteText', bundleIdx: bIdx, qIdx: null, value: bundle.vignetteText || '' })} />
											</div>
											<div className="prose prose-sm question-preview-content" style={{ marginTop: 8 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(bundle.vignetteText || '') }} />
										</Card>
										{(bundle.questions || []).map((q, qIdx) => (
											<div key={qIdx} style={{ padding: '10px 12px', borderRadius: 10, background: '#fafafa', border: '1px solid #f0f0f0', marginBottom: 8 }}>
												<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
													<Typography.Text strong style={{ color: '#531dab' }}>{`Sub-question ${qIdx + 1}`}{!isVignette && q?.marks ? ` (${formatPoints(q.marks)})` : ''}</Typography.Text>
													<Tooltip title="Edit question">
														<Button size="small" type="text" icon={<EditOutlined />} onClick={() => openQuestionEditor(bIdx, qIdx)} />
													</Tooltip>
												</div>
												<div className="prose prose-sm question-preview-content formula-content" style={{ marginTop: 4 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(q?.stem || '') }} />
												<div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
													<Tag color="blue" style={{ cursor: q?.topicId ? 'pointer' : undefined }} onClick={(e) => { if (q?.topicId) { e.stopPropagation(); openNotesDrawer(q.topicId, q.topicName || q.topicId); } }}>{q?.topicName || q?.topicId}{q?.topicId ? ' 📖' : ''}</Tag>
													<Tag color="purple">{q?.difficulty}</Tag>
													{q?.qid && <Tag color="cyan">{q.qid}</Tag>}
												</div>
												{Array.isArray(q?.options) && q.options.length > 0 && (
													<div style={{ marginTop: 8 }}>
														{q.options.map((o, oi) => (
															<div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', color: o.isCorrect ? '#389e0d' : undefined, fontWeight: o.isCorrect ? 600 : 400, cursor: 'pointer', borderRadius: 4 }}
																onClick={() => changePreviewCorrectOption(bIdx, qIdx, oi)}
																title="Click to set as correct answer"
															>
																<Radio checked={o.isCorrect} style={{ marginRight: 0 }} />
																<span style={{ width: 20, flexShrink: 0 }}>{String.fromCharCode(65 + oi)}.</span>
																<span className="question-preview-content" style={{ flex: 1 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(o.text || '') }} />
																<EditOutlined style={{ fontSize: 12, color: '#999', marginLeft: 4 }} onClick={(e) => {
																	e.stopPropagation();
																	const newText = prompt('Edit option text:', o.text || '');
																	if (newText !== null && newText.trim()) editPreviewOptionText(bIdx, qIdx, oi, newText.trim());
																}} />
															</div>
														))}
														<div style={{ marginTop: 4, fontSize: 11, color: '#999' }}>Click an option to change the correct answer. Click ✏️ to edit text.</div>
													</div>
												)}
												{q?.explanation && (
													<div style={{ marginTop: 8, padding: '6px 10px', background: '#fffbe6', borderRadius: 6, fontSize: 13 }}>
														<Typography.Text type="secondary" strong>Explanation: </Typography.Text>
														<span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.explanation) }} />
													</div>
												)}
												{q?.los && (
													<div style={{ marginTop: 6, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
														<Typography.Text type="secondary" strong>LOS: </Typography.Text>
														<span style={{ flex: 1 }}>{q.los}</span>
														<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer', flexShrink: 0 }} onClick={() => setAiEditModal({ type: 'los', bundleIdx: bIdx, qIdx, value: q.los })} />
													</div>
												)}
												{(q?.traceSection || q?.tracePage) && (
													<div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>
														<Typography.Text type="secondary" strong>Trace: </Typography.Text>
														{q.traceSection?.split('\\n').map((line, i) => <span key={i}>{i > 0 && <br/>}{line}</span>)}{q.traceSection && q.tracePage ? ' \u2013 ' : ''}{q.tracePage ? `Page ${q.tracePage}` : ''}
													</div>
												)}
												{q?.keyFormulas && (
													<div style={{ marginTop: 6, padding: '6px 10px', background: '#f0f5ff', borderRadius: 6, fontSize: 13 }}>
														<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
															<Typography.Text type="secondary" strong>Key Formula(s): </Typography.Text>
															<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer' }} onClick={() => setAiEditModal({ type: 'keyFormulas', bundleIdx: bIdx, qIdx, value: q.keyFormulas })} />
														</div>
														<span className="formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(q.keyFormulas) }} />
													</div>
												)}
												{q?.workedSolution && (
													<div style={{ marginTop: 6, padding: '6px 10px', background: '#f6ffed', borderRadius: 6, fontSize: 13 }}>
														<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
															<Typography.Text type="secondary" strong>Worked Solution: </Typography.Text>
															<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer' }} onClick={() => setAiEditModal({ type: 'workedSolution', bundleIdx: bIdx, qIdx, value: q.workedSolution })} />
														</div>
														<span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.workedSolution) }} />
													</div>
												)}
											</div>
										))}
									</Card>
								);
							})}
						</Space>
					) : (
						<Space direction="vertical" style={{ width: '100%' }} size={12}>
							{(aiPreview?.generated?.items || []).map((q, idx) => {
								const isChecked = aiSelectedIndices.includes(idx);
								return (
									<Card key={idx} size="small" style={{ borderRadius: 12, borderColor: isChecked ? '#91caff' : undefined, background: isChecked ? '#f6ffed' : undefined }}>
										<div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
											<Checkbox
												checked={isChecked}
												onChange={(e) => {
													if (e.target.checked) setAiSelectedIndices(prev => [...prev, idx].sort((a, b) => a - b));
													else setAiSelectedIndices(prev => prev.filter(i => i !== idx));
												}}
												style={{ marginTop: 3 }}
											/>
											<div style={{ flex: 1, minWidth: 0 }}>
												<div className="prose prose-sm question-preview-content formula-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q?.stem || '') }} />
												<div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
													<Tag color="blue" style={{ cursor: q?.topicId ? 'pointer' : undefined }} onClick={(e) => { if (q?.topicId) { e.stopPropagation(); openNotesDrawer(q.topicId, q.topicName || q.topicId); } }}>{q?.topicName || q?.topicId}{q?.topicId ? ' 📖' : ''}</Tag>
													<Tag color="purple">{q?.difficulty}</Tag>
													{q?.qid && <Tag>{q.qid}</Tag>}
												</div>
												{Array.isArray(q?.options) && q.options.length > 0 && (
													<div style={{ marginTop: 8 }}>
														{q.options.map((o, oi) => (
															<div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', color: o.isCorrect ? '#389e0d' : undefined, fontWeight: o.isCorrect ? 600 : 400, cursor: 'pointer', borderRadius: 4 }}
																onClick={() => changePreviewCorrectOption(null, idx, oi)}
																title="Click to set as correct answer"
															>
																<Radio checked={o.isCorrect} style={{ marginRight: 0 }} />
																<span style={{ width: 20, flexShrink: 0 }}>{String.fromCharCode(65 + oi)}.</span>
																<span className="question-preview-content" style={{ flex: 1 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(o.text || '') }} />
																<EditOutlined style={{ fontSize: 12, color: '#999', marginLeft: 4 }} onClick={(e) => {
																	e.stopPropagation();
																	const newText = prompt('Edit option text:', o.text || '');
																	if (newText !== null && newText.trim()) editPreviewOptionText(null, idx, oi, newText.trim());
																}} />
															</div>
														))}
														<div style={{ marginTop: 4, fontSize: 11, color: '#999' }}>Click an option to change the correct answer. Click ✏️ to edit text.</div>
													</div>
												)}
												{q?.explanation && (
													<div style={{ marginTop: 8, padding: '6px 10px', background: '#fffbe6', borderRadius: 6, fontSize: 13 }}>
														<Typography.Text type="secondary" strong>Explanation: </Typography.Text>
														<span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.explanation) }} />
													</div>
												)}
												{q?.los && (
													<div style={{ marginTop: 8, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
														<Typography.Text type="secondary" strong>LOS: </Typography.Text>
														<span style={{ flex: 1 }}>{q.los}</span>
														<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer', flexShrink: 0 }} onClick={() => setAiEditModal({ type: 'los', bundleIdx: null, qIdx: idx, value: q.los })} />
													</div>
												)}
												{(q?.traceSection || q?.tracePage) && (
													<div style={{ fontSize: 13 }}>
														<Typography.Text type="secondary" strong>Trace: </Typography.Text>
														{q.traceSection}{q.traceSection && q.tracePage ? ' - ' : ''}{q.tracePage ? `Page ${q.tracePage}` : ''}
													</div>
												)}
												{q?.keyFormulas && (
													<div style={{ marginTop: 6, fontSize: 13 }}>
														<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
															<Typography.Text type="secondary" strong>Key Formula(s): </Typography.Text>
															<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer' }} onClick={() => setAiEditModal({ type: 'keyFormulas', bundleIdx: null, qIdx: idx, value: q.keyFormulas })} />
														</div>
														<span className="formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(q.keyFormulas) }} />
													</div>
												)}
												{q?.workedSolution && (
													<div style={{ marginTop: 6, fontSize: 13 }}>
														<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
															<Typography.Text type="secondary" strong>Worked Solution: </Typography.Text>
															<EditOutlined style={{ fontSize: 12, color: '#999', cursor: 'pointer' }} onClick={() => setAiEditModal({ type: 'workedSolution', bundleIdx: null, qIdx: idx, value: q.workedSolution })} />
														</div>
														<span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.workedSolution) }} />
													</div>
												)}
											</div>
											<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
												<Tooltip title="Edit question">
													<Button size="small" type="text" icon={<EditOutlined />} onClick={() => openQuestionEditor(null, idx)} />
												</Tooltip>
												<Button size="small" type="link" disabled={aiAcceptLoading} onClick={() => acceptAiPreview([idx])}>Add</Button>
											</div>
										</div>
									</Card>
								);
							})}
						</Space>
					)}
				</div>
				<Divider style={{ margin: '12px 0' }} />
				<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
					<Space>
						<Button
							type="primary"
							onClick={() => acceptAiPreview()}
							loading={aiAcceptLoading}
							disabled={aiSelectedIndices.length === 0}
							icon={<CheckCircleOutlined />}
						>
							Add selected ({aiSelectedIndices.length}{Array.isArray(aiPreview?.generated?.bundles) ? ' case stud' + (aiSelectedIndices.length === 1 ? 'y' : 'ies') : ''})
						</Button>
						<Button onClick={() => { if (!aiAcceptLoading) { setAiPreviewOpen(false); setAiSelectedIndices([]); } }} disabled={aiAcceptLoading}>
							Back
						</Button>
					</Space>
					<Typography.Text type="secondary" style={{ fontSize: 12 }}>
						Duplicates are automatically detected and skipped
					</Typography.Text>
				</div>
				{aiPreview?.promptSent && (
					<Collapse
						style={{ marginTop: 12 }}
						size="small"
						items={[{
							key: 'prompt',
							label: <span><RobotOutlined style={{ marginRight: 6 }} />View Prompt Sent to ChatGPT</span>,
							children: (
								<pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12, maxHeight: 400, overflow: 'auto', background: '#f5f5f5', padding: 12, borderRadius: 8, margin: 0 }}>
									{aiPreview.promptSent}
								</pre>
							)
						}]}
					/>
				)}
			</Modal>

			{/* Edit field modal for AI preview */}
			<Modal
				title={aiEditModal ? {
					vignetteText: 'Edit Case Study Passage',
					los: 'Edit Learning Outcome Statement',
					keyFormulas: 'Edit Key Formula(s)',
					workedSolution: 'Edit Worked Solution',
				}[aiEditModal.type] : ''}
				open={!!aiEditModal}
				onCancel={() => setAiEditModal(null)}
				onOk={() => {
					if (!aiEditModal) return;
					const newValue = document.getElementById('ai-edit-textarea')?.value;
					if (newValue !== undefined && newValue !== aiEditModal.value) {
						if (aiEditModal.type === 'vignetteText') {
							editPreviewVignetteText(aiEditModal.bundleIdx, newValue);
						} else if (aiEditModal.qIdx != null) {
							editPreviewField(aiEditModal.bundleIdx, aiEditModal.qIdx, aiEditModal.type, newValue);
						}
					}
					setAiEditModal(null);
				}}
				width={aiEditModal?.type === 'vignetteText' || aiEditModal?.type === 'workedSolution' ? 900 : 600}
				destroyOnClose
			>
				<Input.TextArea
					id="ai-edit-textarea"
					key={`${aiEditModal?.bundleIdx ?? 'item'}-${aiEditModal?.qIdx ?? 'x'}-${aiEditModal?.type || ''}`}
					defaultValue={aiEditModal?.value || ''}
					rows={aiEditModal?.type === 'vignetteText' || aiEditModal?.type === 'workedSolution' ? 15 : 4}
					style={{ fontFamily: 'monospace', fontSize: 13 }}
				/>
			</Modal>

			{/* Full-question editor for AI preview (Level 1 MCQ + Level 2/3 sub-questions) */}
			<AIQuestionEditModal
				open={!!aiQuestionEdit}
				question={editingQuestion}
				onCancel={() => setAiQuestionEdit(null)}
				onSave={saveEditedQuestion}
			/>

			{/* Question Builder Drawer */}
			<Drawer
				key="question-builder-drawer"
				title="Add Question"
				open={drawerOpen}
				onClose={() => {
					setDrawerOpen(false);
					form.resetFields();
					form.setFieldsValue({ volumeId: undefined });
					setShowOptionalFields(false);
					if (searchParams.get('drawer')) {
						const params = new URLSearchParams(searchParams);
						params.delete('drawer');
						setSearchParams(params, { replace: true });
					}
				}}
				width={720}
				className="modern-drawer"
			>
				<Form
					layout="vertical"
					form={form}
					onFinish={submit}
					initialValues={{ type: 'MCQ', difficulty: 'MEDIUM', marks: 1, options: [{ text: '', isCorrect: false }], bundleMode: 'single' }}
				>
					<Form.Item name="courseId" label="Course" rules={[{ required: false }]}>
						<Select
							placeholder="Select course"
							options={filteredCoursesOptions}
							showSearch
							optionFilterProp="label"
							allowClear
							onChange={(v) => {
								form.setFieldsValue({ topicIds: undefined, volumeId: undefined, learningModuleId: undefined, conceptIds: undefined });
								// When course changes, ensure question type still valid for that level
								const course = (courses || []).find(c => c.id === v);
								const level = course?.level;
								let nextType = form.getFieldValue('type');
								if (level === 'LEVEL1') {
									nextType = 'MCQ';
								} else if (level === 'LEVEL2') {
									nextType = 'VIGNETTE_MCQ';
								} else if (level === 'LEVEL3') {
									if (nextType !== 'VIGNETTE_MCQ' && nextType !== 'CONSTRUCTED_RESPONSE') {
										nextType = 'VIGNETTE_MCQ';
									}
								}
								if (nextType && nextType !== form.getFieldValue('type')) {
									form.setFieldsValue({ type: nextType });
								}
							}}
						/>
					</Form.Item>
					<Form.Item name="volumeId" label="Volume" rules={[{ required: true, message: 'Select a volume' }]}>
						<Select
							placeholder="Select volume"
							options={drawerVolumeOptions}
							showSearch
							optionFilterProp="label"
							allowClear
							disabled={!selectedDrawerCourseId || drawerVolumeOptions.length === 0}
							onChange={() => {
								form.setFieldsValue({ topicIds: undefined, learningModuleId: undefined, conceptIds: undefined });
							}}
						/>
					</Form.Item>
					<Form.Item name="learningModuleId" label="Learning Module">
						<Select
							placeholder="Select learning module (optional)"
							options={drawerModuleOptions}
							showSearch
							optionFilterProp="label"
							allowClear
							disabled={drawerModuleOptions.length === 0}
							onChange={() => {
								form.setFieldsValue({ topicIds: undefined, conceptIds: undefined });
							}}
						/>
					</Form.Item>
					<Form.Item name="topicIds" label="Topic(s)" rules={[{ required: true, type: 'array', min: 1, message: 'Select at least one topic' }]}>
						<Select
							mode="multiple"
							placeholder="Select one or more topics"
							options={drawerTopicOptions}
							showSearch
							optionFilterProp="label"
							disabled={drawerTopicOptions.length === 0}
							onChange={() => { form.setFieldsValue({ conceptIds: undefined }); }}
						/>
					</Form.Item>
					<Form.Item name="conceptIds" label="Concept(s)" rules={[{ required: true, type: 'array', min: 1, message: 'Select at least one concept' }]}>
						<Select
							mode="multiple"
							placeholder={drawerConceptOptions.length === 0 ? 'Select topic(s) first' : 'Select one or more concepts'}
							options={drawerConceptOptions}
							showSearch
							optionFilterProp="label"
							disabled={drawerConceptOptions.length === 0}
						/>
					</Form.Item>
					<Space size="large" wrap>
						<Form.Item name="type" label="Type" rules={[{ required: true }]}>
							<Select
								style={{ minWidth: 180 }}
								options={drawerQuestionTypeOptions}
								onChange={(v) => {
									// Reset constructed bundle-specific fields when switching away
									if (v !== 'CONSTRUCTED_RESPONSE') {
										form.setFieldsValue({ bundleMode: 'single', caseStudyText: undefined, constructedSubQuestions: undefined });
										setConstructedPanelsOpen([]);
									} else {
										// constructed response: default to single
										form.setFieldsValue({ bundleMode: 'single', caseStudyText: undefined, constructedSubQuestions: undefined });
										setConstructedPanelsOpen([]);
									}
								}}
							/>
						</Form.Item>
						<Form.Item name="difficulty" label="Difficulty" rules={[{ required: true }]}>
							<Select style={{ minWidth: 160 }} options={[
								{ value: 'EASY', label: 'Easy' },
								{ value: 'MEDIUM', label: 'Medium' },
								{ value: 'HARD', label: 'Hard' }
							]} />
						</Form.Item>
						<Form.Item noStyle shouldUpdate>
							{({ getFieldValue }) => {
								const t = getFieldValue('type');
								const bundleMode = getFieldValue('bundleMode');
								if (t === 'CONSTRUCTED_RESPONSE' && bundleMode === 'bundle') return null;
								return (
									<Form.Item name="marks" label="Points" rules={[{ required: true }]}>
										<Input type="number" min={1} style={{ width: 120 }} />
									</Form.Item>
								);
							}}
						</Form.Item>
					</Space>
					<Form.Item noStyle shouldUpdate>
						{({ getFieldValue }) => {
							const type = getFieldValue('type');
							const bundleMode = getFieldValue('bundleMode');
							if (type === 'VIGNETTE_MCQ') {
								return null;
							}
							if (type === 'CONSTRUCTED_RESPONSE' && bundleMode === 'bundle') {
								return null;
							}
							return (
								<Form.Item name="stem" label="Question Text" rules={[{ required: true, min: 5 }]}>
									<RichTextEditor placeholder="Enter question stem..." />
								</Form.Item>
							);
						}}
					</Form.Item>

					<Form.Item noStyle shouldUpdate>
						{({ getFieldValue }) => {
							const type = getFieldValue('type');
							if (type !== 'CONSTRUCTED_RESPONSE') return null;
							return (
								<Form.Item name="bundleMode" label="Constructed format" style={{ marginBottom: 8 }}>
									<Select
										onChange={(v) => {
											const isBundle = v === 'bundle';
											form.setFieldsValue({
												bundleMode: v,
												...(isBundle
													? {
														constructedSubQuestions: (form.getFieldValue('constructedSubQuestions')?.length
															? form.getFieldValue('constructedSubQuestions')
															: [{ stem: '', marks: 1 }])
													}
													: {
														caseStudyText: undefined,
														constructedSubQuestions: undefined
													})
											});
											setDrawerMode(isBundle ? 'bundle' : 'single');
											setConstructedPanelsOpen(isBundle ? ['0'] : []);
										}}
										options={[
											{ value: 'single', label: 'Single constructed question' },
											{ value: 'bundle', label: 'Case study with sub-questions' }
										]}
									/>
								</Form.Item>
							);
						}}
					</Form.Item>

					<Form.Item noStyle shouldUpdate>
						{({ getFieldValue }) => {
							const type = getFieldValue('type');
							const bundleMode = getFieldValue('bundleMode');
							if (type === 'VIGNETTE_MCQ') {
								return (
									<>
										<Form.Item name="vignetteText" label="Vignette Text" rules={[{ required: true }]}>
											<RichTextEditor placeholder="Enter vignette passage..." minHeight={160} />
										</Form.Item>
										<Typography.Title level={5} style={{ marginTop: 12 }}>Vignette Questions</Typography.Title>
										<Form.List name="vignetteQuestions">
											{(qFields, { add, remove }) => (
												<>
													{qFields.length === 0 && (
														<Typography.Text type="secondary">
															Add one or more questions that belong to this vignette.
														</Typography.Text>
													)}
													<Collapse
														bordered={false}
														activeKey={vignettePanelsOpen}
														onChange={(keys) => setVignettePanelsOpen(Array.isArray(keys) ? keys : [keys])}
													>
														{qFields.map((qField, idx) => {
															const header = (
																<span>
																	Question {idx + 1}
																</span>
															);
															return (
																<Collapse.Panel
																	key={String(qField.name)}
																	header={header}
																	style={{ borderRadius: 12, border: '1px solid #e2e8f0', marginTop: 8, overflow: 'hidden' }}
																	extra={
																		qFields.length > 1 && (
																			<Button
																				type="link"
																				danger
																				onClick={(e) => {
																					e.stopPropagation();
																					remove(qField.name);
																				}}
																			>
																				Remove
																			</Button>
																		)
																	}
																>
																	<Form.Item
																		name={[qField.name, 'stem']}
																		label="Question Text"
																		rules={[{ required: true, min: 5 }]}
																	>
																		<RichTextEditor placeholder="Enter question text..." />
																	</Form.Item>
																	<Form.List name={[qField.name, 'options']}>
																		{(optFields, { add: addOpt, remove: removeOpt }) => (
																			<>
																				<Typography.Text strong>Options</Typography.Text>
																				{optFields.map((optField) => (
																					<Space key={optField.key} align="baseline" style={{ display: 'flex', width: '100%' }}>
																						<Form.Item
																							{...optField}
																							name={[optField.name, 'text']}
																							rules={[{ required: true }]}
																							style={{ flex: 1 }}
																						>
																							<Input placeholder="Option text" />
																						</Form.Item>
																						<Form.Item
																							{...optField}
																							name={[optField.name, 'isCorrect']}
																							rules={[{ required: true }]}
																						>
																							<Select
																								style={{ width: 140 }}
																								options={[{ value: true, label: 'Correct' }, { value: false, label: 'Incorrect' }]}
																							/>
																						</Form.Item>
																						<Button onClick={() => removeOpt(optField.name)}>Remove</Button>
																					</Space>
																				))}
																				<Button onClick={() => addOpt({ text: '', isCorrect: false })} style={{ marginTop: 8 }}>
																					Add Option
																				</Button>
																			</>
																		)}
																	</Form.List>
																</Collapse.Panel>
															);
														})}
													</Collapse>
													<Button
														type="dashed"
														onClick={() => {
															const nextName = qFields.length ? String(Number(qFields[qFields.length - 1].name) + 1) : '0';
															add({ options: [{ text: '', isCorrect: false }] });
															setVignettePanelsOpen([nextName]);
														}}
														style={{ width: '100%', marginTop: 12 }}
													>
														Add Another Question
													</Button>
												</>
											)}
										</Form.List>
									</>
								);
							}
							if (type === 'CONSTRUCTED_RESPONSE' && bundleMode === 'bundle') {
								return (
									<>
										<Form.Item name="caseStudyText" label="Case Study Description" rules={[{ required: true }]}>
											<RichTextEditor placeholder="Enter the main case study / scenario..." minHeight={160} />
										</Form.Item>
										<Typography.Title level={5} style={{ marginTop: 12 }}>Sub questions</Typography.Title>
										<Form.List name="constructedSubQuestions">
											{(qFields, { add, remove }) => (
												<>
														{qFields.length === 0 && (
															<Typography.Text type="secondary">Add one or more sub-questions.</Typography.Text>
														)}
														<Collapse
															bordered={false}
															activeKey={constructedPanelsOpen}
															onChange={(keys) => setConstructedPanelsOpen(Array.isArray(keys) ? keys : [keys])}
														>
															{qFields.map((qField, idx) => (
																<Collapse.Panel
																	key={String(qField.name)}
																	header={`Sub question ${idx + 1}`}
																	style={{ borderRadius: 12, border: '1px solid #e2e8f0', marginTop: 8, overflow: 'hidden' }}
																	extra={
																	qFields.length > 1 && (
																		<Button
																			type="link"
																			danger
																			onClick={(e) => {
																			e.stopPropagation();
																			remove(qField.name);
																		}}
																		>
																		Remove
																	</Button>
																	)
																}
																>
																	<Form.Item name={[qField.name, 'stem']} label="Question" rules={[{ required: true, min: 5 }]}>
																		<RichTextEditor placeholder="Enter sub-question..." minHeight={100} />
																	</Form.Item>
																	<Form.Item name={[qField.name, 'marks']} label="Points" rules={[{ required: true }]}>
																		<InputNumber min={1} style={{ width: 140 }} />
																	</Form.Item>
																</Collapse.Panel>
															))}
														</Collapse>
														<Button
															type="dashed"
															onClick={() => {
																const nextName = qFields.length ? String(Number(qFields[qFields.length - 1].name) + 1) : '0';
																add({ stem: '', marks: 1 });
																setConstructedPanelsOpen([nextName]);
															}}
															style={{ width: '100%', marginTop: 12 }}
														>
															Add sub question
														</Button>
													</>
											)}
										</Form.List>
									</>
								);
							}
							// MCQ options
							return (
								<Form.List name="options">
									{(fields, { add, remove }) => (
										<>
											<Form.Item noStyle shouldUpdate>
												{({ getFieldValue: gf }) => {
													const t = gf('type');
													if (t === 'CONSTRUCTED_RESPONSE') return null;
													return (
														<Space direction="vertical" style={{ width: '100%' }}>
															<Typography.Text strong>Options</Typography.Text>
															{fields.map(field => (
																<Space key={field.key} align="baseline" style={{ display: 'flex', width: '100%' }}>
																	<Form.Item
																		{...field}
																		name={[field.name, 'text']}
																		rules={[{ required: true }]}
																		style={{ flex: 1 }}
																	>
																		<Input placeholder="Option text" />
																	</Form.Item>
																	<Form.Item
																		{...field}
																		name={[field.name, 'isCorrect']}
																		rules={[{ required: true }]}
																	>
																		<Select
																			style={{ width: 140 }}
																			options={[{ value: true, label: 'Correct' }, { value: false, label: 'Incorrect' }]}
																		/>
																	</Form.Item>
																	<Button onClick={() => remove(field.name)}>Remove</Button>
																</Space>
															))}
															<Button onClick={() => add({ text: '', isCorrect: false })}>Add Option</Button>
														</Space>
													);
												}}
											</Form.Item>
										</>
									)}
								</Form.List>
							);
						}}
					</Form.Item>

					<Button
						type="link"
						onClick={() => setShowOptionalFields(v => !v)}
						style={{ paddingLeft: 0 }}
					>
						{showOptionalFields ? 'Hide optional fields' : 'Show optional fields'}
					</Button>
					{showOptionalFields && (
						<>
							<Divider style={{ margin: '8px 0 16px' }} />
							<Space direction="vertical" size={10} style={{ width: '100%' }}>
								<Space size="large" wrap>
									<Form.Item name="qid" label="QID (External ID)">
										<Input style={{ width: 220 }} />
									</Form.Item>
									<Form.Item name="traceSection" label="Trace (Section)">
										<Input style={{ width: 220 }} />
									</Form.Item>
									<Form.Item name="tracePage" label="Trace (Page)">
										<Input style={{ width: 220 }} />
									</Form.Item>
								</Space>
								<Form.Item name="los" label="LOS (Learning Outcome Statement)">
									<Input.TextArea rows={2} />
								</Form.Item>
								<Form.Item name="keyFormulas" label="Key Formula(s)">
									<RichTextEditor placeholder="Enter key formulas..." minHeight={90} />
								</Form.Item>
								<Form.Item name="workedSolution" label="Worked Solution (concise)">
									<RichTextEditor placeholder="Enter worked solution..." minHeight={110} />
								</Form.Item>
							</Space>
						</>
					)}
					<Space style={{ marginTop: 12, width: '100%', justifyContent: 'flex-end' }}>
						<Button
							onClick={() => {
								setDrawerOpen(false);
								form.resetFields();
								setShowOptionalFields(false);
								const params = new URLSearchParams(searchParams);
								params.delete('drawer');
								setSearchParams(params, { replace: true });
							}}
							style={{ borderRadius: 8 }}
						>
							Cancel
						</Button>
						<Button
							type="primary"
							loading={submitting}
							htmlType="submit"
						>
							Create Question
						</Button>
					</Space>
				</Form>
			</Drawer>

			{/* Question Preview Drawer */}
			<Drawer
				title="Question Preview"
				open={previewOpen}
				onClose={() => {
					setPreviewOpen(false);
					setPreviewQuestion(null);
				}}
				width={720}
				className="modern-drawer"
			>
				{previewLoading ? (
					<Typography.Text>Loading...</Typography.Text>
				) : previewQuestion ? (
					<Space direction="vertical" size={16} style={{ width: '100%' }}>
						{previewQuestion.mode === 'VIGNETTE_BUNDLE' ? (
							<>
								<Card size="small">
									<Space direction="vertical" size={8} style={{ width: '100%' }}>
										<Space>
											<Tag color="purple">VIGNETTE_MCQ</Tag>
											{previewQuestion.parent?.caseStudyTitle && <Typography.Text strong>{previewQuestion.parent.caseStudyTitle}</Typography.Text>}
											{previewQuestion.parent?.sourceSetId && <Tag>{previewQuestion.parent.sourceSetId}</Tag>}
										</Space>
										<QuestionDetails question={previewQuestion.parent} />
										{previewQuestion.vignetteText && (
											<>
												<Divider style={{ margin: '8px 0' }} />
												<Typography.Text strong>Vignette:</Typography.Text>
												<div
													className="prose question-preview-content"
													style={{ margin: 0, padding: '8px', background: '#f5f5f5', borderRadius: 4 }}
													dangerouslySetInnerHTML={{ __html: formatProseWithMath(previewQuestion.vignetteText || '') }}
												/>
											</>
										)}
									</Space>
								</Card>
								{(previewQuestion.questions || []).map((q, idx) => (
									<Card key={q.id || idx} size="small">
										<Space direction="vertical" size={8} style={{ width: '100%' }}>
											<Space>
												<Typography.Text strong>{`Question ${idx + 1}`}</Typography.Text>
												<Tag color={q.difficulty === 'EASY' ? 'green' : q.difficulty === 'MEDIUM' ? 'orange' : 'red'}>
													{q.difficulty}
												</Tag>
											</Space>
											<div
												className="prose question-preview-content"
												style={{ margin: 0 }}
												dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.stem) }}
											/>
											{(q.options || []).length > 0 && (
												<Radio.Group value={(q.options || []).find(o => o.isCorrect)?.id} disabled>
													<Space direction="vertical" style={{ width: '100%' }}>
														{(q.options || []).map((option, oIdx) => (
															<Radio key={option.id || oIdx} value={option.id || oIdx}>
																<Space align="start">
																	<span className="prose question-preview-content" style={{ display: 'inline-block' }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text) }} />
																	{option.isCorrect && <Tag color="green">Correct</Tag>}{option.rationale && <span className="question-preview-content" style={{ color: "#64748b", fontSize: 12 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.rationale) }} />}
																</Space>
															</Radio>
														))}
													</Space>
												</Radio.Group>
											)}
											{(q.qid || q.los || q.traceSection || q.tracePage || q.keyFormulas || q.workedSolution) && (
												<div style={{ marginTop: 4, borderTop: '1px solid #f0f0f0', paddingTop: 6 }}>
													{q.qid && <div style={{ fontSize: 13 }}><Typography.Text strong>QID: </Typography.Text><Typography.Text>{q.qid}</Typography.Text></div>}
													{q.los && <div style={{ fontSize: 13 }}><Typography.Text strong>LOS: </Typography.Text><Typography.Text>{q.los}</Typography.Text></div>}
													{(q.traceSection || q.tracePage) && <div style={{ fontSize: 13 }}><Typography.Text strong>Trace: </Typography.Text><Typography.Text>{q.traceSection}{q.traceSection && q.tracePage ? ' – ' : ''}{q.tracePage ? `Page ${q.tracePage}` : ''}</Typography.Text></div>}
													{q.keyFormulas && <div style={{ marginTop: 4, padding: '4px 8px', background: '#f0f5ff', borderRadius: 4, fontSize: 13 }}><Typography.Text strong>Key Formula(s): </Typography.Text><span className="formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(q.keyFormulas) }} /></div>}
													{q.workedSolution && <div style={{ marginTop: 4, padding: '4px 8px', background: '#f6ffed', borderRadius: 4, fontSize: 13 }}><Typography.Text strong>Worked Solution: </Typography.Text><span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.workedSolution) }} /></div>}
													<QuestionDetails question={q} />
												</div>
											)}
										</Space>
									</Card>
								))}
							</>
						) : previewQuestion.mode === 'CONSTRUCTED_BUNDLE' ? (
							<>
								<Card size="small">
									<Space direction="vertical" size={8} style={{ width: '100%' }}>
										<Space>
											<Tag color="cyan">CONSTRUCTED_RESPONSE</Tag>
										</Space>
										{previewQuestion.vignetteText && (
											<>
												<Divider style={{ margin: '8px 0' }} />
												<Typography.Text strong>Case Study:</Typography.Text>
												<div
													className="prose question-preview-content"
													style={{ margin: 0, padding: '8px', background: '#f5f5f5', borderRadius: 4 }}
													dangerouslySetInnerHTML={{ __html: formatProseWithMath(previewQuestion.vignetteText || '') }}
												/>
											</>
										)}
									</Space>
								</Card>
								{(previewQuestion.questions || []).map((q, idx) => (
									<Card key={q.id || idx} size="small">
										<Space direction="vertical" size={8} style={{ width: '100%' }}>
											<Space>
												<Typography.Text strong>{`Sub question ${idx + 1}`}</Typography.Text>
												<Tag color={q.difficulty === 'EASY' ? 'green' : q.difficulty === 'MEDIUM' ? 'orange' : 'red'}>
													{q.difficulty}
												</Tag>
												<Typography.Text type="secondary">Points: {q.marks || 1}</Typography.Text>
											</Space>
											<div
												className="prose question-preview-content"
												style={{ margin: 0 }}
												dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.stem) }}
											/>
											{(q.qid || q.los || q.traceSection || q.tracePage || q.keyFormulas || q.workedSolution) && (
												<div style={{ marginTop: 4, borderTop: '1px solid #f0f0f0', paddingTop: 6 }}>
													{q.qid && <div style={{ fontSize: 13 }}><Typography.Text strong>QID: </Typography.Text><Typography.Text>{q.qid}</Typography.Text></div>}
													{q.los && <div style={{ fontSize: 13 }}><Typography.Text strong>LOS: </Typography.Text><Typography.Text>{q.los}</Typography.Text></div>}
													{(q.traceSection || q.tracePage) && <div style={{ fontSize: 13 }}><Typography.Text strong>Trace: </Typography.Text><Typography.Text>{q.traceSection}{q.traceSection && q.tracePage ? ' – ' : ''}{q.tracePage ? `Page ${q.tracePage}` : ''}</Typography.Text></div>}
													{q.keyFormulas && <div style={{ marginTop: 4, padding: '4px 8px', background: '#f0f5ff', borderRadius: 4, fontSize: 13 }}><Typography.Text strong>Key Formula(s): </Typography.Text><span className="formula-content" dangerouslySetInnerHTML={{ __html: formatFormulaHtml(q.keyFormulas) }} /></div>}
													{q.workedSolution && <div style={{ marginTop: 4, padding: '4px 8px', background: '#f6ffed', borderRadius: 4, fontSize: 13 }}><Typography.Text strong>Worked Solution: </Typography.Text><span className="question-preview-content" dangerouslySetInnerHTML={{ __html: formatProseWithMath(q.workedSolution) }} /></div>}
													<QuestionDetails question={q} />
												</div>
											)}
										</Space>
									</Card>
								))}
							</>
						) : previewQuestion.mode === 'SINGLE' && previewQuestion.question ? (
							<>
								<Card size="small">
									<Space direction="vertical" size={8} style={{ width: '100%' }}>
										<Space>
											<Tag color={previewQuestion.question.type === 'MCQ' ? 'blue' : (previewQuestion.question.type === 'VIGNETTE_MCQ' ? 'purple' : 'default')}>
												{previewQuestion.question.type}
											</Tag>
											<Tag color={previewQuestion.question.difficulty === 'EASY' ? 'green' : previewQuestion.question.difficulty === 'MEDIUM' ? 'orange' : 'red'}>
												{previewQuestion.question.difficulty}
											</Tag>
											<Typography.Text type="secondary">Points: {previewQuestion.question.marks || 1}</Typography.Text>
										</Space>
										{previewQuestion.question.vignetteText && (
											<>
												<Divider style={{ margin: '8px 0' }} />
												<Typography.Text strong>Vignette:</Typography.Text>
												<div
													className="prose question-preview-content"
													style={{ margin: 0, padding: '8px', background: '#f5f5f5', borderRadius: 4 }}
													dangerouslySetInnerHTML={{ __html: formatProseWithMath(previewQuestion.question.vignetteText || '') }}
												/>
											</>
										)}
										<Divider style={{ margin: '8px 0' }} />
										<Typography.Text strong>Question:</Typography.Text>
										<div
											className="prose question-preview-content"
											style={{ margin: 0 }}
											dangerouslySetInnerHTML={{ __html: formatProseWithMath(previewQuestion.question.stem) }}
										/>
									</Space>
								</Card>
								{previewQuestion.question.type !== 'CONSTRUCTED_RESPONSE' && (previewQuestion.question.options || []).length > 0 && (
									<Card size="small" title="Options">
										<Radio.Group value={(previewQuestion.question.options || []).find(o => o.isCorrect)?.id} disabled>
											<Space direction="vertical" style={{ width: '100%' }}>
												{(previewQuestion.question.options || []).map((option, idx) => (
													<Radio key={option.id || idx} value={option.id || idx}>
														<Space align="start">
															<span className="prose question-preview-content" style={{ display: 'inline-block' }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.text) }} />
															{option.isCorrect && <Tag color="green">Correct</Tag>}{option.rationale && <span className="question-preview-content" style={{ color: "#64748b", fontSize: 12 }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(option.rationale) }} />}
														</Space>
													</Radio>
												))}
											</Space>
										</Radio.Group>
									</Card>
								)}
								{previewQuestion.question.type === 'CONSTRUCTED_RESPONSE' && (
									<Card size="small">
										<Typography.Text type="secondary">Constructed Response - No multiple choice options</Typography.Text>
									</Card>
								)}
								{(previewQuestion.question.qid || previewQuestion.question.los || previewQuestion.question.traceSection || previewQuestion.question.tracePage || previewQuestion.question.keyFormulas || previewQuestion.question.workedSolution) && (
									<Card size="small" title="Additional Info">
										<Space direction="vertical" size={8} style={{ width: '100%' }}>
											{previewQuestion.question.qid && (
												<div><Typography.Text strong>QID:</Typography.Text> <Typography.Text>{previewQuestion.question.qid}</Typography.Text></div>
											)}
											{previewQuestion.question.los && (
												<div><Typography.Text strong>LOS:</Typography.Text> <Typography.Text>{previewQuestion.question.los}</Typography.Text></div>
											)}
											{(previewQuestion.question.traceSection || previewQuestion.question.tracePage) && (
												<div>
													<Typography.Text strong>Trace:</Typography.Text>{' '}
													<Typography.Text>
														{previewQuestion.question.traceSection && <span>{previewQuestion.question.traceSection}</span>}
														{previewQuestion.question.traceSection && previewQuestion.question.tracePage && <span>, </span>}
														{previewQuestion.question.tracePage && <span>Page {previewQuestion.question.tracePage}</span>}
													</Typography.Text>
												</div>
											)}
											{previewQuestion.question.keyFormulas && (
												<div>
													<Typography.Text strong>Key Formula(s):</Typography.Text>
													<div
														className="prose question-preview-content"
														style={{ margin: '4px 0 0 0', padding: '6px', background: '#f5f5f5', borderRadius: 4 }}
														dangerouslySetInnerHTML={{ __html: formatFormulaHtml(previewQuestion.question.keyFormulas) }}
													/>
												</div>
											)}
											{previewQuestion.question.workedSolution && (
												<div>
													<Typography.Text strong>Worked Solution:</Typography.Text>
													<div
														className="prose question-preview-content"
														style={{ margin: '4px 0 0 0', padding: '6px', background: '#e6f7ff', borderRadius: 4 }}
														dangerouslySetInnerHTML={{ __html: formatProseWithMath(previewQuestion.question.workedSolution) }}
													/>
												</div>
											)}
										<QuestionDetails question={previewQuestion.question} />
										</Space>
									</Card>
								)}
							</>
						) : null}
					</Space>
				) : null}
			</Drawer>
			<ModuleNotesDrawer open={notesDrawerOpen} onClose={() => setNotesDrawerOpen(false)} topicId={notesDrawerTopicId} topicName={notesDrawerTopicName} />
		</Space>
	);
}

