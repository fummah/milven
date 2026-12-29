import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Card, Form, Input, Button, Select, message, Space, Typography, Table, Modal, Drawer, Tag, Tooltip, Switch, InputNumber, Row, Col, Divider, Empty, Spin, Progress, Checkbox, Collapse, Pagination } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, SearchOutlined, BookOutlined, FilterOutlined, StarOutlined, StarFilled, CopyOutlined, OrderedListOutlined, AppstoreOutlined, RobotOutlined, ThunderboltOutlined, CheckCircleOutlined, FilePdfOutlined, UploadOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatFormulaHtml, formatVariablesHtml, formatProseWithMath } from '../../lib/formatFormula';
import { readSseStream } from '../../lib/sse';
import AdminFormulaBookPdfDrawer from '../../components/formulaBooks/AdminFormulaBookPdfDrawer';
import FormulaResourceCard from '../../components/resources/FormulaResourceCard';
import MathText from '../../components/MathText';
import { PdfThumbnail, ResourceSourceTag, ResourceTypeTag } from '../../components/resources/ResourceVisuals';
import ResourceProcessingBadge from '../../components/resources/ResourceProcessingBadge';
import { getPublicationBlockReason, isResourceProcessing } from '../../lib/resourceProcessing.js';

const LEVELS = [
	{ value: 'LEVEL1', label: 'Level I' },
	{ value: 'LEVEL2', label: 'Level II' },
	{ value: 'LEVEL3', label: 'Level III' },
];

const LEVEL_COLORS = { LEVEL1: 'blue', LEVEL2: 'purple', LEVEL3: 'gold' };
const LEVEL_LABELS = { LEVEL1: 'Level I', LEVEL2: 'Level II', LEVEL3: 'Level III' };

export function AdminFormulas() {
	const navigate = useNavigate();
	const [form] = Form.useForm();
	const [formulas, setFormulas] = useState([]);
	const [loading, setLoading] = useState(false);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(25);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [editingId, setEditingId] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewFormula, setPreviewFormula] = useState(null);
	const [pdfDrawerOpen, setPdfDrawerOpen] = useState(false);
	const [pdfEditing, setPdfEditing] = useState(null);
	const [replacePdfTarget, setReplacePdfTarget] = useState(null);
	const [pdfReplacing, setPdfReplacing] = useState(false);
	const replacePdfInputRef = React.useRef(null);

	// AI Generate
	const [aiModalOpen, setAiModalOpen] = useState(false);
	const [aiGenerating, setAiGenerating] = useState(false);
	const [aiCourseId, setAiCourseId] = useState(null);
	const [aiVolumeId, setAiVolumeId] = useState(null);
	const [aiModuleId, setAiModuleId] = useState(null);
	const [aiTopicId, setAiTopicId] = useState(null);
	const [aiCount, setAiCount] = useState(null);
	const [aiYear, setAiYear] = useState(2026);

	// AI Provider / Model selection (mirrors AdminQuestions / AdminSummarySheets / AdminModuleNotes)
	const [aiProviders, setAiProviders] = useState([]);
	const [aiActiveProvider, setAiActiveProvider] = useState('openai');
	const [aiProvider, setAiProvider] = useState(undefined);
	const [aiModel, setAiModel] = useState(undefined);
	const [aiModels, setAiModels] = useState([]);
	const [aiModelsLoading, setAiModelsLoading] = useState(false);

	// AI Preview
	const [aiPreviewOpen, setAiPreviewOpen] = useState(false);
	const [aiPreview, setAiPreview] = useState(null);
	const [aiPreviewMeta, setAiPreviewMeta] = useState(null);
	const [aiSelectedIndices, setAiSelectedIndices] = useState([]);
	const [aiAcceptLoading, setAiAcceptLoading] = useState(false);

	// Filters
	const [filterLevel, setFilterLevel] = useState(null);
	const [filterCourseId, setFilterCourseId] = useState(null);
	const [filterVolumeId, setFilterVolumeId] = useState(null);
	const [filterModuleId, setFilterModuleId] = useState(null);
	const [filterTopicId, setFilterTopicId] = useState(null);
	const [filterHighYield, setFilterHighYield] = useState(false);
	const [filterSource, setFilterSource] = useState(null);
	const [filterStatus, setFilterStatus] = useState(null);
	const [searchText, setSearchText] = useState('');
	const [viewMode, setViewMode] = useState(() => localStorage.getItem('milven.formula-resources.view') || 'table');

	// Lookup data
	const [courses, setCourses] = useState([]);
	const [volumes, setVolumes] = useState([]);
	const [modules, setModules] = useState([]);
	const [topics, setTopics] = useState([]);

	// Form cascading selects
	const [formCourseId, setFormCourseId] = useState(null);
	const [formVolumeId, setFormVolumeId] = useState(null);
	const [formModuleId, setFormModuleId] = useState(null);
	const [formVolumes, setFormVolumes] = useState([]);
	const [formModules, setFormModules] = useState([]);
	const [formTopics, setFormTopics] = useState([]);

	// Cascading selects for AI modal
	const aiVolumes = useMemo(() => {
		if (!aiCourseId) return volumes;
		return volumes.filter(v => v.courseLinks?.some(cl => cl.courseId === aiCourseId));
	}, [aiCourseId, volumes]);

	const aiModules = useMemo(() => {
		let list = modules;
		if (aiCourseId) list = list.filter(m => m.courseId === aiCourseId);
		if (aiVolumeId) list = list.filter(m => m.volumeId === aiVolumeId);
		return list;
	}, [aiCourseId, aiVolumeId, modules]);

	const aiTopics = useMemo(() => {
		let list = topics;
		if (aiCourseId) list = list.filter(t => t.courseId === aiCourseId);
		if (aiModuleId) list = list.filter(t => t.moduleId === aiModuleId);
		return list;
	}, [aiCourseId, aiModuleId, topics]);
	const filterVolumesList = useMemo(() => filterCourseId ? volumes.filter(v => v.courseLinks?.some(cl => cl.courseId === filterCourseId)) : volumes, [filterCourseId, volumes]);
	const filterModulesList = useMemo(() => modules.filter(m => (!filterCourseId || m.courseId === filterCourseId) && (!filterVolumeId || m.volumeId === filterVolumeId)), [modules, filterCourseId, filterVolumeId]);
	const filterTopicsList = useMemo(() => topics.filter(t => (!filterCourseId || t.courseId === filterCourseId) && (!filterModuleId || t.moduleId === filterModuleId)), [topics, filterCourseId, filterModuleId]);

	// Load lookup data
	useEffect(() => {
		api.get('/api/cms/courses').then(r => setCourses(r.data?.courses || [])).catch(() => {});
		api.get('/api/cms/volumes').then(r => setVolumes(r.data?.volumes || [])).catch(() => {});
	}, []);

	// Load modules when we have courses
	useEffect(() => {
		if (courses.length) {
			api.get('/api/cms/modules').then(r => setModules(r.data?.modules || [])).catch(() => {});
			api.get('/api/cms/topics').then(r => setTopics(r.data?.topics || [])).catch(() => {});
		}
	}, [courses]);

	// Cascading selects for form
	useEffect(() => {
		if (formCourseId) {
			const courseVolIds = volumes.filter(v =>
				v.courseLinks?.some(cl => cl.courseId === formCourseId)
			);
			// Fallback: also include any volume that doesn't have courseLinks
			setFormVolumes(courseVolIds.length ? courseVolIds : volumes);
		} else {
			setFormVolumes(volumes);
		}
	}, [formCourseId, volumes]);

	useEffect(() => {
		if (formCourseId) {
			setFormModules(modules.filter(m => m.courseId === formCourseId && (!formVolumeId || m.volumeId === formVolumeId)));
		} else {
			setFormModules(modules);
		}
	}, [formCourseId, formVolumeId, modules]);

	useEffect(() => {
		if (formModuleId) {
			setFormTopics(topics.filter(t => t.moduleId === formModuleId));
		} else if (formCourseId) {
			setFormTopics(topics.filter(t => t.courseId === formCourseId));
		} else {
			setFormTopics(topics);
		}
	}, [formModuleId, formCourseId, topics]);

	// Load unified formula resources
	const fetchFormulas = useCallback(async (options = {}) => {
		if (!options.silent) setLoading(true);
		try {
			const params = { page, limit: pageSize };
			if (filterLevel) params.level = filterLevel;
			if (filterCourseId) params.courseId = filterCourseId;
			if (filterVolumeId) params.volumeId = filterVolumeId;
			if (filterModuleId) params.moduleId = filterModuleId;
			if (filterTopicId) params.topicId = filterTopicId;
			if (filterHighYield) params.highYield = 'true';
			if (filterSource) params.source = filterSource;
			if (filterStatus) params.status = filterStatus;
			if (searchText) params.search = searchText;
			const res = await api.get('/api/formulas/unified', { params });
			setFormulas(res.data?.resources || []);
			setTotal(res.data?.total || 0);
			return { ok: true };
		} catch (err) {
			if (!options.silent) message.error('Failed to load formula resources');
			return {
				ok: false,
				status: err?.response?.status,
				retryAfter: Number(err?.response?.headers?.['retry-after']) || 0
			};
		} finally {
			if (!options.silent) setLoading(false);
		}
	}, [page, pageSize, filterLevel, filterCourseId, filterVolumeId, filterModuleId, filterTopicId, filterHighYield, filterSource, filterStatus, searchText]);

	useEffect(() => { fetchFormulas(); }, [fetchFormulas]);

	const hasProcessingPdf = useMemo(() => formulas.some(item => item.type === 'PDF' && isResourceProcessing(item)), [formulas]);
	useEffect(() => {
		if (!hasProcessingPdf) return undefined;
		let cancelled = false;
		let timer = null;
		let delay = 4000;
		const poll = async () => {
			if (cancelled) return;
			if (typeof document !== 'undefined' && document.hidden) {
				timer = setTimeout(poll, 10000);
				return;
			}
			const result = await fetchFormulas({ silent: true });
			if (cancelled) return;
			if (result?.ok) {
				delay = 4000;
			} else if (result?.status === 429) {
				delay = Math.min(60000, Math.max(15000, delay * 2, (result.retryAfter || 0) * 1000));
			} else {
				delay = Math.min(30000, delay + 4000);
			}
			timer = setTimeout(poll, delay);
		};
		timer = setTimeout(poll, 4000);
		return () => { cancelled = true; if (timer) clearTimeout(timer); };
	}, [hasProcessingPdf, fetchFormulas]);


	// Open drawer for create/edit
	const openCreate = () => {
		setEditingId(null);
		form.resetFields();
		form.setFieldsValue({ level: 'LEVEL1', order: 0, highYield: false, year: 2026 });
		setFormCourseId(null);
		setFormVolumeId(null);
		setFormModuleId(null);
		setDrawerOpen(true);
	};

	const openEdit = (record) => {
		setEditingId(record.id);
		form.setFieldsValue({
			name: record.name,
			formula: record.formula,
			variables: record.variables,
			interpretation: record.interpretation,
			whenToUse: record.whenToUse,
			watchOut: record.watchOut,
			calculatorCue: record.calculatorCue || '',
			losTag: record.losTag || '',
			level: record.level,
			courseId: record.courseId || null,
			volumeId: record.volumeId || null,
			moduleId: record.moduleId || null,
			topicId: record.topicId || null,
			order: record.order || 0,
			highYield: record.highYield || false,
			year: record.year || 2026,
		});
		setFormCourseId(record.courseId);
		setFormVolumeId(record.volumeId);
		setFormModuleId(record.moduleId);
		setDrawerOpen(true);
	};

	const handleSubmit = async () => {
		try {
			const values = await form.validateFields();
			setSubmitting(true);
			if (editingId) {
				await api.put(`/api/formulas/${editingId}`, values);
				message.success('Formula updated');
			} else {
				await api.post('/api/formulas', values);
				message.success('Formula created');
			}
			setDrawerOpen(false);
			fetchFormulas();
		} catch (err) {
			if (err?.errorFields) return;
			message.error(err?.response?.data?.error || 'Failed to save formula');
		} finally {
			setSubmitting(false);
		}
	};

	const handleDelete = (id) => {
		Modal.confirm({
			title: 'Delete Formula',
			content: 'Are you sure you want to delete this formula? This cannot be undone.',
			okText: 'Delete',
			okType: 'danger',
			onOk: async () => {
				try {
					await api.delete(`/api/formulas/${id}`);
					message.success('Formula deleted');
					fetchFormulas();
				} catch {
					message.error('Failed to delete');
				}
			},
		});
	};

	const toggleHighYield = async (record) => {
		try {
			await api.put(`/api/formulas/${record.id}`, { highYield: !record.highYield });
			message.success(record.highYield ? 'Removed from high-yield' : 'Marked as high-yield');
			fetchFormulas();
		} catch {
			message.error('Failed to update');
		}
	};

	const openPdfResource = resource => navigate(`/learning/formula-books/${resource.resourceId || resource.id}${resource.matchPage ? `?page=${resource.matchPage}` : ''}`);
	const editPdfResource = resource => { setPdfEditing(resource); setPdfDrawerOpen(true); };
	const togglePdfStatus = async resource => {
		const publicationStatus = resource.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
		if (publicationStatus === 'PUBLISHED') {
			const blockReason = getPublicationBlockReason(resource, { subject: 'Formula Book PDF' });
			if (blockReason) { message.error(blockReason); return; }
		}
		try {
			await api.put(`/api/formula-books/${resource.resourceId || resource.id}`, { publicationStatus });
			message.success(publicationStatus === 'PUBLISHED' ? 'Published' : 'Moved to draft');
			fetchFormulas();
		} catch (err) { message.error(err?.response?.data?.error || 'Failed to update PDF status'); }
	};
	const reindexPdf = async resource => {
		try {
			const { data } = await api.post(`/api/formula-books/${resource.resourceId || resource.id}/reindex`);
			message.success(data?.message || 'PDF processing queued.');
			fetchFormulas({ silent: true });
		} catch (err) {
			message.error(err?.response?.data?.error || 'Could not queue PDF processing');
		}
	};
	const downloadPdf = async resource => {
		try {
			const res = await api.get(`/api/formula-books/${resource.resourceId || resource.id}/download`, { responseType: 'blob' });
			const url = URL.createObjectURL(res.data);
			const anchor = document.createElement('a');
			anchor.href = url; anchor.download = resource.originalFilename || 'formula-book.pdf'; anchor.click();
			URL.revokeObjectURL(url);
		} catch { message.error('Could not download this PDF'); }
	};
	const triggerPdfReplace = resource => { setReplacePdfTarget(resource); setTimeout(() => replacePdfInputRef.current?.click(), 0); };
	const replacePdfFile = async event => {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file || !replacePdfTarget) return;
		setPdfReplacing(true);
		try {
			const body = new FormData();
			body.append('file', file);
			await api.post(`/api/formula-books/${replacePdfTarget.resourceId || replacePdfTarget.id}/replace`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
			message.success('Replacement PDF uploaded. Indexing has started.');
			fetchFormulas();
		} catch (err) { message.error(err?.response?.data?.error || 'Could not replace the PDF'); }
		finally { setPdfReplacing(false); setReplacePdfTarget(null); }
	};
	const deleteResource = resource => {
		if (resource.type === 'PDF') {
			Modal.confirm({ title: 'Delete PDF Formula Book', content: 'The PDF and its indexed pages will be removed. This cannot be undone.', okText: 'Delete', okType: 'danger', onOk: async () => {
				try { await api.delete(`/api/formula-books/${resource.resourceId || resource.id}`); message.success('Deleted'); fetchFormulas(); }
				catch (err) { message.error(err?.response?.data?.error || 'Failed to delete'); }
			} });
			return;
		}
		handleDelete(resource.id);
	};
	const toggleResourceStatus = resource => resource.type === 'PDF' ? togglePdfStatus(resource) : undefined;
	const resourcePreview = resource => {
		if (resource.type === 'PDF') openPdfResource(resource);
		else { setPreviewFormula(resource); setPreviewOpen(true); }
	};

	const fetchAiModels = async (provider) => {
		const prov = provider || aiProvider || aiActiveProvider || 'openai';
		setAiModelsLoading(true);
		setAiModels([]);
		try {
			const { data } = await api.get(`/api/settings/ai-models?provider=${prov}`);
			const all = data.models || [];
			// For OpenAI, filter to a curated list of recommended models (same as other generators)
			const filtered = prov === 'openai'
				? all.filter(m => ['gpt-5.5', 'gpt-5.5-pro', 'gpt-5.4-pro', 'o3', 'o1-pro', 'gpt-5.4', 'gpt-5.2-pro', 'gpt-5.2', 'gpt-4.1', 'gpt-4o', 'gpt-4-turbo', 'gpt-5-mini', 'gpt-5.4-mini', 'o4-mini', 'gpt-4.1-mini', 'gpt-4o-mini'].some(approved => m.id.startsWith(approved)))
				: all;
			setAiModels(filtered);
			setAiModel(prev => prev || filtered[0]?.id);
		} catch {
			// silent — notFoundContent explains and the user can retry
		} finally {
			setAiModelsLoading(false);
		}
	};

	const fetchAiConfig = async () => {
		try {
			const { data } = await api.get('/api/settings/ai-config');
			setAiProviders(data.providers || []);
			const prov = data.activeProvider || 'openai';
			setAiActiveProvider(prov);
			setAiProvider(prev => prev || prov);
			setAiModel(prev => prev || data.activeModel || undefined);
			fetchAiModels(prov);
		} catch {
			// ignore — generation surfaces provider errors
		}
	};

	const openAiModal = () => {
		setAiModalOpen(true);
		fetchAiConfig();
	};

	const handleAiGenerate = async () => {
		if (!aiCourseId) return message.warning('Please select a course');
		if (!aiProvider) return message.warning('Please select an AI provider');
		if (!aiModel) return message.warning('Please select an AI model');
		const selectedCourse = courses.find(c => c.id === aiCourseId);
		if (!selectedCourse) return message.warning('Course not found');
		setAiGenerating(true);
		try {
			const payload = {
				courseId: aiCourseId,
				volumeId: aiVolumeId || undefined,
				moduleId: aiModuleId || undefined,
				topicId: aiTopicId || undefined,
				level: selectedCourse.level,
				year: aiYear,
				count: aiCount || undefined,
				provider: aiProvider || undefined,
				model: aiModel || undefined,
			};
			Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

			// Use SSE-based preview flow to avoid 504 gateway timeouts
			try {
				const token = localStorage.getItem('token');
				const baseUrl = api.defaults.baseURL || '';
				const response = await fetch(`${baseUrl}/api/formulas/generate-ai/preview`, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						...(token ? { Authorization: `Bearer ${token}` } : {}),
					},
					body: JSON.stringify(payload),
				});

				if (!response.ok) {
					// Non-SSE error response (validation errors, etc.)
					const errBody = await response.json().catch(() => ({}));
					throw new Error(errBody.message || errBody.error || `Server error ${response.status}`);
				}

				const contentType = response.headers.get('content-type') || '';
				if (!contentType.includes('text/event-stream')) {
					// Some proxies/errors return JSON with a 2xx status.
					const body = await response.json().catch(() => ({}));
					throw new Error(body.message || body.error || 'AI generation returned an unexpected (non-stream) response.');
				}

				// Parse SSE stream robustly across chunk boundaries (see lib/sse.js).
				let result = null;
				let sseError = null;
				let sseMeta = null;
				await readSseStream(response.body, (evt) => {
					if (evt.event === 'result') {
						result = evt.data;
					} else if (evt.event === 'error') {
						sseError = evt.data?.message || evt.data?.error || 'AI generation failed';
						sseMeta = { provider: evt.data?.provider, model: evt.data?.model, rawPreview: evt.data?.rawPreview };
					}
				});

				if (sseError) {
					const err = new Error(sseError);
					err.provider = sseMeta?.provider;
					err.model = sseMeta?.model;
					err.rawPreview = sseMeta?.rawPreview;
					throw err;
				}
				if (!result) throw new Error('AI returned no result. The generation may have failed or the stream closed early.');

				const gen = result.generated || null;
				const meta = result.meta || payload;
				setAiPreview(gen);
				setAiPreviewMeta(meta);
				const itemCount = (gen?.items || []).length;
				setAiSelectedIndices(Array.from({ length: itemCount }, (_, i) => i));
				setAiPreviewOpen(true);
				return;
			} catch (previewErr) {
				// If fetch itself fails (network error, not found), try legacy
				if (previewErr?.message?.includes('404') || previewErr?.name === 'TypeError') {
					// Fall through to legacy
				} else {
					throw previewErr;
				}
			}

			// Legacy fallback: direct save
			const res = await api.post('/api/formulas/generate-ai', payload);
			const count = res.data?.created || 0;
			message.success(`AI generated ${count} formula${count !== 1 ? 's' : ''} successfully!`);
			setAiModalOpen(false);
			fetchFormulas();
		} catch (err) {
			const base = err?.response?.data?.message || err?.response?.data?.error || err?.message || 'AI generation failed';
			const provider = err?.provider || err?.response?.data?.provider;
			const model = err?.model || err?.response?.data?.model;
			message.error(provider && model ? `${base} (${provider} / ${model})` : base);
		} finally {
			setAiGenerating(false);
		}
	};

	const acceptAiPreview = async (indices) => {
		if (!aiPreview?.items) return;
		const toSend = indices || aiSelectedIndices;
		if (!toSend || toSend.length === 0) {
			message.warning('Select at least one formula to add');
			return;
		}
		try {
			setAiAcceptLoading(true);
			const { data } = await api.post('/api/formulas/generate-ai/accept', {
				generated: aiPreview,
				meta: aiPreviewMeta,
				selectedIndices: toSend,
			});
			message.success(`Saved ${data?.created ?? 0} AI formula(s)`);
			setAiPreviewOpen(false);
			setAiModalOpen(false);
			setAiSelectedIndices([]);
			fetchFormulas();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Failed to save formulas');
		} finally {
			setAiAcceptLoading(false);
		}
	};

	const duplicateFormula = async (record) => {
		try {
			const { id, createdAt, updatedAt, course, volume, module: mod, topic, ...data } = record;
			data.name = `${data.name} (Copy)`;
			await api.post('/api/formulas', data);
			message.success('Formula duplicated');
			fetchFormulas();
		} catch {
			message.error('Failed to duplicate');
		}
	};

	const columns = [
		{
			title: 'Resource',
			key: 'resource',
			width: 330,
			render: (_, record) => (
				<Space align="start">
					{record.type === 'PDF' ? <div style={{ width: 76, height: 44, overflow: 'hidden', borderRadius: 4, flexShrink: 0 }}><PdfThumbnail url={record.thumbnailUrl} title={record.title} height={44} /></div> : record.highYield ? <StarFilled style={{ color: '#f59e0b', marginTop: 4 }} /> : <BookOutlined style={{ color: '#2563eb', marginTop: 4 }} />}
					<div style={{ minWidth: 0 }}>
						<div style={{ fontWeight: 600, color: '#102540' }}>{record.title}</div>
						{record.type === 'FORMULA' && <MathText text={record.formula} tag="div" style={{ fontSize: 12, color: '#475569', marginTop: 4, maxHeight: 42, overflow: 'hidden' }} />}
						{record.type === 'PDF' && record.originalFilename && <Typography.Text type="secondary" style={{ fontSize: 11 }} ellipsis>{record.originalFilename}</Typography.Text>}
					</div>
				</Space>
			)
		},
		{
			title: 'Type',
			key: 'type',
			width: 180,
			render: (_, record) => <Space size={4} wrap><ResourceTypeTag type={record.type} /><ResourceSourceTag type={record.type} source={record.source} /></Space>
		},
		{
			title: 'Level',
			key: 'level',
			width: 90,
			render: (_, record) => <Tag color={LEVEL_COLORS[record.level]}>{LEVEL_LABELS[record.level]}</Tag>
		},
		{
			title: 'Volume',
			key: 'volume',
			width: 150,
			render: (_, record) => record.volume?.name || <Typography.Text type="secondary">-</Typography.Text>
		},
		{
			title: 'Module',
			key: 'module',
			width: 170,
			render: (_, record) => record.type === 'PDF' ? <Tag>Whole Volume</Tag> : record.module?.name || <Typography.Text type="secondary">-</Typography.Text>
		},
		{
			title: 'Status',
			key: 'status',
			width: 190,
			render: (_, record) => (
				<Space size={4} wrap>
					<Tag color={record.status === 'PUBLISHED' ? 'green' : 'default'}>{record.status === 'PUBLISHED' ? 'Published' : record.status === 'ARCHIVED' ? 'Archived' : 'Draft'}</Tag>
					{record.type === 'PDF' && <ResourceProcessingBadge resource={record} compact />}
				</Space>
			)
		},
		{
			title: 'Actions',
			key: 'actions',
			width: 230,
			fixed: 'right',
			render: (_, record) => {
				if (record.type === 'PDF') {
					const processing = isResourceProcessing(record);
					const blockReason = record.status !== 'PUBLISHED' ? getPublicationBlockReason(record, { subject: 'Formula Book PDF' }) : null;
					return (
						<Space size={2}>
							<Tooltip title="Preview PDF"><Button size="small" type="text" icon={<EyeOutlined />} onClick={() => openPdfResource(record)} /></Tooltip>
							<Tooltip title="Edit details"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => editPdfResource(record)} /></Tooltip>
							<Tooltip title="Replace PDF"><Button size="small" type="text" icon={<UploadOutlined />} onClick={() => triggerPdfReplace(record)} /></Tooltip>
							<Tooltip title={processing ? 'Processing is already running' : record.processingStatus === 'FAILED' ? 'Retry Processing' : 'Re-index PDF'}><Button size="small" type="text" icon={<ReloadOutlined />} disabled={processing} onClick={() => reindexPdf(record)} /></Tooltip>
							<Tooltip title={blockReason || (record.status === 'PUBLISHED' ? 'Unpublish' : 'Publish')}><span><Button size="small" type="text" disabled={Boolean(blockReason)} icon={record.status === 'PUBLISHED' ? <StarFilled style={{ color: '#22c55e' }} /> : <StarOutlined />} onClick={() => togglePdfStatus(record)} /></span></Tooltip>
							<Tooltip title="Download"><Button size="small" type="text" icon={<DownloadOutlined />} onClick={() => downloadPdf(record)} /></Tooltip>
							<Tooltip title="Delete"><Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => deleteResource(record)} /></Tooltip>
						</Space>
					);
				}
				return (
				<Space size={2}>
					<Tooltip title="Preview"><Button size="small" type="text" icon={<EyeOutlined />} onClick={() => resourcePreview(record)} /></Tooltip>
					<Tooltip title="Edit"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => openEdit(record)} /></Tooltip>
					<Tooltip title={record.highYield ? 'Remove High-Yield' : 'Mark High-Yield'}><Button size="small" type="text" icon={record.highYield ? <StarFilled style={{ color: '#f59e0b' }} /> : <StarOutlined />} onClick={() => toggleHighYield(record)} /></Tooltip>
					<Tooltip title="Duplicate"><Button size="small" type="text" icon={<CopyOutlined />} onClick={() => duplicateFormula(record)} /></Tooltip>
					<Tooltip title="Delete"><Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => deleteResource(record)} /></Tooltip>
				</Space>
				);
			}
		}
	];

	return (
		<div>
			{/* Header */}
			<div style={{ marginBottom: 24 }}>
				<div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
					<div style={{
						width: 44, height: 44, borderRadius: 12,
						background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)',
						display: 'flex', alignItems: 'center', justifyContent: 'center',
					}}>
						<BookOutlined style={{ fontSize: 22, color: '#fff' }} />
					</div>
					<div>
						<Typography.Title level={3} style={{ margin: 0, color: '#102540' }}>
							Formula Book Master
						</Typography.Title>
						<Typography.Text type="secondary">
							Manage CFA formula cards — Simplified. Exam-focused. Built to help you pass.
						</Typography.Text>
					</div>
				</div>
			</div>

			{/* Filters */}
			<Card size="small" style={{ marginBottom: 16, borderRadius: 12, border: '1px solid #e2e8f0' }}>
				<Row gutter={[12, 12]} align="middle">
					<Col xs={24} sm={12} md={5}><Input prefix={<SearchOutlined />} placeholder="Search formulas and PDFs..." value={searchText} onChange={e => { setSearchText(e.target.value); setPage(1); }} allowClear /></Col>
					<Col xs={12} sm={6} md={2}><Select placeholder="Level" value={filterLevel} onChange={v => { setFilterLevel(v); setPage(1); }} options={[{ value: null, label: 'All Levels' }, ...LEVELS]} style={{ width: '100%' }} allowClear /></Col>
					<Col xs={12} sm={6} md={3}><Select placeholder="Course" value={filterCourseId} onChange={v => { setFilterCourseId(v); setFilterVolumeId(null); setFilterModuleId(null); setFilterTopicId(null); setPage(1); }} options={[{ value: null, label: 'All Courses' }, ...courses.map(c => ({ value: c.id, label: c.name }))]} style={{ width: '100%' }} allowClear showSearch optionFilterProp="label" /></Col>
					<Col xs={12} sm={6} md={3}><Select placeholder="Volume" value={filterVolumeId} onChange={v => { setFilterVolumeId(v); setFilterModuleId(null); setFilterTopicId(null); setPage(1); }} options={[{ value: null, label: 'All Volumes' }, ...filterVolumesList.map(v => ({ value: v.id, label: v.name }))]} style={{ width: '100%' }} allowClear showSearch optionFilterProp="label" /></Col>
					<Col xs={12} sm={6} md={3}><Select placeholder="Module" value={filterModuleId} onChange={v => { setFilterModuleId(v); setFilterTopicId(null); setPage(1); }} options={[{ value: null, label: 'All Modules' }, ...filterModulesList.map(m => ({ value: m.id, label: m.name }))]} style={{ width: '100%' }} allowClear showSearch optionFilterProp="label" /></Col>
					<Col xs={12} sm={6} md={3}><Select placeholder="Topic" value={filterTopicId} onChange={v => { setFilterTopicId(v); setPage(1); }} options={[{ value: null, label: 'All Topics' }, ...filterTopicsList.map(t => ({ value: t.id, label: t.name }))]} style={{ width: '100%' }} allowClear showSearch optionFilterProp="label" /></Col>
					<Col xs={12} sm={6} md={2}><Select placeholder="Source" value={filterSource} onChange={v => { setFilterSource(v); setPage(1); }} options={[{ value: null, label: 'All Sources' }, { value: 'AI', label: 'AI Generated' }, { value: 'MANUAL', label: 'Manual' }, { value: 'UPLOADED_PDF', label: 'Uploaded PDF' }]} style={{ width: '100%' }} allowClear /></Col>
					<Col xs={12} sm={6} md={2}><Select placeholder="Status" value={filterStatus} onChange={v => { setFilterStatus(v); setPage(1); }} options={[{ value: null, label: 'All' }, { value: 'DRAFT', label: 'Draft' }, { value: 'PUBLISHED', label: 'Published' }]} style={{ width: '100%' }} allowClear /></Col>
					<Col xs={12} sm={6} md={2}><Button type={filterHighYield ? 'primary' : 'default'} icon={<StarFilled />} onClick={() => { setFilterHighYield(!filterHighYield); setPage(1); }} style={filterHighYield ? { background: '#f59e0b', borderColor: '#f59e0b' } : { width: '100%' }} block>High-Yield</Button></Col>
					<Col xs={24} md={24} style={{ textAlign: 'right' }}>
						<Space wrap>
							<Button.Group>
								<Tooltip title="Card view"><Button type={viewMode === 'cards' ? 'primary' : 'default'} icon={<AppstoreOutlined />} onClick={() => { setViewMode('cards'); localStorage.setItem('milven.formula-resources.view', 'cards'); }} /></Tooltip>
								<Tooltip title="Table view"><Button type={viewMode === 'table' ? 'primary' : 'default'} icon={<OrderedListOutlined />} onClick={() => { setViewMode('table'); localStorage.setItem('milven.formula-resources.view', 'table'); }} /></Tooltip>
							</Button.Group>
							<Button icon={<RobotOutlined />} onClick={openAiModal} style={{ background: 'linear-gradient(135deg, #8b5cf6, #6366f1)', borderColor: '#8b5cf6', color: '#fff' }}>AI Generate</Button>
							<Button type="primary" icon={<PlusOutlined />} onClick={openCreate} style={{ background: '#102540', borderColor: '#102540' }}>Add Formula</Button>
							<Button icon={<FilePdfOutlined />} onClick={() => { setPdfEditing(null); setPdfDrawerOpen(true); }}>Upload PDF</Button>
						</Space>
					</Col>
				</Row>
			</Card>

			{/* Unified resources */}
			{loading ? (
				<div style={{ padding: 60, textAlign: 'center' }}><Spin size="large" /></div>
			) : formulas.length === 0 ? (
				<Card style={{ borderRadius: 12, border: '1px solid #e2e8f0', textAlign: 'center', padding: 40 }}><Empty description="No formula cards or PDFs found" /></Card>
			) : viewMode === 'cards' ? (
				<>
					<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 16 }}>
						{formulas.map(resource => (
							<FormulaResourceCard
								key={resource.resourceKey || resource.id}
								resource={resource}
								isAdmin
								onPreview={resourcePreview}
								onEdit={openEdit}
								onToggleHighYield={toggleHighYield}
								onDuplicate={duplicateFormula}
								onDelete={deleteResource}
								onOpenPdf={openPdfResource}
								onEditPdf={editPdfResource}
								onReplacePdf={triggerPdfReplace}
								onDownloadPdf={downloadPdf}
								onTogglePdfStatus={togglePdfStatus}
								onReindexPdf={reindexPdf}
							/>
						))}
					</div>
					<div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
						<Pagination current={page} pageSize={pageSize} total={total} showSizeChanger showTotal={count => `${count} resource${count === 1 ? '' : 's'}`} pageSizeOptions={[12, 24, 48]} onChange={(nextPage, nextSize) => { setPage(nextSize !== pageSize ? 1 : nextPage); setPageSize(nextSize); }} />
					</div>
				</>
			) : (
				<Card bodyStyle={{ padding: 0 }} style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}>
					<Table
						dataSource={formulas}
						columns={columns}
						rowKey={record => record.resourceKey || record.id}
						loading={loading}
						scroll={{ x: 1250 }}
						pagination={{
							current: page,
							pageSize,
							total,
							showSizeChanger: true,
							pageSizeOptions: ['10', '25', '50', '100'],
							onChange: (nextPage, nextSize) => { setPage(nextSize !== pageSize ? 1 : nextPage); setPageSize(nextSize); },
							showTotal: count => `${count} resource${count === 1 ? '' : 's'}`
						}}
					/>
				</Card>
			)}

			<AdminFormulaBookPdfDrawer
				open={pdfDrawerOpen}
				mode={pdfEditing ? 'edit' : 'upload'}
				book={pdfEditing ? { ...pdfEditing, id: pdfEditing.resourceId || pdfEditing.id } : null}
				courses={courses}
				volumes={volumes}
				onClose={() => { setPdfDrawerOpen(false); setPdfEditing(null); }}
				onSaved={fetchFormulas}
			/>
			<input ref={replacePdfInputRef} type="file" accept=".pdf" style={{ display: 'none' }} onChange={replacePdfFile} />

			{/* Create / Edit Drawer */}
			<Drawer
				title={editingId ? 'Edit Formula Card' : 'Create Formula Card'}
				placement="right"
				width={Math.min(680, typeof window !== 'undefined' ? window.innerWidth * 0.9 : 680)}
				open={drawerOpen}
				onClose={() => setDrawerOpen(false)}
				extra={
					<Space>
						<Button onClick={() => setDrawerOpen(false)}>Cancel</Button>
						<Button type="primary" loading={submitting} onClick={handleSubmit}
							style={{ background: '#102540', borderColor: '#102540' }}>
							{editingId ? 'Update' : 'Create'}
						</Button>
					</Space>
				}
			>
				<Form form={form} layout="vertical" autoComplete="off">
					{/* Section: Identity */}
					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Formula Identity</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Form.Item name="name" label="Formula Name" rules={[{ required: true }]}>
						<Input placeholder="e.g. Holding Period Return" />
					</Form.Item>

					{/* Section: Hierarchy */}
					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Curriculum Hierarchy</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Row gutter={12}>
						<Col span={8}>
							<Form.Item name="level" label="CFA Level" rules={[{ required: true }]}>
								<Select options={LEVELS} />
							</Form.Item>
						</Col>
						<Col span={8}>
							<Form.Item name="year" label="Year">
								<InputNumber min={2020} max={2040} style={{ width: '100%' }} />
							</Form.Item>
						</Col>
						<Col span={8}>
							<Form.Item name="order" label="Display Order">
								<InputNumber min={0} style={{ width: '100%' }} />
							</Form.Item>
						</Col>
					</Row>
					<Row gutter={12}>
						<Col span={12}>
							<Form.Item name="courseId" label="Course">
								<Select
									placeholder="Select course"
									options={courses.map(c => ({ value: c.id, label: c.name }))}
									allowClear
									showSearch
									optionFilterProp="label"
									onChange={v => {
										setFormCourseId(v);
										form.setFieldsValue({ volumeId: null, moduleId: null, topicId: null });
										setFormVolumeId(null);
										setFormModuleId(null);
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="volumeId" label="Volume">
								<Select
									placeholder="Select volume"
									options={formVolumes.map(v => ({ value: v.id, label: v.name }))}
									allowClear
									showSearch
									optionFilterProp="label"
									onChange={v => {
										setFormVolumeId(v);
										form.setFieldsValue({ moduleId: null, topicId: null });
										setFormModuleId(null);
									}}
								/>
							</Form.Item>
						</Col>
					</Row>
					<Row gutter={12}>
						<Col span={12}>
							<Form.Item name="moduleId" label="Learning Module">
								<Select
									placeholder="Select module"
									options={formModules.map(m => ({ value: m.id, label: m.name }))}
									allowClear
									showSearch
									optionFilterProp="label"
									onChange={v => {
										setFormModuleId(v);
										form.setFieldsValue({ topicId: null });
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="topicId" label="Topic">
								<Select
									placeholder="Select topic"
									options={formTopics.map(t => ({ value: t.id, label: t.name }))}
									allowClear
									showSearch
									optionFilterProp="label"
								/>
							</Form.Item>
						</Col>
					</Row>

					{/* Section: Formula Card Fields (5 mandatory + optional) */}
					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Formula Card — Mandatory Fields</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Form.Item name="formula" label="Formula (exact equation)" rules={[{ required: true }]}
						extra="Use plain text or LaTeX notation. E.g. HPR = (P1 - P0 + D1) / P0">
						<Input.TextArea rows={3} placeholder="HPR = (P1 - P0 + D1) / P0" style={{ fontFamily: 'monospace' }} />
					</Form.Item>
					<Form.Item name="variables" label="Variables (define every symbol)" rules={[{ required: true }]}>
						<Input.TextArea rows={3} placeholder="P0 = beginning price; P1 = ending price; D1 = income" />
					</Form.Item>
					<Form.Item name="interpretation" label="Interpretation (plain English)" rules={[{ required: true }]}>
						<Input.TextArea rows={2} placeholder="Measures total return over one holding period." />
					</Form.Item>
					<Form.Item name="whenToUse" label="When to Use (exam context)" rules={[{ required: true }]}>
						<Input placeholder="Use for single-period total return questions." />
					</Form.Item>
					<Form.Item name="watchOut" label="Watch-Out (common trap)" rules={[{ required: true }]}>
						<Input placeholder="Do not omit dividend/income." />
					</Form.Item>

					{/* Optional fields */}
					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Optional Fields</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Form.Item name="calculatorCue" label="Calculator Cue / Assumption Note">
						<Input.TextArea rows={2} placeholder="Optional: TI BA II Plus keystrokes or assumption note" />
					</Form.Item>
					<Form.Item name="losTag" label="LOS Tag">
						<Input placeholder="e.g. Calculate and interpret different approaches to return measurement" />
					</Form.Item>
					<Form.Item name="highYield" valuePropName="checked" label="High-Yield Formula">
						<Switch checkedChildren="Yes" unCheckedChildren="No" />
					</Form.Item>
				</Form>
			</Drawer>

			{/* AI Generate Modal */}
			<Modal
				title={
					<Space>
						<div style={{
							width: 36, height: 36, borderRadius: 10,
							background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
							display: 'flex', alignItems: 'center', justifyContent: 'center',
						}}>
							<RobotOutlined style={{ fontSize: 18, color: '#fff' }} />
						</div>
						<div>
							<div style={{ fontWeight: 700, color: '#102540', fontSize: 16 }}>AI Formula Generator</div>
							<div style={{ fontSize: 12, color: '#64748b', fontWeight: 400 }}>Select curriculum hierarchy to generate formulas</div>
						</div>
					</Space>
				}
				open={aiModalOpen}
				onCancel={() => { if (!aiGenerating) setAiModalOpen(false); }}
				width={640}
				centered
				footer={
					<Space>
						<Button onClick={() => setAiModalOpen(false)} disabled={aiGenerating}>Cancel</Button>
						<Button
							type="primary"
							icon={<ThunderboltOutlined />}
							loading={aiGenerating}
							onClick={handleAiGenerate}
							style={{ background: 'linear-gradient(135deg, #8b5cf6, #6366f1)', borderColor: '#8b5cf6' }}
						>
							{aiGenerating ? 'Generating…' : 'Generate Preview'}
						</Button>
					</Space>
				}
				closable={!aiGenerating}
				maskClosable={!aiGenerating}
			>
				{aiGenerating ? (
					<div style={{ textAlign: 'center', padding: '40px 0' }}>
						<Spin size="large" />
						<div style={{ marginTop: 16, color: '#64748b', fontSize: 14 }}>
							AI is generating {aiCount ? `${aiCount} formula${aiCount !== 1 ? 's' : ''}` : 'all formulas'}…
						</div>
						<div style={{ marginTop: 8, color: '#94a3b8', fontSize: 12 }}>
							This may take 15–30 seconds. Please do not close this window.
						</div>
					</div>
				) : (
					<div>
						<div style={{ marginBottom: 20, padding: '12px 16px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
							<Typography.Text style={{ fontSize: 13, color: '#475569' }}>
								Select the curriculum hierarchy below. AI will generate formula cards with all mandatory fields
								(formula, variables, interpretation, when to use, watch-out) populated from CFA curriculum knowledge.
								Leave Count empty to generate all formulas for the selected scope.
							</Typography.Text>
						</div>

						<Row gutter={[12, 16]}>
							<Col span={24}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Course *</Typography.Text>
								<Select
									placeholder="Select course"
									value={aiCourseId}
									onChange={v => { setAiCourseId(v); setAiVolumeId(null); setAiModuleId(null); setAiTopicId(null); }}
									options={courses.map(c => ({ value: c.id, label: `${c.name} (${LEVEL_LABELS[c.level] || c.level})` }))}
									style={{ width: '100%', marginTop: 4 }}
									allowClear
									showSearch
									optionFilterProp="label"
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Volume</Typography.Text>
								<Select
									placeholder="All volumes"
									value={aiVolumeId}
									onChange={v => { setAiVolumeId(v); setAiModuleId(null); setAiTopicId(null); }}
									options={aiVolumes.map(v => ({ value: v.id, label: v.name }))}
									style={{ width: '100%', marginTop: 4 }}
									allowClear
									showSearch
									optionFilterProp="label"
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Learning Module</Typography.Text>
								<Select
									placeholder="All modules"
									value={aiModuleId}
									onChange={v => { setAiModuleId(v); setAiTopicId(null); }}
									options={aiModules.map(m => ({ value: m.id, label: m.name }))}
									style={{ width: '100%', marginTop: 4 }}
									allowClear
									showSearch
									optionFilterProp="label"
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Topic</Typography.Text>
								<Select
									placeholder="All topics"
									value={aiTopicId}
									onChange={setAiTopicId}
									options={aiTopics.map(t => ({ value: t.id, label: t.name }))}
									style={{ width: '100%', marginTop: 4 }}
									allowClear
									showSearch
									optionFilterProp="label"
								/>
							</Col>
							<Col span={6}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Count</Typography.Text>
								<InputNumber
									min={1}
									max={100}
									value={aiCount}
									onChange={setAiCount}
									placeholder="All"
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
							<Col span={6}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Year</Typography.Text>
								<InputNumber
									min={2020}
									max={2040}
									value={aiYear}
									onChange={setAiYear}
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>AI Provider *</Typography.Text>
								<Select
									placeholder="Select provider"
									value={aiProvider}
									onChange={v => { setAiProvider(v); setAiActiveProvider(v); setAiModel(undefined); fetchAiModels(v); }}
									options={aiProviders.length > 0
										? aiProviders.map(p => ({ value: p.id, label: `${p.label}${p.hasKey ? '' : ' (no key)'}` }))
										: [{ value: 'openai', label: 'OpenAI' }, { value: 'anthropic', label: 'Anthropic (Claude)' }]
									}
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>AI Model *</Typography.Text>
								<Select
									showSearch
									optionFilterProp="label"
									loading={aiModelsLoading}
									placeholder={aiModelsLoading ? 'Loading models…' : 'Select model'}
									value={aiModel}
									onChange={setAiModel}
									options={aiModels.map(m => ({ value: m.id, label: m.display_name ? `${m.display_name} (${m.id})` : m.id }))}
									notFoundContent={aiModelsLoading ? 'Loading…' : 'No models found — check API key in Settings'}
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
						</Row>
					</div>
				)}
			</Modal>

			{/* AI Generated Formulas Preview */}
			<Modal
				title={<span><RobotOutlined style={{ marginRight: 8 }} />AI Generated Formulas Preview</span>}
				open={aiPreviewOpen}
				onCancel={() => { if (!aiAcceptLoading) { setAiPreviewOpen(false); setAiSelectedIndices([]); } }}
				closable={!aiAcceptLoading}
				maskClosable={!aiAcceptLoading}
				footer={null}
				width={1400}
				centered
				className="modern-modal"
			>
				{(() => {
					const totalCount = (aiPreview?.items || []).length;
					const allSelected = aiSelectedIndices.length === totalCount && totalCount > 0;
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
								Formula Cards
							</Typography.Text>
						</div>
					) : null;
				})()}
				<div style={{ maxHeight: '65vh', overflow: 'auto' }}>
					<Space direction="vertical" style={{ width: '100%' }} size={12}>
						{(aiPreview?.items || []).map((f, idx) => {
							const isChecked = aiSelectedIndices.includes(idx);
							return (
								<Card key={idx} size="small" style={{ borderRadius: 14, borderWidth: 2, borderColor: isChecked ? '#91caff' : '#d9d9d9', background: isChecked ? '#f6ffed' : undefined }}>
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
											<div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
												<Typography.Text strong style={{ fontSize: 15, color: '#102540' }}>{f.name}</Typography.Text>
												{f.highYield && <Tag color="gold" style={{ fontSize: 11 }}>HIGH-YIELD</Tag>}
											</div>
											{/* Formula */}
											<div style={{ background: '#f0f4f8', borderRadius: 8, padding: '10px 14px', marginBottom: 10, border: '1px solid #e2e8f0' }}>
												<Typography.Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}>FORMULA</Typography.Text>
												<div style={{ fontFamily: "'Cambria Math', Georgia, serif", fontSize: 16, fontWeight: 600, color: '#102540', marginTop: 2, whiteSpace: 'pre-wrap' }} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(f.formula) }} />
											</div>
											{/* Variables */}
											<div style={{ marginBottom: 8 }}>
												<Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b' }}>Variables</Typography.Text>
												<div style={{ fontSize: 13, color: '#374151', marginTop: 2 }} dangerouslySetInnerHTML={{ __html: formatVariablesHtml(f.variables) }} />
											</div>
											{/* Interpretation */}
											<div style={{ marginBottom: 8, padding: '8px 12px', background: '#f8fafc', borderRadius: 6, borderLeft: '3px solid #3b82f6' }}>
												<Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b' }}>Interpretation</Typography.Text>
												<div style={{ fontSize: 13, color: '#374151', marginTop: 2 }}>{f.interpretation}</div>
											</div>
											<Row gutter={12}>
												<Col span={12}>
													<div style={{ marginBottom: 8 }}>
														<Tag color="blue" style={{ fontWeight: 600, fontSize: 11 }}>WHEN TO USE</Tag>
														<div style={{ fontSize: 13, color: '#374151', marginTop: 4 }}>{f.whenToUse}</div>
													</div>
												</Col>
												<Col span={12}>
													<div style={{ marginBottom: 8, padding: '6px 10px', background: '#fef3c7', borderRadius: 6, borderLeft: '3px solid #f59e0b' }}>
														<Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase', color: '#92400e' }}>Watch-Out</Typography.Text>
														<div style={{ fontSize: 13, color: '#92400e', marginTop: 2 }}>{f.watchOut}</div>
													</div>
												</Col>
											</Row>
											{f.calculatorCue && (
												<div style={{ marginBottom: 6, padding: '6px 10px', background: '#f0fdf4', borderRadius: 6, borderLeft: '3px solid #22c55e', fontSize: 13 }}>
													<Typography.Text strong style={{ fontSize: 11, color: '#166534' }}>Calculator Cue: </Typography.Text><span dangerouslySetInnerHTML={{ __html: formatProseWithMath(f.calculatorCue) }} />
												</div>
											)}
											{f.workedExample && (
												<Collapse size="small" style={{ marginBottom: 6, background: '#fefce8', border: '1px solid #fde68a', borderRadius: 6 }} items={[{
													key: 'we',
													label: <span style={{ fontWeight: 600, fontSize: 11, textTransform: 'uppercase', color: '#92400e' }}>Worked Example</span>,
													children: (
														<div style={{ fontSize: 12, lineHeight: 1.6 }}>
															{f.workedExample.given && <div style={{ marginBottom: 6 }}><strong>Given:</strong> <span dangerouslySetInnerHTML={{ __html: formatProseWithMath(f.workedExample.given) }} /></div>}
															{f.workedExample.steps && f.workedExample.steps.map((s, si) => <div key={si} style={{ marginBottom: 3 }}><span style={{ color: '#3b82f6', fontWeight: 600 }}>Step {si + 1}:</span> <span dangerouslySetInnerHTML={{ __html: formatProseWithMath(s) }} /></div>)}
															{f.workedExample.answer && <div style={{ marginTop: 6, padding: '6px 10px', background: '#ecfdf5', borderRadius: 6, fontWeight: 700, color: '#065f46' }} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(f.workedExample.answer) }} />}
															{f.workedExample.interpretation && <div style={{ marginTop: 4, fontSize: 11, color: '#64748b', fontStyle: 'italic' }}>{f.workedExample.interpretation}</div>}
														</div>
													),
												}]} />
											)}
											{f.losTag && (
												<div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
													<strong>LOS:</strong> {f.losTag}
												</div>
											)}
										</div>
										<Button size="small" type="link" disabled={aiAcceptLoading} onClick={() => acceptAiPreview([idx])}>Add</Button>
									</div>
								</Card>
							);
						})}
					</Space>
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
							style={{ background: '#102540', borderColor: '#102540' }}
						>
							Add selected ({aiSelectedIndices.length})
						</Button>
						<Button onClick={() => { if (!aiAcceptLoading) { setAiPreviewOpen(false); setAiSelectedIndices([]); } }} disabled={aiAcceptLoading}>
							Back
						</Button>
					</Space>
					<Typography.Text type="secondary" style={{ fontSize: 12 }}>
						Review formulas before adding to the system
					</Typography.Text>
				</div>
			</Modal>

			{/* Preview Modal (Formula Card) */}
			<Modal
				open={previewOpen}
				onCancel={() => { setPreviewOpen(false); setPreviewFormula(null); }}
				footer={null}
				width={900}
				centered
				title={null}
				styles={{ body: { padding: 0 } }}
			>
				{previewFormula && <FormulaCardPreview formula={previewFormula} />}
			</Modal>
		</div>
	);
}

// ─── FormulaCardPreview ─────────────────────────────────────
function FormulaCardPreview({ formula }) {
	return (
		<div style={{ background: '#fff', borderRadius: 16, overflow: 'hidden' }}>
			{/* Header stripe */}
			<div style={{
				background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)',
				padding: '16px 24px',
				display: 'flex', justifyContent: 'space-between', alignItems: 'center',
			}}>
				<div>
					<Typography.Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>
						{LEVEL_LABELS[formula.level]} {formula.volume?.name ? `| ${formula.volume.name}` : ''}
					</Typography.Text>
					<Typography.Title level={4} style={{ margin: 0, color: '#fff' }}>
						{formula.name}
					</Typography.Title>
				</div>
				{formula.highYield && (
					<Tag color="gold" style={{ fontWeight: 600, fontSize: 11 }}>HIGH-YIELD</Tag>
				)}
			</div>

			{/* Body */}
			<div style={{ padding: '20px 24px' }}>
				{/* Formula */}
				<div style={{
					background: '#f0f4f8', borderRadius: 10, padding: '14px 18px',
					marginBottom: 16, border: '1px solid #e2e8f0',
				}}>
					<Typography.Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}>
						FORMULA
					</Typography.Text>
					<div style={{
						fontFamily: "'Cambria Math', 'Latin Modern Math', 'STIX Two Math', Georgia, serif",
						fontSize: 18, fontWeight: 600, color: '#102540',
						marginTop: 4, lineHeight: 1.5, whiteSpace: 'pre-wrap',
					}} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(formula.formula) }} />
				</div>

				{/* Variables */}
				<div style={{ marginBottom: 14 }}>
					<Typography.Text strong style={{ color: '#102540', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
						Variables
					</Typography.Text>
					<div style={{ color: '#374151', fontSize: 13, marginTop: 4, lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: formatVariablesHtml(formula.variables) }} />
				</div>

				{/* Interpretation */}
				<div style={{ marginBottom: 14, padding: '10px 14px', background: '#f8fafc', borderRadius: 8, borderLeft: '3px solid #3b82f6' }}>
					<Typography.Text strong style={{ color: '#102540', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
						Interpretation
					</Typography.Text>
					<div style={{ color: '#374151', fontSize: 13, marginTop: 2 }}>
						{formula.interpretation}
					</div>
				</div>

				{/* When to Use */}
				<div style={{ marginBottom: 14 }}>
					<Tag color="blue" style={{ fontWeight: 600, fontSize: 11 }}>WHEN TO USE</Tag>
					<div style={{ color: '#374151', fontSize: 13, marginTop: 4 }}>
						{formula.whenToUse}
					</div>
				</div>

				{/* Watch-Out */}
				<div style={{
					marginBottom: 14, padding: '10px 14px',
					background: '#fef3c7', borderRadius: 8, borderLeft: '3px solid #f59e0b',
				}}>
					<Typography.Text strong style={{ color: '#92400e', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
						Watch-Out
					</Typography.Text>
					<div style={{ color: '#92400e', fontSize: 13, marginTop: 2 }}>
						{formula.watchOut}
					</div>
				</div>

				{/* Optional: Calculator Cue */}
				{formula.calculatorCue && (
					<div style={{
						marginBottom: 14, padding: '10px 14px',
						background: '#f0fdf4', borderRadius: 8, borderLeft: '3px solid #22c55e',
					}}>
						<Typography.Text strong style={{ color: '#166534', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
							Calculator Cue
						</Typography.Text>
						<div style={{ color: '#166534', fontSize: 13, marginTop: 2 }} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(formula.calculatorCue) }} />
					</div>
				)}

				{/* Worked Example */}
				{formula.workedExample && (
					<div style={{ marginBottom: 14 }}>
						<Collapse size="small" style={{ background: '#fefce8', borderRadius: 8, border: '1px solid #fde68a' }} items={[{
							key: 'we',
							label: <span style={{ fontWeight: 600, color: '#102540', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>Worked Example</span>,
							children: (
								<div style={{ fontSize: 13, lineHeight: 1.7 }}>
									{formula.workedExample.given && (
										<div style={{ marginBottom: 10 }}>
											<div style={{ fontWeight: 600, color: '#102540', fontSize: 11, textTransform: 'uppercase', marginBottom: 2 }}>Given</div>
											<div style={{ padding: '8px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', whiteSpace: 'pre-wrap' }} dangerouslySetInnerHTML={{ __html: formatProseWithMath(formula.workedExample.given) }} />
										</div>
									)}
									{formula.workedExample.formula && (
										<div style={{ marginBottom: 10 }}>
											<div style={{ fontWeight: 600, color: '#102540', fontSize: 11, textTransform: 'uppercase', marginBottom: 2 }}>Formula</div>
											<div style={{ padding: '8px 12px', background: '#f0f4f8', borderRadius: 6, border: '1px solid #e2e8f0', fontFamily: "'Cambria Math', Georgia, serif", fontWeight: 600 }} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(formula.workedExample.formula) }} />
										</div>
									)}
									{formula.workedExample.steps && formula.workedExample.steps.length > 0 && (
										<div style={{ marginBottom: 10 }}>
											<div style={{ fontWeight: 600, color: '#102540', fontSize: 11, textTransform: 'uppercase', marginBottom: 2 }}>Steps</div>
											<div style={{ padding: '8px 12px', background: '#fff', borderRadius: 6, border: '1px solid #e2e8f0' }}>
												{formula.workedExample.steps.map((step, si) => (
													<div key={si} style={{ marginBottom: 4, paddingLeft: 4 }}>
														<span style={{ fontWeight: 600, color: '#3b82f6', marginRight: 6 }}>Step {si + 1}:</span>
														<span dangerouslySetInnerHTML={{ __html: formatProseWithMath(step) }} />
													</div>
												))}
											</div>
										</div>
									)}
									{formula.workedExample.answer && (
										<div style={{ marginBottom: 10, padding: '10px 14px', background: '#ecfdf5', borderRadius: 8, borderLeft: '3px solid #10b981' }}>
											<div style={{ fontWeight: 600, color: '#065f46', fontSize: 11, textTransform: 'uppercase', marginBottom: 2 }}>Final Answer</div>
											<div style={{ fontWeight: 700, color: '#065f46', fontSize: 15 }} dangerouslySetInnerHTML={{ __html: formatFormulaHtml(formula.workedExample.answer) }} />
										</div>
									)}
									{formula.workedExample.interpretation && (
										<div style={{ padding: '8px 12px', background: '#f0f7ff', borderRadius: 6, borderLeft: '3px solid #3b82f6' }}>
											<div style={{ fontWeight: 600, color: '#1e40af', fontSize: 11, textTransform: 'uppercase', marginBottom: 2 }}>Interpretation</div>
											<div style={{ color: '#1e3a5a', fontSize: 13 }}>{formula.workedExample.interpretation}</div>
										</div>
									)}
								</div>
							),
						}]} />
					</div>
				)}

				{/* LOS Tag */}
				{formula.losTag && (
					<div style={{ marginTop: 8, padding: '8px 12px', background: '#f8fafc', borderRadius: 6, border: '1px dashed #cbd5e1' }}>
						<Typography.Text style={{ fontSize: 11, color: '#64748b' }}>
							<strong>LOS:</strong> {formula.losTag}
						</Typography.Text>
					</div>
				)}
			</div>

			{/* Footer */}
			<div style={{
				padding: '10px 24px', borderTop: '1px solid #e2e8f0',
				display: 'flex', justifyContent: 'space-between', alignItems: 'center',
				background: '#f8fafc',
			}}>
				<Typography.Text style={{ fontSize: 11, color: '#94a3b8' }}>
					Milven Finance School | Formula Book {formula.year}
				</Typography.Text>
				<Typography.Text style={{ fontSize: 11, color: '#94a3b8' }}>
					{formula.topic?.name || ''} {formula.module?.name ? `• ${formula.module.name}` : ''}
				</Typography.Text>
			</div>
		</div>
	);
}

export default AdminFormulas;
