import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, Form, Input, Button, Select, message, Space, Typography, Table, Modal, Drawer, Tag, Tooltip, Switch, InputNumber, Row, Col, Divider, Empty, Spin, Checkbox, Tabs } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, SearchOutlined, FileTextOutlined, RobotOutlined, ThunderboltOutlined, CheckCircleOutlined, CopyOutlined, StarFilled, StarOutlined, UploadOutlined, FilePdfOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../lib/api';
import MathText, { MathVariables } from '../../components/MathText';
import AdminSummaryPdfDrawer from '../../components/summarySheets/AdminSummaryPdfDrawer';
import ResourceProcessingBadge from '../../components/resources/ResourceProcessingBadge';
import { getPublicationBlockReason, isResourceProcessing } from '../../lib/resourceProcessing.js';

const LEVELS = [
	{ value: 'LEVEL1', label: 'Level I' },
	{ value: 'LEVEL2', label: 'Level II' },
	{ value: 'LEVEL3', label: 'Level III' },
];
const LEVEL_COLORS = { LEVEL1: 'blue', LEVEL2: 'purple', LEVEL3: 'gold' };
const LEVEL_LABELS = { LEVEL1: 'Level I', LEVEL2: 'Level II', LEVEL3: 'Level III' };
const STATUS_COLORS = { DRAFT: 'default', PUBLISHED: 'green' };

export function AdminSummarySheets() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const [form] = Form.useForm();
	const [sheets, setSheets] = useState([]);
	const [loading, setLoading] = useState(false);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(25);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [editingId, setEditingId] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewSheet, setPreviewSheet] = useState(null);
	const [filterSource, setFilterSource] = useState(null);
	const [pdfDrawerOpen, setPdfDrawerOpen] = useState(false);
	const [pdfEditing, setPdfEditing] = useState(null);
	const [pdfPreselect, setPdfPreselect] = useState(null);
	const [replaceTarget, setReplaceTarget] = useState(null);
	const replaceInputRef = useRef(null);

	// AI Generate
	const [aiModalOpen, setAiModalOpen] = useState(false);
	const [aiGenerating, setAiGenerating] = useState(false);
	const [aiCourseId, setAiCourseId] = useState(null);
	const [aiVolumeId, setAiVolumeId] = useState(null);
	const [aiModuleId, setAiModuleId] = useState(null);
	const [aiCount, setAiCount] = useState(null);
	const [aiYear, setAiYear] = useState(2026);

	// AI Provider / Model selection (mirrors AdminQuestions.jsx)
	const [aiProviders, setAiProviders] = useState([]);
	const [aiActiveProvider, setAiActiveProvider] = useState('openai');
	const [aiProvider, setAiProvider] = useState(undefined);
	const [aiModel, setAiModel] = useState(undefined);
	const [aiModels, setAiModels] = useState([]);
	const [aiModelsLoading, setAiModelsLoading] = useState(false);
	const [aiDeepValidation, setAiDeepValidation] = useState(false);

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
	const [filterStatus, setFilterStatus] = useState(null);
	const [searchText, setSearchText] = useState('');

	// Lookup data
	const [courses, setCourses] = useState([]);
	const [volumes, setVolumes] = useState([]);
	const [modules, setModules] = useState([]);

	// Form cascading selects
	const [formCourseId, setFormCourseId] = useState(null);
	const [formVolumeId, setFormVolumeId] = useState(null);
	const [formModuleId, setFormModuleId] = useState(null);

	const formVolumes = useMemo(() => {
		if (!formCourseId) return volumes;
		return volumes.filter(v => v.courseLinks?.some(cl => cl.courseId === formCourseId));
	}, [formCourseId, volumes]);

	const formModules = useMemo(() => {
		let list = modules;
		if (formCourseId) list = list.filter(m => m.courseId === formCourseId);
		if (formVolumeId) list = list.filter(m => m.volumeId === formVolumeId);
		return list;
	}, [formCourseId, formVolumeId, modules]);

	const filterVolumeOptions = useMemo(() => {
		let list = volumes;
		if (filterCourseId) list = list.filter(volume => volume.courseLinks?.some(link => link.courseId === filterCourseId));
		return list.map(volume => ({ value: volume.id, label: volume.name }));
	}, [volumes, filterCourseId]);

	const filterModuleOptions = useMemo(() => {
		let list = modules;
		if (filterCourseId) list = list.filter(module => module.courseId === filterCourseId);
		if (filterVolumeId) list = list.filter(module => module.volumeId === filterVolumeId);
		return list.map(module => ({ value: module.id, label: module.name }));
	}, [modules, filterCourseId, filterVolumeId]);


	// AI modal cascading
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


	// Load lookup data
	useEffect(() => {
		api.get('/api/cms/courses').then(r => setCourses(r.data?.courses || [])).catch(() => {});
		api.get('/api/cms/volumes').then(r => setVolumes(r.data?.volumes || [])).catch(() => {});
	}, []);

	useEffect(() => {
		if (courses.length) {
			api.get('/api/cms/modules').then(r => setModules(r.data?.modules || [])).catch(() => {});
		}
	}, [courses]);

	// Load sheets
	const fetchSheets = useCallback(async (options = {}) => {
		if (!options.silent) setLoading(true);
		try {
			const params = { page, limit: pageSize };
			if (filterLevel) params.level = filterLevel;
			if (filterCourseId) params.courseId = filterCourseId;
			if (filterVolumeId) params.volumeId = filterVolumeId;
			if (filterModuleId) params.moduleId = filterModuleId;
			if (filterStatus) params.status = filterStatus;
			if (filterSource) params.source = filterSource;
			if (searchText) params.search = searchText;
			const res = await api.get('/api/summary-sheets', { params });
			setSheets(res.data?.sheets || []);
			setTotal(res.data?.total || 0);
			return { ok: true };
		} catch (err) {
			if (!options.silent) message.error('Failed to load summary sheets');
			return { ok: false, status: err?.response?.status, retryAfter: Number(err?.response?.headers?.['retry-after']) || 0 };
		} finally {
			if (!options.silent) setLoading(false);
		}
	}, [page, pageSize, filterLevel, filterCourseId, filterVolumeId, filterModuleId, filterStatus, filterSource, searchText]);

	useEffect(() => { fetchSheets(); }, [fetchSheets]);

	const openCreate = () => {
		setEditingId(null);
		form.resetFields();
		form.setFieldsValue({ level: 'LEVEL1', order: 0, status: 'DRAFT', year: 2026 });
		setFormCourseId(null); setFormVolumeId(null); setFormModuleId(null);
		setDrawerOpen(true);
	};

	const openEdit = (record) => {
		setEditingId(record.id);
		form.setFieldsValue({
			title: record.title,
			level: record.level,
			courseId: record.courseId,
			volumeId: record.volumeId,
			moduleId: record.moduleId,
			year: record.year || 2026,
			snapshot: record.snapshot || '',
			useCase: record.useCase || '',
			order: record.order || 0,
			status: record.status || 'DRAFT',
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
				await api.put(`/api/summary-sheets/${editingId}`, values);
				message.success('Summary sheet updated');
			} else {
				await api.post('/api/summary-sheets', values);
				message.success('Summary sheet created');
			}
			setDrawerOpen(false);
			fetchSheets();
		} catch (err) {
			if (err?.errorFields) return;
			message.error(err?.response?.data?.error || 'Failed to save');
		} finally {
			setSubmitting(false);
		}
	};

	const handleDelete = (id) => {
		Modal.confirm({
			title: 'Delete Summary Sheet',
			content: 'Are you sure? This cannot be undone.',
			okText: 'Delete',
			okType: 'danger',
			onOk: async () => {
				try {
					await api.delete(`/api/summary-sheets/${id}`);
					message.success('Deleted');
					fetchSheets();
				} catch {
					message.error('Failed to delete');
				}
			},
		});
	};

	const toggleStatus = async (record) => {
		const newStatus = record.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
		if (newStatus === 'PUBLISHED' && record.sourceType === 'UPLOADED_PDF') {
			const blockReason = getPublicationBlockReason(record, { subject: 'Summary Sheet PDF' });
			if (blockReason) { message.error(blockReason); return; }
		}
		try {
			await api.put(`/api/summary-sheets/${record.id}`, { status: newStatus });
			message.success(newStatus === 'PUBLISHED' ? 'Published' : 'Moved to draft');
			fetchSheets();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Failed to update status');
		}
	};
	const reindexPdf = async (record) => {
		try {
			const { data } = await api.post(`/api/summary-sheets/${record.id}/reindex`);
			message.success(data?.message || 'PDF processing queued.');
			fetchSheets({ silent: true });
		} catch (err) {
			message.error(err?.response?.data?.error || 'Could not queue PDF processing');
		}
	};

	const fetchAiModels = async (provider) => {
		const prov = provider || aiProvider || aiActiveProvider || 'openai';
		setAiModelsLoading(true);
		setAiModels([]);
		try {
			const { data } = await api.get(`/api/settings/ai-models?provider=${prov}`);
			const all = data.models || [];
			// For OpenAI, filter to a curated list of recommended models (same as AdminQuestions)
			const filtered = prov === 'openai'
				? all.filter(m => ['gpt-5.5', 'gpt-5.5-pro', 'gpt-5.4-pro', 'o3', 'o1-pro', 'gpt-5.4', 'gpt-5.2-pro', 'gpt-5.2', 'gpt-4.1', 'gpt-4o', 'gpt-4-turbo', 'gpt-5-mini', 'gpt-5.4-mini', 'o4-mini', 'gpt-4.1-mini', 'gpt-4o-mini'].some(approved => m.id.startsWith(approved)))
				: all;
			setAiModels(filtered);
			setAiModel(prev => prev || filtered[0]?.id);
		} catch {
			// silent — user can still regenerate; error surfaced by notFoundContent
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
			// ignore — generation will surface any provider error
		}
	};

	const openAiModal = () => {
		setAiModalOpen(true);
		fetchAiConfig();
	};

	const handleAiGenerate = async () => {
		if (!aiCourseId) return message.warning('Please select a course');
		const selectedCourse = courses.find(c => c.id === aiCourseId);
		if (!selectedCourse) return message.warning('Course not found');
		setAiGenerating(true);
		try {
			const payload = {
				courseId: aiCourseId,
				volumeId: aiVolumeId || undefined,
				moduleId: aiModuleId || undefined,
				level: selectedCourse.level,
				year: aiYear,
				count: aiCount || undefined,
				provider: aiProvider || undefined,
				model: aiModel || undefined,
				deepValidation: aiDeepValidation || undefined,
			};
			Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

			const res = await api.post('/api/summary-sheets/generate-ai/preview', payload);
			const gen = res.data?.generated || null;
			const meta = res.data?.meta || payload;
			setAiPreview(gen);
			setAiPreviewMeta(meta);
			const itemCount = (gen?.items || []).length;
			setAiSelectedIndices(Array.from({ length: itemCount }, (_, i) => i));
			setAiPreviewOpen(true);
		} catch (err) {
			message.error(err?.response?.data?.error || err?.message || 'AI generation failed');
		} finally {
			setAiGenerating(false);
		}
	};

	const acceptAiPreview = async (indices) => {
		if (!aiPreview?.items) return;
		const toSend = indices || aiSelectedIndices;
		if (!toSend || toSend.length === 0) {
			message.warning('Select at least one summary sheet to add');
			return;
		}
		try {
			setAiAcceptLoading(true);
			const { data } = await api.post('/api/summary-sheets/generate-ai/accept', {
				generated: aiPreview,
				meta: aiPreviewMeta,
				selectedIndices: toSend,
			});
			message.success(`Saved ${data?.created ?? 0} summary sheet(s)`);
			if (Array.isArray(data?.skipped) && data.skipped.length > 0) {
				message.warning(`${data.skipped.length} item(s) skipped (failed generation or save).`);
			}
			setAiPreviewOpen(false);
			setAiModalOpen(false);
			setAiSelectedIndices([]);
			fetchSheets();
		} catch (err) {
			message.error(err?.response?.data?.error || 'Failed to save');
		} finally {
			setAiAcceptLoading(false);
		}
	};

	const openPdfUpload = () => {
		setPdfEditing(null);
		setPdfPreselect(null);
		setPdfDrawerOpen(true);
	};

	useEffect(() => {
		if (searchParams.get('uploadPdf') !== '1') return;
		setPdfEditing(null);
		setPdfPreselect({
			courseId: searchParams.get('courseId') || undefined,
			volumeId: searchParams.get('volumeId') || undefined,
			moduleId: searchParams.get('moduleId') || undefined,
			year: 2026
		});
		setPdfDrawerOpen(true);
	}, [searchParams]);

	const openPdfEdit = (record) => {
		setPdfEditing(record);
		setPdfDrawerOpen(true);
	};

	const triggerReplacePdf = (record) => {
		setReplaceTarget(record);
		setTimeout(() => replaceInputRef.current?.click(), 0);
	};

	const handleReplaceFile = async (event) => {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file || !replaceTarget) return;
		if (!/\.pdf$/i.test(file.name)) {
			message.error('Select a PDF file.');
			return;
		}
		const key = 'summary-replace';
		message.open({ key, type: 'loading', content: 'Uploading replacement PDF...', duration: 0 });
		try {
			const body = new FormData();
			body.append('file', file);
			await api.post(`/api/summary-sheets/${replaceTarget.id}/replace-pdf`, body, {
				headers: { 'Content-Type': 'multipart/form-data' }
			});
			message.open({ key, type: 'success', content: 'Replacement uploaded. Indexing is running; the current PDF stays available.', duration: 5 });
			fetchSheets();
		} catch (err) {
			message.open({ key, type: 'error', content: err?.response?.data?.error || 'Could not replace PDF.', duration: 5 });
		} finally {
			setReplaceTarget(null);
		}
	};

	const openPreviewRecord = (record) => {
		if (record.sourceType === 'UPLOADED_PDF') {
			navigate(`/learning/summary-sheets/${record.id}`);
		} else {
			setPreviewSheet(record);
			setPreviewOpen(true);
		}
	};

	const hasIndexing = useMemo(
		() => sheets.some(sheet => sheet.sourceType === 'UPLOADED_PDF' && isResourceProcessing(sheet)),
		[sheets]
	);

	useEffect(() => {
		if (!hasIndexing) return undefined;
		let cancelled = false;
		let timer = null;
		let delay = 4000;
		const poll = async () => {
			if (cancelled) return;
			if (typeof document !== 'undefined' && document.hidden) {
				timer = setTimeout(poll, 10000);
				return;
			}
			const result = await fetchSheets({ silent: true });
			if (cancelled) return;
			if (result?.ok) delay = 4000;
			else if (result?.status === 429) delay = Math.min(60000, Math.max(15000, delay * 2, (result.retryAfter || 0) * 1000));
			else delay = Math.min(30000, delay + 4000);
			timer = setTimeout(poll, delay);
		};
		timer = setTimeout(poll, 4000);
		return () => { cancelled = true; clearTimeout(timer); };
	}, [hasIndexing, fetchSheets]);

	const columns = [
		{
			title: 'Title',
			dataIndex: 'title',
			key: 'title',
			width: 260,
			render: (text) => <span style={{ fontWeight: 600, color: '#102540' }}>{text}</span>,
		},
		{
			title: 'Level',
			dataIndex: 'level',
			key: 'level',
			width: 90,
			render: (l) => <Tag color={LEVEL_COLORS[l]}>{LEVEL_LABELS[l]}</Tag>,
		},
		{
			title: 'Volume',
			key: 'volume',
			width: 140,
			render: (_, r) => r.volume?.name || <Typography.Text type="secondary">—</Typography.Text>,
		},
		{
			title: 'Module',
			key: 'module',
			width: 160,
			render: (_, r) => r.module?.name || <Typography.Text type="secondary">—</Typography.Text>,
		},
		{
			title: 'Source',
			key: 'source',
			width: 120,
			render: (_, record) => record.sourceType === 'UPLOADED_PDF'
				? <Tag color="volcano" icon={<FilePdfOutlined />}>PDF</Tag>
				: <Tag color="purple">AI</Tag>,
		},
		{
			title: 'Pages',
			key: 'pages',
			width: 80,
			render: (_, record) => record.sourceType === 'UPLOADED_PDF' ? (record.pdfPageCount || 0) : '?',
		},
		{
			title: 'Status',
			dataIndex: 'status',
			key: 'status',
			width: 190,
			render: (s, record) => (
				<Space size={4} wrap>
					<Tag color={STATUS_COLORS[s]}>{s}</Tag>
					{record.sourceType === 'UPLOADED_PDF' && <ResourceProcessingBadge resource={record} compact />}
				</Space>
			),
		},
		{
			title: 'Actions',
			key: 'actions',
			width: 230,
			fixed: 'right',
			render: (_, record) => {
				const processing = record.sourceType === 'UPLOADED_PDF' && isResourceProcessing(record);
				const blockReason = record.sourceType === 'UPLOADED_PDF' && record.status !== 'PUBLISHED'
					? getPublicationBlockReason(record, { subject: 'Summary Sheet PDF' })
					: null;
				return (
				<Space size={4}>
					<Tooltip title="Preview">
						<Button size="small" type="text" icon={<EyeOutlined />} onClick={() => openPreviewRecord(record)} />
					</Tooltip>
					<Tooltip title="Edit">
						<Button size="small" type="text" icon={<EditOutlined />} onClick={() => record.sourceType === 'UPLOADED_PDF' ? openPdfEdit(record) : openEdit(record)} />
					</Tooltip>
					{record.sourceType === 'UPLOADED_PDF' && (
						<Tooltip title="Replace PDF">
							<Button size="small" type="text" icon={<UploadOutlined />} onClick={() => triggerReplacePdf(record)} />
						</Tooltip>
					)}
					{record.sourceType === 'UPLOADED_PDF' && (
						<Tooltip title={processing ? 'Processing is already running' : record.processingStatus === 'FAILED' ? 'Retry Processing' : 'Re-index PDF'}>
							<Button size="small" type="text" icon={<ReloadOutlined />} disabled={processing} onClick={() => reindexPdf(record)} />
						</Tooltip>
					)}
					<Tooltip title={blockReason || (record.status === 'PUBLISHED' ? 'Unpublish' : 'Publish')}>
						<span><Button size="small" type="text" disabled={Boolean(blockReason)} icon={record.status === 'PUBLISHED' ? <StarFilled style={{ color: '#22c55e' }} /> : <StarOutlined />} onClick={() => toggleStatus(record)} /></span>
					</Tooltip>
					<Tooltip title="Delete">
						<Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.id)} />
					</Tooltip>
				</Space>
				);
			},
		},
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
						<FileTextOutlined style={{ fontSize: 22, color: '#fff' }} />
					</div>
					<div>
						<Typography.Title level={3} style={{ margin: 0, color: '#102540' }}>
							CFA Summary Sheet Master
						</Typography.Title>
						<Typography.Text type="secondary">
							Simplified. Exam-focused. Built to help you pass.
						</Typography.Text>
					</div>
				</div>
			</div>

			{/* Filters */}
			<Card size="small" style={{ marginBottom: 16, borderRadius: 12, border: '1px solid #e2e8f0' }}>
				<Row gutter={[12, 12]} align="middle">
					<Col xs={24} sm={12} md={4}>
						<Input
							prefix={<SearchOutlined />}
							placeholder="Search sheets…"
							value={searchText}
							onChange={e => { setSearchText(e.target.value); setPage(1); }}
							allowClear
						/>
					</Col>
					<Col xs={12} sm={6} md={3}>
						<Select
							placeholder="Level"
							value={filterLevel}
							onChange={v => { setFilterLevel(v); setPage(1); }}
							options={[{ value: null, label: 'All Levels' }, ...LEVELS]}
							style={{ width: '100%' }}
							allowClear
						/>
					</Col>
					<Col xs={12} sm={6} md={4}>
						<Select
							placeholder="Course"
							value={filterCourseId}
							onChange={v => { setFilterCourseId(v); setFilterVolumeId(null); setFilterModuleId(null); setPage(1); }}
							options={[{ value: null, label: 'All Courses' }, ...courses.map(c => ({ value: c.id, label: c.name }))]}
							style={{ width: '100%' }}
							allowClear
							showSearch
							optionFilterProp="label"
						/>
					</Col>
					<Col xs={12} sm={6} md={3}>
						<Select
							placeholder="Volume"
							value={filterVolumeId}
							onChange={v => { setFilterVolumeId(v); setFilterModuleId(null); setPage(1); }}
							options={[{ value: null, label: 'All Volumes' }, ...filterVolumeOptions]}
							style={{ width: '100%' }}
							allowClear
							showSearch
							optionFilterProp="label"
						/>
					</Col>
					<Col xs={12} sm={6} md={3}>
						<Select
							placeholder="Learning Module"
							value={filterModuleId}
							onChange={v => { setFilterModuleId(v); setPage(1); }}
							options={[{ value: null, label: 'All Modules' }, ...filterModuleOptions]}
							style={{ width: '100%' }}
							allowClear
							showSearch
							optionFilterProp="label"
						/>
					</Col>
					<Col xs={12} sm={6} md={3}>
						<Select
							placeholder="Status"
							value={filterStatus}
							onChange={v => { setFilterStatus(v); setPage(1); }}
							options={[{ value: null, label: 'All Statuses' }, { value: 'DRAFT', label: 'Draft' }, { value: 'PUBLISHED', label: 'Published' }]}
							style={{ width: '100%' }}
							allowClear
						/>
					</Col>
					<Col xs={12} sm={6} md={3}>
						<Select
							placeholder="Source"
							value={filterSource}
							onChange={v => { setFilterSource(v); setPage(1); }}
							options={[{ value: null, label: 'All Sources' }, { value: 'AI_GENERATED', label: 'AI Generated' }, { value: 'UPLOADED_PDF', label: 'Uploaded PDF' }]}
							style={{ width: '100%' }}
							allowClear
						/>
					</Col>
					<Col xs={24} sm={12} md={6} style={{ textAlign: 'right' }}>
						<Space wrap>
							<Button icon={<FilePdfOutlined />} onClick={openPdfUpload}>Upload PDF</Button>
							<Button icon={<RobotOutlined />} onClick={openAiModal}
								style={{ background: 'linear-gradient(135deg, #8b5cf6, #6366f1)', borderColor: '#8b5cf6', color: '#fff' }}>
								AI Generate
							</Button>
							<Button type="primary" icon={<PlusOutlined />} onClick={openCreate}
								style={{ background: '#102540', borderColor: '#102540' }}>
								Add Sheet
							</Button>
						</Space>
					</Col>
				</Row>
			</Card>

			{/* Table */}
			<Card bodyStyle={{ padding: 0 }} style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}>
				<Table
					dataSource={sheets}
					columns={columns}
					rowKey="id"
					loading={loading}
					scroll={{ x: 1000 }}
					pagination={{
						current: page,
						pageSize,
						total,
						showSizeChanger: true,
						pageSizeOptions: ['10', '25', '50'],
						onChange: (p, ps) => { setPage(p); setPageSize(ps); },
						showTotal: (t) => <span style={{ color: '#64748b' }}>{t} sheet{t !== 1 ? 's' : ''}</span>,
					}}
				/>
			</Card>

			{/* Create/Edit Drawer */}
			<Drawer
				title={editingId ? 'Edit Summary Sheet' : 'Create Summary Sheet'}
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
					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Sheet Identity</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Form.Item name="title" label="Sheet Title" rules={[{ required: true }]}>
						<Input placeholder="e.g. Rates and Returns" />
					</Form.Item>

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
									allowClear showSearch optionFilterProp="label"
									onChange={v => {
										setFormCourseId(v);
										form.setFieldsValue({ volumeId: null, moduleId: null });
										setFormVolumeId(null); setFormModuleId(null);
									}}
								/>
							</Form.Item>
						</Col>
						<Col span={12}>
							<Form.Item name="volumeId" label="Volume">
								<Select
									placeholder="Select volume"
									options={formVolumes.map(v => ({ value: v.id, label: v.name }))}
									allowClear showSearch optionFilterProp="label"
									onChange={v => {
										setFormVolumeId(v);
										form.setFieldsValue({ moduleId: null });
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
									allowClear showSearch optionFilterProp="label"
									onChange={v => {
										setFormModuleId(v);
									}}
								/>
							</Form.Item>
						</Col>
					</Row>

					<Typography.Text strong style={{ color: '#102540', fontSize: 14 }}>Content</Typography.Text>
					<Divider style={{ margin: '8px 0 16px' }} />
					<Form.Item name="snapshot" label="Module Snapshot (what this sheet covers)">
						<Input.TextArea rows={3} placeholder="e.g. return measures, rate interpretation, cross-rates, forward relationships" />
					</Form.Item>
					<Form.Item name="useCase" label="Use Case">
						<Input placeholder="e.g. final review, tutor recap, formula refresh" />
					</Form.Item>
					<Form.Item name="status" label="Status">
						<Select options={[{ value: 'DRAFT', label: 'Draft' }, { value: 'PUBLISHED', label: 'Published' }]} />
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
							<div style={{ fontWeight: 700, color: '#102540', fontSize: 16 }}>AI Summary Sheet Generator</div>
							<div style={{ fontSize: 12, color: '#64748b', fontWeight: 400 }}>Generate exam-focused revision sheets with AI</div>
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
							AI is generating {aiCount ? `${aiCount} summary sheet${aiCount !== 1 ? 's' : ''}` : 'summary sheets'}…
						</div>
						<div style={{ marginTop: 8, color: '#94a3b8', fontSize: 12 }}>
							This may take 20–40 seconds. Please do not close this window.
						</div>
					</div>
				) : (
					<div>
						<div style={{ marginBottom: 20, padding: '12px 16px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
							<Typography.Text style={{ fontSize: 13, color: '#475569' }}>
								AI will generate a Milven Summary Dashboard at Learning Module level with concept maps, formula strips, decision rules, exam traps, and revision checklists.
							</Typography.Text>
						</div>
						<Row gutter={[12, 16]}>
							<Col span={24}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Course *</Typography.Text>
								<Select
									placeholder="Select course" value={aiCourseId}
									onChange={v => { setAiCourseId(v); setAiVolumeId(null); setAiModuleId(null); }}
									options={courses.map(c => ({ value: c.id, label: `${c.name} (${LEVEL_LABELS[c.level] || c.level})` }))}
									style={{ width: '100%', marginTop: 4 }} allowClear showSearch optionFilterProp="label"
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Volume</Typography.Text>
								<Select
									placeholder="All volumes" value={aiVolumeId}
									onChange={v => { setAiVolumeId(v); setAiModuleId(null); }}
									options={aiVolumes.map(v => ({ value: v.id, label: v.name }))}
									style={{ width: '100%', marginTop: 4 }} allowClear showSearch optionFilterProp="label"
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Learning Module</Typography.Text>
								<Select
									placeholder="All modules" value={aiModuleId}
									onChange={v => { setAiModuleId(v); }}
									options={aiModules.map(m => ({ value: m.id, label: m.name }))}
									style={{ width: '100%', marginTop: 4 }} allowClear showSearch optionFilterProp="label"
								/>
							</Col>
							<Col span={6}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Count</Typography.Text>
								<InputNumber min={1} max={20} value={aiCount} onChange={setAiCount} placeholder="All" style={{ width: '100%', marginTop: 4 }} />
							</Col>
							<Col span={6}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>Year</Typography.Text>
								<InputNumber min={2020} max={2040} value={aiYear} onChange={setAiYear} style={{ width: '100%', marginTop: 4 }} />
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>AI Provider</Typography.Text>
								<Select
									placeholder="Select provider" value={aiProvider}
									onChange={v => { setAiProvider(v); setAiActiveProvider(v); setAiModel(undefined); fetchAiModels(v); }}
									options={aiProviders.length > 0
										? aiProviders.map(p => ({ value: p.id, label: `${p.label}${p.hasKey ? '' : ' (no key)'}` }))
										: [{ value: 'openai', label: 'OpenAI' }, { value: 'anthropic', label: 'Anthropic (Claude)' }]
									}
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
							<Col span={12}>
								<Typography.Text strong style={{ fontSize: 12, color: '#102540' }}>AI Model</Typography.Text>
								<Select
									showSearch optionFilterProp="label"
									loading={aiModelsLoading}
									placeholder={aiModelsLoading ? 'Loading models…' : 'Select model'}
									value={aiModel}
									onChange={setAiModel}
									options={aiModels.map(m => ({ value: m.id, label: m.display_name ? `${m.display_name} (${m.id})` : m.id }))}
									notFoundContent={aiModelsLoading ? 'Loading…' : 'No models found — check API key in Settings'}
									style={{ width: '100%', marginTop: 4 }}
								/>
							</Col>
							<Col span={24}>
								<Space align="center" style={{ marginTop: 4 }}>
									<Switch size="small" checked={aiDeepValidation} onChange={setAiDeepValidation} />
									<Tooltip title="When off, the AI quality-control pass runs automatically only for small batches (≤5 modules). When on, it runs for every generated sheet. Programmatic validation always runs regardless.">
										<Typography.Text style={{ fontSize: 12, color: '#475569' }}>Always run AI validation pass (slower)</Typography.Text>
									</Tooltip>
								</Space>
							</Col>
						</Row>
					</div>
				)}
			</Modal>

			{/* AI Preview Modal */}
			<Modal
				title={<span><RobotOutlined style={{ marginRight: 8 }} />AI Generated Summary Sheets Preview</span>}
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
							<Typography.Text type="secondary" style={{ fontSize: 12 }}>Summary Sheets</Typography.Text>
						</div>
					) : null;
				})()}
				<div style={{ maxHeight: '65vh', overflow: 'auto' }}>
					<Space direction="vertical" style={{ width: '100%' }} size={16}>
						{(aiPreview?.items || []).map((s, idx) => {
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
											<SummarySheetPreviewContent sheet={s} compact />
										</div>
										<Button size="small" type="link" disabled={aiAcceptLoading || !!s._error} onClick={() => acceptAiPreview([idx])}>Add</Button>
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
							type="primary" onClick={() => acceptAiPreview()} loading={aiAcceptLoading}
							disabled={aiSelectedIndices.length === 0} icon={<CheckCircleOutlined />}
							style={{ background: '#102540', borderColor: '#102540' }}
						>
							Add selected ({aiSelectedIndices.length})
						</Button>
						<Button onClick={() => { if (!aiAcceptLoading) { setAiPreviewOpen(false); setAiSelectedIndices([]); } }} disabled={aiAcceptLoading}>
							Back
						</Button>
					</Space>
					<Typography.Text type="secondary" style={{ fontSize: 12 }}>Review sheets before adding to the system</Typography.Text>
				</div>
			</Modal>

			<AdminSummaryPdfDrawer
				open={pdfDrawerOpen}
				mode={pdfEditing ? 'edit' : 'upload'}
				sheet={pdfEditing}
				preselect={pdfPreselect}
				courses={courses}
				volumes={volumes}
				onClose={() => { setPdfDrawerOpen(false); setPdfEditing(null); }}
				onSaved={fetchSheets}
			/>
			<input ref={replaceInputRef} type="file" accept=".pdf" style={{ display: 'none' }} onChange={handleReplaceFile} />

			{/* Preview Modal */}
			<Modal
				open={previewOpen}
				onCancel={() => { setPreviewOpen(false); setPreviewSheet(null); }}
				footer={null}
				width={1000}
				centered
				title={null}
				styles={{ body: { padding: 0 } }}
			>
				{previewSheet && <SummarySheetPreviewCard sheet={previewSheet} />}
			</Modal>
		</div>
	);
}

// ─── Dashboard Section Header ──────────────────────────────────
function DashboardSectionHeader({ number, title, color = '#102540' }) {
	return (
		<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
			<div style={{ width: 28, height: 28, borderRadius: 8, background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
				{number}
			</div>
			<Typography.Text strong style={{ fontSize: 14, color, textTransform: 'uppercase', letterSpacing: 0.8 }}>{title}</Typography.Text>
		</div>
	);
}

// ─── Summary Sheet Preview Content (AI preview — full diagrammatic dashboard) ──────
function SummarySheetPreviewContent({ sheet }) {
	const v = sheet?.validation;
	const status = v?.status;
	const statusColor = status === 'PASS' ? '#166534' : status === 'REVISE' ? '#92400e' : '#991b1b';
	const statusBg = status === 'PASS' ? '#f0fdf4' : status === 'REVISE' ? '#fffbeb' : '#fef2f2';
	const statusBorder = status === 'PASS' ? '#22c55e' : status === 'REVISE' ? '#f59e0b' : '#ef4444';

	if (sheet?._error) {
		return (
			<div style={{ padding: '12px 16px', borderRadius: 10, background: '#fef2f2', border: '1px solid #ef4444' }}>
				<Typography.Text strong style={{ color: '#991b1b' }}>Generation failed for this Learning Module</Typography.Text>
				<div style={{ fontSize: 12, marginTop: 4, color: '#991b1b' }}>{sheet._error}</div>
			</div>
		);
	}

	return (
		<div>
			{status && (
				<div style={{ marginBottom: 10, padding: '10px 14px', borderRadius: 8, background: statusBg, border: `1px solid ${statusBorder}`, color: statusColor }}>
					<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
						<Typography.Text strong style={{ color: statusColor, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>
							Quality Validation: {status}
						</Typography.Text>
						{sheet._invalidFormulas > 0 && (
							<Typography.Text style={{ color: statusColor, fontSize: 11 }}>{sheet._invalidFormulas} formula(s) auto-repaired</Typography.Text>
						)}
					</div>
					{Array.isArray(v?.findings) && v.findings.length > 0 && (
						<ul style={{ margin: '6px 0 0 18px', padding: 0, color: statusColor, fontSize: 12 }}>
							{v.findings.slice(0, 6).map((f, i) => <li key={i}>{f}</li>)}
						</ul>
					)}
				</div>
			)}
			<SummarySheetPreviewCard sheet={sheet} />
		</div>
	);
}

// ─── Summary Sheet Full Preview Card (Milven Diagrammatic Dashboard) ─────────
function SummarySheetPreviewCard({ sheet }) {
	const s = sheet;
	const losItems = Array.isArray(s.coreDefinitions) ? s.coreDefinitions : [];
	const conceptMap = Array.isArray(s.diagrams) ? s.diagrams : [];
	const topicMap = Array.isArray(s.memoryHooks) ? s.memoryHooks : [];
	const formulas = Array.isArray(s.formulas) ? s.formulas : [];
	const rules = Array.isArray(s.distinctions) ? s.distinctions : [];
	const traps = Array.isArray(s.examTraps) ? s.examTraps : [];
	const checks = Array.isArray(s.revisionCheck) ? s.revisionCheck : [];
	const instructorReview = Array.isArray(s.quickDrills) ? s.quickDrills : [];
	// useCase holds the Coverage Quality Check status for generated sheets; older records may hold a free-text use case.
	const coverageStatus = ['PASS', 'REVISE', 'INSTRUCTOR REVIEW REQUIRED'].includes(s.useCase) ? s.useCase : '';
	const moduleTitle = s.module?.name || s.moduleName || s.title;
	const courseLabel = s.course?.name || s.courseName || s.volume?.name || s.volumeName || '';

	return (
		<div style={{ background: '#f8f9fa', borderRadius: 16, overflow: 'hidden' }}>
			{/* ═══════════ PAGE 1: Concept Overview ═══════════ */}
			<div style={{ background: '#fff', marginBottom: 4 }}>
				{/* Header Bar — with LM name inside navy band */}
				<div style={{ background: '#102540', padding: '14px 28px 12px' }}>
					<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
						<div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
							<Typography.Text style={{ color: '#fff', fontSize: 18, fontWeight: 800, letterSpacing: 1 }}>MILVEN</Typography.Text>
							<Typography.Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>FINANCE SCHOOL</Typography.Text>
						</div>
						<Typography.Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>
							{LEVEL_LABELS[s.level]} | {courseLabel}
						</Typography.Text>
					</div>
					<Typography.Text style={{ color: '#fff', fontSize: 15, fontWeight: 700 }}>
						Learning Module: {moduleTitle}
					</Typography.Text>
				</div>

				{/* Module Objective - gold bordered box */}
				{s.snapshot && (
					<div style={{ margin: '8px 28px 16px', padding: '14px 18px', border: '2px solid #c9a227', borderRadius: 8, background: '#fffef5' }}>
						<Typography.Text style={{ fontSize: 13, color: '#102540', lineHeight: 1.7 }}>
							<strong>Learning Module Objective:</strong> {s.snapshot}
						</Typography.Text>
					</div>
				)}

				{/* LOS SNAPSHOT - horizontal pills */}
				{losItems.length > 0 && (
					<div style={{ padding: '0 28px 20px' }}>
						<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>LOS SNAPSHOT</Typography.Text>
						<div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
							{losItems.map((d, i) => (
								<div key={i} style={{ flex: '1 1 160px', maxWidth: 220, padding: '10px 14px', background: '#f8f9fa', border: '1px solid #e2e8f0', borderRadius: 8, textAlign: 'center' }}>
									<div style={{ fontSize: 12, color: '#374151', lineHeight: 1.4 }}>{d.statement || d.definition}</div>
								</div>
							))}
						</div>
					</div>
				)}

				{/* TOPIC-TO-OBJECTIVE CONCEPT MAP - visual diagram */}
				{conceptMap.length > 0 && (
					<div style={{ padding: '0 28px 24px' }}>
						<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>TOPIC-TO-OBJECTIVE CONCEPT MAP</Typography.Text>
						<div style={{ marginTop: 14, position: 'relative', padding: '20px 0' }}>
							{/* Central module node */}
							<div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
								<div style={{ background: '#102540', color: '#fff', padding: '16px 24px', borderRadius: 10, textAlign: 'center', maxWidth: 380 }}>
									<div style={{ fontSize: 14, fontWeight: 700, textTransform: 'uppercase' }}>{moduleTitle}</div>
									{s.snapshot && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>{s.snapshot.length > 80 ? s.snapshot.substring(0, 80) + '...' : s.snapshot}</div>}
								</div>
							</div>
							{/* Arrow connectors down */}
							<div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
								<div style={{ width: 2, height: 24, background: '#102540' }} />
							</div>
							{/* Topic boxes grid */}
							<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
								{conceptMap.map((node, i) => (
									<div key={i} style={{ border: '2px solid #102540', borderRadius: 10, padding: '14px 16px', background: '#fff', position: 'relative' }}>
										<div style={{ fontSize: 12, fontWeight: 800, color: '#102540', textTransform: 'uppercase', marginBottom: 4 }}>
											{i + 1}. {node.topic}
										</div>
										{Array.isArray(node.subtopics) && (
											<div style={{ fontSize: 12, color: '#102540', fontWeight: 600 }}>
												{node.subtopics.join(' | ')}
											</div>
										)}
										{node.connectionTo && (
											<div style={{ fontSize: 11, color: '#64748b', marginTop: 6, fontStyle: 'italic' }}>
												{node.connectionTo}
											</div>
										)}
									</div>
								))}
							</div>
						</div>
					</div>
				)}
			</div>

			{/* ═══════════ PAGE 2: Exam Decision Map + Formula Strip ═══════════ */}
			<div style={{ background: '#fff' }}>
				{/* Page 2 Header — LM title inside navy band */}
				<div style={{ background: '#102540', padding: '14px 28px 12px' }}>
					<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
						<div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
							<Typography.Text style={{ color: '#fff', fontSize: 16, fontWeight: 800, letterSpacing: 1 }}>MILVEN</Typography.Text>
							<Typography.Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>FINANCE SCHOOL</Typography.Text>
						</div>
						<Typography.Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>Diagrammatic Revision Page</Typography.Text>
					</div>
					<Typography.Text style={{ color: '#fff', fontSize: 14, fontWeight: 700 }}>
						{moduleTitle} | Exam Decision Map + Formula Strip
					</Typography.Text>
				</div>

				<div style={{ padding: '16px 28px 24px', display: 'grid', gridTemplateColumns: topicMap.length > 0 ? '1fr 1fr' : '1fr', gap: 24 }}>
					{/* Left: EXAM LOGIC DECISION MAP (vertical flowchart) */}
					{topicMap.length > 0 && (
						<div>
							<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>EXAM LOGIC DECISION MAP</Typography.Text>
							<div style={{ marginTop: 12 }}>
								{topicMap.map((t, i) => (
									<div key={i}>
										{/* Question box with arrow to answer */}
										<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
											{/* Question node (navy rounded) */}
											<div style={{ flex: '0 0 180px', padding: '10px 14px', border: '2px solid #102540', borderRadius: 20, background: '#fff', fontSize: 12, fontWeight: 600, color: '#102540', textAlign: 'center' }}>
												{t.topic || t.hook}
											</div>
											{/* Arrow */}
											<div style={{ flex: '0 0 30px', textAlign: 'center', color: '#c9a227', fontSize: 16, fontWeight: 700 }}>→</div>
											{/* Answer node (gold rounded) */}
											<div style={{ flex: 1, padding: '10px 14px', border: '2px solid #c9a227', borderRadius: 20, background: '#fffef5', fontSize: 12, color: '#374151' }}>
												{Array.isArray(t.concepts) ? t.concepts.join(' | ') : (t.concepts || '')}
											</div>
										</div>
										{/* Vertical connector */}
										{i < topicMap.length - 1 && (
											<div style={{ marginLeft: 90, width: 2, height: 16, background: '#102540', marginBottom: 4 }} />
										)}
									</div>
								))}
							</div>
						</div>
					)}

					{/* Right column: Formula Strip + Decision Rules + Exam Traps */}
					<div>
						{/* FORMULA STRIP */}
						{formulas.length > 0 && (
							<div style={{ marginBottom: 20 }}>
								<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>FORMULA STRIP</Typography.Text>
								<div style={{ marginTop: 10, border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
									{formulas.map((f, i) => (
										<div key={i} style={{ display: 'flex', padding: '8px 14px', borderBottom: i < formulas.length - 1 ? '1px solid #e2e8f0' : 'none', background: i % 2 === 0 ? '#fff' : '#f8f9fa' }}>
											<div style={{ flex: '0 0 45%', fontSize: 13, fontWeight: 600, color: '#102540' }}>{f.useCase || f.whenToUse || ''}</div>
											<div style={{ flex: 1, fontFamily: "'Cambria Math', Georgia, serif", fontSize: 14, color: '#102540' }}><MathText text={f.formula} /></div>
										</div>
									))}
								</div>
							</div>
						)}

						{/* DECISION RULES */}
						{rules.length > 0 && (
							<div style={{ marginBottom: 20 }}>
								<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>DECISION RULES</Typography.Text>
								<div style={{ marginTop: 8, padding: '12px 16px', background: '#f8f9fa', borderRadius: 8, border: '1px solid #e2e8f0' }}>
									{rules.map((d, i) => (
										<div key={i} style={{ fontSize: 12, color: '#374151', marginTop: i > 0 ? 6 : 0, lineHeight: 1.5 }}>
											• <strong>{d.scenario || d.left}:</strong> {d.rule || d.right}
										</div>
									))}
								</div>
							</div>
						)}

						{/* EXAM TRAPS */}
						{traps.length > 0 && (
							<div style={{ marginBottom: 20 }}>
								<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>EXAM TRAPS</Typography.Text>
								<div style={{ marginTop: 8, padding: '12px 16px', background: '#fef3c7', borderRadius: 8, border: '1px solid #f59e0b' }}>
									{traps.map((t, i) => (
										<div key={i} style={{ fontSize: 12, color: '#92400e', marginTop: i > 0 ? 6 : 0, lineHeight: 1.5 }}>
											• {t.trap}
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				</div>

				{/* FINAL CHECKLIST BEFORE QUESTIONS */}
				{checks.length > 0 && (
					<div style={{ margin: '0 28px 24px', padding: '16px 20px', background: '#f0f4f8', borderRadius: 10, border: '2px solid #102540' }}>
						<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#102540', letterSpacing: 1 }}>FINAL CHECKLIST BEFORE QUESTIONS</Typography.Text>
						<div style={{ marginTop: 10, fontSize: 13, color: '#374151', lineHeight: 1.7 }}>
							Can you: {checks.map(c => c.item).join('; ')}?
						</div>
					</div>
				)}

				{/* INSTRUCTOR REVIEW REQUIRED */}
				{instructorReview.length > 0 && (
					<div style={{ margin: '0 28px 24px' }}>
						{instructorReview[0]?.issue === 'None identified' ? (
							<div style={{ padding: '12px 18px', background: '#f0fdf4', borderRadius: 10, borderLeft: '4px solid #22c55e', fontSize: 13, color: '#166534' }}>
								<strong style={{ textTransform: 'uppercase', letterSpacing: 1 }}>Instructor Review:</strong> All content verified — ready for publication.
							</div>
						) : (
							<div style={{ padding: '14px 18px', background: '#fef2f2', borderRadius: 10, borderLeft: '4px solid #ef4444' }}>
								<Typography.Text strong style={{ fontSize: 13, textTransform: 'uppercase', color: '#991b1b', letterSpacing: 1 }}>INSTRUCTOR REVIEW REQUIRED</Typography.Text>
								{instructorReview.map((d, i) => (
									<div key={i} style={{ marginTop: 6 }}>
										<div style={{ fontSize: 12, fontWeight: 600, color: '#991b1b' }}>{d.issue || d.question}</div>
										{d.recommendation && <div style={{ fontSize: 12, color: '#7f1d1d', marginTop: 2 }}>→ {d.recommendation}</div>}
									</div>
								))}
							</div>
						)}
					</div>
				)}

				{/* COVERAGE QUALITY CHECK */}
				{coverageStatus && (
					<div style={{ margin: '0 28px 20px' }}>
						<div style={{
							padding: '14px 20px', borderRadius: 10, fontSize: 14, fontWeight: 700, textAlign: 'center',
							background: coverageStatus === 'PASS' ? '#f0fdf4' : coverageStatus === 'REVISE' ? '#fffbeb' : '#fef2f2',
							color: coverageStatus === 'PASS' ? '#166534' : coverageStatus === 'REVISE' ? '#92400e' : '#991b1b',
							border: `2px solid ${coverageStatus === 'PASS' ? '#22c55e' : coverageStatus === 'REVISE' ? '#f59e0b' : '#ef4444'}`,
						}}>
							{coverageStatus === 'PASS' ? '✓ PASS — ALL TOPICS, LOS, FORMULAS, DECISION RULES & TRAPS COVERED' :
							 coverageStatus === 'REVISE' ? '⚠ REVISE — SOME AREAS INCOMPLETE' :
							 '✗ INSTRUCTOR REVIEW REQUIRED'}
						</div>
					</div>
				)}

				{/* Footer */}
				<div style={{ padding: '12px 28px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
					<Typography.Text style={{ fontSize: 11, color: '#94a3b8' }}>Milven Finance School | Diagrammatic Revision Dashboard {s.year}</Typography.Text>
					<Typography.Text style={{ fontSize: 11, color: '#94a3b8' }}>Simplified. Exam-focused. Built to help you pass.</Typography.Text>
				</div>
			</div>
		</div>
	);
}

export default AdminSummarySheets;
