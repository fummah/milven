import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Button, Card, Dropdown, Empty, Grid, Input, Modal, Pagination, Select, Skeleton, Space,
  Table, Tooltip, message
} from 'antd';
import {
  AlertCircle, AlertTriangle, CheckCircle2, Download, Eye, EyeOff, FileArchive, FileEdit, Layers3,
  LayoutGrid, Link2, LoaderCircle, MoreHorizontal, Network, Pencil, Presentation, RefreshCw, RotateCcw,
  Search, Table2, Trash2, Upload, UploadCloud, X
} from 'lucide-react';
import { api } from '../../lib/api';
import { levelLabel, presentationViewerPath } from '../../lib/slideUrls';
import { getPresentationPublicationBlockReason } from '../../lib/resourceProcessing.js';
import { ProtectedImage } from '../../components/viewers/ProtectedImage.jsx';
import AdminSlidesUploadDrawer from '../../components/slides/AdminSlidesUploadDrawer';
import AdminSlidesZipWizard from '../../components/slides/AdminSlidesZipWizard';
import { Card as UiCard } from '../../components/ui/card.jsx';
import { MilvenIconButton, MilvenPageHeader, MilvenStatusBadge } from '../../components/ui/MilvenUI.jsx';
import './admin-slides.css';

const { useBreakpoint } = Grid;

const PROCESSING_STATES = ['PENDING', 'QUEUED', 'PROCESSING', 'RETRYING'];
const formatStatValue = value => Number(value || 0).toLocaleString('en-US');

const PROCESSING_META = {
  PENDING: { tone: 'warning', label: 'Queued' },
  QUEUED: { tone: 'warning', label: 'Queued' },
  PROCESSING: { tone: 'info', label: 'Processing' },
  RETRYING: { tone: 'warning', label: 'Retrying' },
  READY: { tone: 'success', label: 'Ready' },
  FAILED: { tone: 'danger', label: 'Failed' }
};

function fileSizeLabel(bytes) {
  if (!bytes) return '\u2014';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AdminSlides() {
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const [searchParams] = useSearchParams();

  const [courses, setCourses] = useState([]);
  const [allVolumes, setAllVolumes] = useState([]);
  const [filterModules, setFilterModules] = useState([]);
  const [filterTopics, setFilterTopics] = useState([]);
  const [filterConcepts, setFilterConcepts] = useState([]);

  const [filters, setFilters] = useState({
    q: '', courseId: undefined, volumeId: undefined, moduleId: undefined,
    topicId: undefined, conceptId: undefined, year: undefined, status: undefined, scope: undefined
  });
  const [searchInput, setSearchInput] = useState('');
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('milven.slides.view') || 'table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState('upload');
  const [editingPresentation, setEditingPresentation] = useState(null);
  const [uploadPreselect, setUploadPreselect] = useState(null);
  const [zipOpen, setZipOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [replacing, setReplacing] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [bulkReindexMode, setBulkReindexMode] = useState('');
  const replaceInputRef = useRef(null);
  const lastQueryRef = useRef('');

  const loadBase = useCallback(async () => {
    try {
      const [coursesRes, volumesRes, statsRes] = await Promise.all([
        api.get('/api/cms/courses'),
        api.get('/api/cms/volumes'),
        api.get('/api/slides/admin/stats')
      ]);
      setCourses(coursesRes.data?.courses || []);
      setAllVolumes(volumesRes.data?.volumes || []);
      setStats(statsRes.data || null);
    } catch {
      setError('Could not load courses, volumes or slide statistics.');
    }
  }, []);

  const listParams = useMemo(() => {
    const params = { page, limit: pageSize };
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') params[key] = value;
    });
    return params;
  }, [filters, page, pageSize]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await api.get('/api/slides/admin/presentations', { params: listParams });
      setData(res.presentations || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load the presentations library.');
      setData([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [listParams]);

  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => { loadList(); }, [loadList]);

  const hasProcessing = useMemo(
    () => data.some(item => PROCESSING_STATES.includes(item.processingStatus)) || Number(stats?.processing || 0) > 0,
    [data, stats]
  );

  useEffect(() => {
    if (!hasProcessing) return undefined;
    let cancelled = false;
    let timer = null;
    let delay = 5000;

    const poll = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(poll, 5000);
        return;
      }
      try {
        const [listResponse, statsResponse] = await Promise.all([
          api.get('/api/slides/admin/presentations', { params: listParams }),
          api.get('/api/slides/admin/stats').catch(() => null)
        ]);
        if (cancelled) return;
        const rows = listResponse.data?.presentations || [];
        setData(rows);
        setTotal(listResponse.data?.total || 0);
        if (statsResponse?.data) setStats(statsResponse.data);
        const rowProcessing = rows.some(item => PROCESSING_STATES.includes(item.processingStatus));
        const statsProcessing = Number(statsResponse?.data?.processing || 0) > 0;
        if (!rowProcessing && !statsProcessing) return;
        delay = 5000;
      } catch (err) {
        if (cancelled) return;
        const retryAfter = Number(err?.response?.headers?.['retry-after']) || 0;
        delay = Math.min(60000, Math.max(15000, delay * 2, retryAfter * 1000));
      }
      timer = setTimeout(poll, delay);
    };

    timer = setTimeout(poll, 5000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hasProcessing, listParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(prev => (prev.q === searchInput.trim() ? prev : { ...prev, q: searchInput.trim() }));
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!filters.courseId) {
      setFilterModules([]);
      setFilterTopics([]);
      setFilterConcepts([]);
      return;
    }
    const params = { courseId: filters.courseId };
    if (filters.volumeId) params.volumeId = filters.volumeId;
    api.get('/api/cms/modules', { params })
      .then(res => setFilterModules(res.data?.modules || []))
      .catch(() => setFilterModules([]));
  }, [filters.courseId, filters.volumeId]);

  useEffect(() => {
    if (!filters.moduleId) {
      setFilterTopics([]);
      setFilterConcepts([]);
      return;
    }
    Promise.all([
      api.get('/api/cms/topics', { params: { moduleId: filters.moduleId } }),
      api.get('/api/cms/concepts', { params: { moduleId: filters.moduleId } })
    ]).then(([topicsRes, conceptsRes]) => {
      setFilterTopics(topicsRes.data?.topics || []);
      setFilterConcepts(conceptsRes.data?.concepts || []);
    }).catch(() => {
      setFilterTopics([]);
      setFilterConcepts([]);
    });
  }, [filters.moduleId]);

  useEffect(() => {
    const queryCourse = searchParams.get('courseId') || undefined;
    const queryVolume = searchParams.get('volumeId') || undefined;
    const queryModule = searchParams.get('moduleId') || undefined;
    if (!queryCourse && !queryVolume && !queryModule) return;
    setFilters(prev => ({
      ...prev,
      courseId: prev.courseId || queryCourse,
      volumeId: prev.volumeId || queryVolume,
      moduleId: prev.moduleId || queryModule
    }));
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    const query = searchParams.toString();
    if (query === lastQueryRef.current) return;
    lastQueryRef.current = query;
    if (searchParams.get('upload') !== '1') return;
    setUploadPreselect({
      courseId: searchParams.get('courseId') || undefined,
      volumeId: searchParams.get('volumeId') || undefined,
      moduleId: searchParams.get('moduleId') || undefined,
      year: searchParams.get('year') ? Number(searchParams.get('year')) : 2027,
      scope: searchParams.get('scope') === 'WHOLE_VOLUME' ? 'WHOLE_VOLUME' : 'LEARNING_MODULE'
    });
    setDrawerMode('upload');
    setEditingPresentation(null);
    setDrawerOpen(true);
  }, [searchParams]);

  const volumeOptions = useMemo(() => {
    const list = filters.courseId
      ? allVolumes.filter(v => (v.courseLinks || []).some(l => l.courseId === filters.courseId))
      : allVolumes;
    return list.map(v => ({ value: v.id, label: v.name }));
  }, [allVolumes, filters.courseId]);

  const conceptOptions = useMemo(() => {
    const list = filters.topicId
      ? filterConcepts.filter(c => c.topicId === filters.topicId)
      : filterConcepts;
    return list.map(c => ({ value: c.id, label: c.name }));
  }, [filterConcepts, filters.topicId]);

  const setFilter = (key, value) => {
    setFilters(prev => {
      const next = { ...prev, [key]: value };
      if (key === 'courseId') {
        next.volumeId = undefined; next.moduleId = undefined; next.topicId = undefined; next.conceptId = undefined;
      }
      if (key === 'volumeId') {
        next.moduleId = undefined; next.topicId = undefined; next.conceptId = undefined;
      }
      if (key === 'moduleId') {
        next.topicId = undefined; next.conceptId = undefined;
      }
      if (key === 'topicId') {
        next.conceptId = undefined;
      }
      return next;
    });
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput('');
    setFilters({
      q: '', courseId: undefined, volumeId: undefined, moduleId: undefined,
      topicId: undefined, conceptId: undefined, year: undefined, status: undefined, scope: undefined
    });
    setPage(1);
  };

  const refreshAll = useCallback(() => {
    loadList();
    api.get('/api/slides/admin/stats').then(res => setStats(res.data)).catch(() => {});
  }, [loadList]);

  const changeView = (mode) => {
    setViewMode(mode);
    try { localStorage.setItem('milven.slides.view', mode); } catch {}
  };

  const openUpload = () => {
    setDrawerMode('upload');
    setEditingPresentation(null);
    setUploadPreselect(null);
    setDrawerOpen(true);
  };

  const openEdit = (presentation) => {
    setDrawerMode('edit');
    setEditingPresentation(presentation);
    setUploadPreselect(null);
    setDrawerOpen(true);
  };

  const openPreview = (presentation) => {
    navigate(presentationViewerPath(presentation.id, 1));
  };

  const togglePublish = async (presentation) => {
    if (presentation.status !== 'PUBLISHED') {
      const blockReason = getPresentationPublicationBlockReason(presentation);
      if (blockReason) { message.error(blockReason); return; }
    }
    try {
      await api.patch(`/api/slides/admin/presentations/${presentation.id}/publish`, {
        published: presentation.status !== 'PUBLISHED'
      });
      message.success(presentation.status === 'PUBLISHED' ? 'Presentation unpublished.' : 'Presentation published.');
      refreshAll();
    } catch (err) {
      message.error(err?.response?.data?.error || 'Could not change publication status.');
    }
  };

  const deletePresentation = (presentation) => {
    Modal.confirm({
      title: 'Delete this presentation?',
      content: `"${presentation.title}" will be removed from student views and its rendered assets will be deleted. The original file will no longer be available.`,
      okText: 'Delete',
      okType: 'danger',
      async onOk() {
        try {
          await api.delete(`/api/slides/admin/presentations/${presentation.id}`);
          message.success('Presentation deleted.');
          refreshAll();
        } catch (err) {
          message.error(err?.response?.data?.error || 'Could not delete presentation.');
        }
      }
    });
  };

  const retryPresentation = async (presentation) => {
    try {
      await api.post(`/api/slides/admin/presentations/${presentation.id}/retry`);
      message.success('Processing queued again.');
      refreshAll();
    } catch (err) {
      message.error(err?.response?.data?.error || 'Could not retry processing.');
    }
  };

  const regeneratePresentation = async (presentation) => {
    try {
      await api.post(`/api/slides/admin/presentations/${presentation.id}/regenerate`);
      message.success('Preview regeneration queued. The previous preview stays visible until it succeeds.');
      refreshAll();
    } catch (err) {
      message.error(err?.response?.data?.error || 'Could not queue preview regeneration.');
    }
  };

  const runNavigationAction = async (presentation, endpoint, fallback) => {
    try {
      const { data } = await api.post(`/api/slides/admin/presentations/${presentation.id}/${endpoint}`);
      message.success(data?.message || fallback);
      refreshAll();
    } catch (err) {
      message.error(err?.response?.data?.error || fallback);
    }
  };

  const reindexPresentation = (presentation) => runNavigationAction(presentation, 'reindex', 'Presentation re-indexed from the original PowerPoint.');
  const rebuildSlideNavigation = (presentation) => runNavigationAction(presentation, 'rebuild-navigation', 'Slide navigation rebuilt.');
  const extractSlideHyperlinks = (presentation) => runNavigationAction(presentation, 'extract-hyperlinks', 'Hyperlinks extracted.');
  const autoMapSlideContent = (presentation) => runNavigationAction(presentation, 'auto-map', 'Learning content auto-mapped.');

  const bulkReindex = async (all) => {
    if (!all && !selectedRowKeys.length) return;
    setBulkReindexMode(all ? 'all' : 'selected');
    try {
      const { data } = await api.post('/api/slides/admin/reindex-presentations', all ? { all: true } : { ids: selectedRowKeys });
      message.success(data?.message || 'Re-index queued.');
      if (!all) setSelectedRowKeys([]);
    } catch (err) {
      message.error(err?.response?.data?.error || 'Could not queue re-indexing.');
    } finally {
      setBulkReindexMode('');
    }
  };

  const downloadOriginal = async (presentation) => {
    try {
      const response = await api.get(`/api/slides/admin/presentations/${presentation.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = presentation.originalFilename || 'presentation.pptx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      message.error('Could not download the original PowerPoint.');
    }
  };

  const triggerReplace = (presentation) => {
    setReplaceTarget(presentation);
    setTimeout(() => replaceInputRef.current?.click(), 0);
  };

  const handleReplaceFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !replaceTarget) return;
    if (!/\.pptx$/i.test(file.name)) {
      message.error('Select a .pptx file.');
      return;
    }
    setReplacing(true);
    const key = 'slide-replace';
    message.open({ key, type: 'loading', content: 'Uploading replacement PowerPoint…', duration: 0 });
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/api/slides/admin/presentations/${replaceTarget.id}/replace`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      message.open({ key, type: 'success', content: 'Replacement uploaded. Previews and search index are regenerating.', duration: 4 });
      refreshAll();
    } catch (err) {
      message.open({ key, type: 'error', content: err?.response?.data?.error || 'Replacement failed.', duration: 5 });
    } finally {
      setReplacing(false);
      setReplaceTarget(null);
    }
  };

  const menuItems = (presentation) => {
    const ready = presentation.processingStatus === 'READY';
    const published = presentation.status === 'PUBLISHED';
    const items = [
      {
        key: 'publish',
        icon: published ? <EyeOff size={15} strokeWidth={1.75} /> : <CheckCircle2 size={15} strokeWidth={1.75} />,
        label: published ? 'Unpublish' : 'Publish',
        disabled: presentation.status !== 'PUBLISHED' && Boolean(getPresentationPublicationBlockReason(presentation))
      },
      { key: 'replace', icon: <Upload size={15} strokeWidth={1.75} />, label: 'Replace PowerPoint', disabled: replacing },
      { key: 'download', icon: <Download size={15} strokeWidth={1.75} />, label: 'Download Original' },
      { key: 'regenerate', icon: <RefreshCw size={15} strokeWidth={1.75} />, label: 'Regenerate Preview', disabled: ['PENDING', 'PROCESSING'].includes(presentation.processingStatus) },
      { type: 'divider' },
      { key: 'reindex', icon: <RotateCcw size={15} strokeWidth={1.75} />, label: 'Re-index Presentation', disabled: !ready },
      { key: 'rebuild-navigation', icon: <Network size={15} strokeWidth={1.75} />, label: 'Rebuild Slide Navigation', disabled: !ready },
      { key: 'extract-hyperlinks', icon: <Link2 size={15} strokeWidth={1.75} />, label: 'Extract Hyperlinks', disabled: !ready },
      { key: 'auto-map', icon: <Layers3 size={15} strokeWidth={1.75} />, label: 'Auto-map Learning Content', disabled: !ready },
      ...(presentation.processingStatus === 'FAILED'
        ? [{ key: 'retry', icon: <RefreshCw size={15} strokeWidth={1.75} />, label: 'Retry Processing' }]
        : []),
      { type: 'divider' },
      { key: 'delete', icon: <Trash2 size={15} strokeWidth={1.75} />, label: 'Delete', danger: true }
    ];
    return items;
  };

  const onMenuClick = (presentation, key) => {
    if (key === 'preview') openPreview(presentation);
    if (key === 'edit') openEdit(presentation);
    if (key === 'replace') triggerReplace(presentation);
    if (key === 'publish') togglePublish(presentation);
    if (key === 'download') downloadOriginal(presentation);
    if (key === 'retry') retryPresentation(presentation);
    if (key === 'regenerate') regeneratePresentation(presentation);
    if (key === 'reindex') reindexPresentation(presentation);
    if (key === 'rebuild-navigation') rebuildSlideNavigation(presentation);
    if (key === 'extract-hyperlinks') extractSlideHyperlinks(presentation);
    if (key === 'auto-map') autoMapSlideContent(presentation);
    if (key === 'delete') deletePresentation(presentation);
  };

  const diagnosticsDetails = (presentation) => {
    const warnings = Array.isArray(presentation.renderingWarnings) ? presentation.renderingWarnings : [];
    const missing = Array.isArray(presentation.missingFonts) ? presentation.missingFonts : [];
    if (!warnings.length && !missing.length) return null;
    return {
      warnings,
      missing,
      previewWidth: presentation.previewWidth,
      previewHeight: presentation.previewHeight,
      previewFormat: presentation.previewFormat
    };
  };

  const diagnosticsTooltip = (presentation) => {
    const details = diagnosticsDetails(presentation);
    if (!details) return null;
    return (
      <div style={{ maxWidth: 340 }}>
        {details.warnings.map((warning, index) => <div key={index} style={{ marginBottom: 6 }}>{warning}</div>)}
        {details.missing.length > 0 && <div><strong>Missing fonts:</strong> {details.missing.join(', ')}</div>}
        {details.previewWidth ? <div style={{ marginTop: 6 }}>Preview: {details.previewWidth}x{details.previewHeight} {String(details.previewFormat || '').toUpperCase()}</div> : null}
      </div>
    );
  };

  const renderStatus = (presentation) => {
    const published = presentation.status === 'PUBLISHED';
    const meta = PROCESSING_META[presentation.processingStatus] || PROCESSING_META.PENDING;
    const diagnostics = diagnosticsDetails(presentation);
    const nav = presentation.navigationStatus;
    return (
      <Space size={[5, 5]} wrap>
        <MilvenStatusBadge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</MilvenStatusBadge>
        <MilvenStatusBadge tone={meta.tone} dot={false}>{meta.label}</MilvenStatusBadge>
        {diagnostics && (
          <Tooltip title={diagnosticsTooltip(presentation)}>
            <span className="slides-admin-warning-tip">
              <MilvenStatusBadge tone="warning" dot={false}>Font substitution</MilvenStatusBadge>
            </span>
          </Tooltip>
        )}
        <Tooltip title={nav ? `Extracted ${nav.linkCount || 0} hyperlink(s)` : 'Slide navigation metadata has not been extracted yet'}>
          <span>
            <MilvenStatusBadge tone={nav ? 'info' : 'neutral'} dot={false}>{nav ? `${nav.linkCount || 0} links` : 'No nav index'}</MilvenStatusBadge>
          </span>
        </Tooltip>
      </Space>
    );
  };

  const renderTableStatus = (presentation) => {
    const published = presentation.status === 'PUBLISHED';
    const meta = PROCESSING_META[presentation.processingStatus] || PROCESSING_META.PENDING;
    const processing = PROCESSING_STATES.includes(presentation.processingStatus);
    const nav = presentation.navigationStatus;
    const diagnostics = diagnosticsDetails(presentation);
    return (
      <div className="slides-admin-status-cell">
        <MilvenStatusBadge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</MilvenStatusBadge>
        <div className="slides-admin-status-meta">
          <Tooltip title={presentation.processingError || meta.label}>
            <span className={`slides-admin-processing is-${String(presentation.processingStatus || 'pending').toLowerCase()}`}>
              {processing ? <LoaderCircle size={12} strokeWidth={2} className="slides-spin" aria-hidden="true" /> : <span className="slides-status-dot" aria-hidden="true" />}
              {meta.label}
            </span>
          </Tooltip>
          <span className="slides-admin-sep" aria-hidden="true">{'\u00b7'}</span>
          <Tooltip title={nav ? `Extracted ${nav.linkCount || 0} hyperlink(s)` : 'Slide navigation metadata has not been extracted yet'}>
            <span className={`slides-admin-nav-count${nav ? '' : ' is-muted'}`}>
              {nav ? `${nav.linkCount || 0} links` : 'No links'}
            </span>
          </Tooltip>
          {diagnostics && (
            <Tooltip title={diagnosticsTooltip(presentation)}>
              <span className="slides-admin-warning-icon" role="img" aria-label="Font substitution warning">
                <AlertTriangle size={13} strokeWidth={1.75} aria-hidden="true" />
              </span>
            </Tooltip>
          )}
        </div>
      </div>
    );
  };

  const Thumb = ({ presentation, height = 150, onPreview, compact = false }) => {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const interactive = typeof onPreview === 'function';
    return (
      <button
        type="button"
        onClick={interactive ? onPreview : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={event => {
          if (!interactive) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onPreview();
          }
        }}
        aria-label={interactive ? `Preview ${presentation.title}` : undefined}
        style={{
          height,
          width: '100%',
          padding: 0,
          border: 0,
          borderRadius: 0,
          background: 'linear-gradient(135deg, #eef4ff 0%, #e2e8f0 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          position: 'relative',
          cursor: interactive ? 'pointer' : 'default',
          outline: focused ? '2px solid #3b82f6' : 'none',
          outlineOffset: -2
        }}
      >
        <Presentation size={compact ? 20 : 38} strokeWidth={1.5} color="#94a3b8" style={{ position: 'absolute' }} aria-hidden="true" />
        {presentation.thumbnailUrl && (
          <ProtectedImage
            src={presentation.thumbnailUrl}
            alt=""
            loading="lazy"
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#0f172a', position: 'relative', transition: 'filter 160ms ease' }}
          />
        )}
        {interactive && (
          <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: compact ? 'row' : 'column', gap: 6, background: 'rgba(15, 23, 42, 0.48)', color: '#fff', opacity: hovered || focused ? 1 : 0, transition: 'opacity 160ms ease', pointerEvents: 'none' }}>
            <Eye size={compact ? 16 : 20} strokeWidth={1.75} aria-hidden="true" />
            {!compact && <span style={{ fontSize: 12, fontWeight: 600 }}>Preview Presentation</span>}
          </span>
        )}
      </button>
    );
  };

  const cardView = (
    <>
      <div className="slides-admin-card-grid">
        {data.map(presentation => (
          <Card
            key={presentation.id}
            hoverable
            size="small"
            className="slides-admin-card"
            styles={{ body: { padding: 14 } }}
            cover={<Thumb presentation={presentation} onPreview={() => openPreview(presentation)} />}
          >
            <div className="slides-admin-card-body">
              <div className="slides-admin-card-head">
                <button type="button" className="slides-admin-card-title" onClick={() => openPreview(presentation)} title={presentation.title}>
                  {presentation.title}
                </button>
                <div className="slides-admin-row-actions">
                  <MilvenIconButton
                    label="Edit details"
                    onClick={() => openEdit(presentation)}
                    icon={<Pencil size={17} strokeWidth={1.75} />}
                  />
                  <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{ items: menuItems(presentation), onClick: ({ key }) => onMenuClick(presentation, key) }}
                  >
                    <button type="button" className="action-btn" aria-label="Presentation actions">
                      <MoreHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </Dropdown>
                </div>
              </div>

              <div className="slides-admin-card-subtitle">
                {[levelLabel(presentation.course?.level), presentation.volume?.name].filter(Boolean).join(' · ')}
              </div>
              <div className="slides-admin-card-module">
                {presentation.scope === 'WHOLE_VOLUME' ? 'Whole Volume Review' : (presentation.module?.name || 'No learning module')}
              </div>

              <div className="slides-admin-card-badges">
                {renderStatus(presentation)}
                <span className="slides-admin-soft-pill slides-admin-soft-pill--navy">{presentation.slideCount || 0} slides</span>
                <span className="slides-admin-soft-pill">{presentation.year}</span>
                {presentation.topics?.length > 0 && (
                  <span className="slides-admin-soft-pill slides-admin-soft-pill--purple">
                    {presentation.topics.length} topic{presentation.topics.length === 1 ? '' : 's'}
                  </span>
                )}
                {presentation.importBatch && <span className="slides-admin-soft-pill slides-admin-soft-pill--cyan">ZIP</span>}
              </div>

              <div className="slides-admin-card-footer">
                <Button size="small" icon={<Eye size={15} strokeWidth={1.75} />} onClick={() => openPreview(presentation)}>
                  Preview
                </Button>
                <span className="slides-admin-card-size">{fileSizeLabel(presentation.fileSize)}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {total > pageSize && (
        <div className="slides-admin-pagination-bar">
          <Pagination
            current={page}
            pageSize={pageSize}
            total={total}
            showSizeChanger
            pageSizeOptions={[12, 24, 48, 96]}
            onChange={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize || pageSize); }}
            showTotal={(count, range) => `${range[0]}–${range[1]} of ${count} presentations`}
          />
        </div>
      )}
    </>
  );

  const tableColumns = [
    {
      title: 'Presentation',
      key: 'presentation',
      className: 'slides-col-presentation',
      width: screens.xl ? '38%' : undefined,
      sorter: (a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }),
      sortDirections: ['ascend', 'descend'],
      render: (_, presentation) => (
        <div className="slides-admin-identity">
          <div className="slides-admin-thumb">
            <Thumb presentation={presentation} height={46} onPreview={() => openPreview(presentation)} compact />
          </div>
          <div className="slides-admin-identity-copy">
            <button
              type="button"
              className="slides-admin-title-btn"
              onClick={() => openPreview(presentation)}
              title={presentation.title}
            >
              {presentation.title || 'Untitled presentation'}
            </button>
            <div className="slides-admin-identity-inline-curriculum">
              {(() => {
                const moduleLabel = presentation.scope === 'WHOLE_VOLUME'
                  ? 'Whole Volume Review'
                  : (presentation.module?.name || '');
                const normalizedTitle = String(presentation.title || '').trim().toLowerCase();
                const normalizedModule = moduleLabel.trim().toLowerCase();
                const showModule = Boolean(moduleLabel)
                  && normalizedTitle !== normalizedModule
                  && !normalizedTitle.includes(normalizedModule)
                  && !normalizedModule.includes(normalizedTitle);
                if (!showModule) return null;
                return (
                  <>
                    <span className="slides-admin-inline-module" title={moduleLabel}>{moduleLabel}</span>
                    {(levelLabel(presentation.course?.level) || presentation.volume?.name) && <span className="slides-admin-sep">{'\u00b7'}</span>}
                  </>
                );
              })()}
              {levelLabel(presentation.course?.level) && <span>{levelLabel(presentation.course?.level)}</span>}
              {levelLabel(presentation.course?.level) && presentation.volume?.name && <span className="slides-admin-sep">{'\u00b7'}</span>}
              {presentation.volume?.name && <span>{presentation.volume.name}</span>}
            </div>
            <div className="slides-admin-identity-meta">
              {presentation.originalFilename && (
                <span className="slides-admin-filename" title={presentation.originalFilename}>{presentation.originalFilename}</span>
              )}
              {presentation.fileSize && (
                <>
                  <span className="slides-admin-sep">{'\u00b7'}</span>
                  <span className="slides-admin-filesize">{fileSizeLabel(presentation.fileSize)}</span>
                </>
              )}
            </div>
          </div>
        </div>
      )
    },
    {
      title: 'Curriculum',
      key: 'curriculum',
      className: 'slides-col-curriculum',
      responsive: ['xl'],
      sorter: (a, b) => String(a.module?.name || a.volume?.name || '').localeCompare(
        String(b.module?.name || b.volume?.name || ''),
        undefined,
        { sensitivity: 'base' }
      ),
      sortDirections: ['ascend', 'descend'],
      render: (_, presentation) => {
        const isWhole = presentation.scope === 'WHOLE_VOLUME';
        const level = levelLabel(presentation.course?.level);
        return (
          <div className="slides-admin-curriculum">
            <div className={`slides-admin-module-name${isWhole ? ' is-whole' : ''}`}>
              {isWhole ? 'Whole Volume Review' : (presentation.module?.name || 'No learning module')}
            </div>
            <div className="slides-admin-curriculum-meta">
              {level && <span>{level}</span>}
              {level && presentation.volume?.name && <span className="slides-admin-sep">·</span>}
              {presentation.volume?.name && <span>{presentation.volume.name}</span>}
            </div>
          </div>
        );
      }
    },
    {
      title: 'Slides',
      dataIndex: 'slideCount',
      key: 'slides',
      align: 'right',
      width: 84,
      className: 'slides-col-slides',
      sorter: (a, b) => (Number(a.slideCount) || 0) - (Number(b.slideCount) || 0),
      sortDirections: ['ascend', 'descend'],
      render: value => <span className="slides-admin-slide-count">{Number(value || 0).toLocaleString()}</span>
    },
    {
      title: 'Status',
      key: 'status',
      width: 134,
      className: 'slides-col-status',
      render: (_, presentation) => renderTableStatus(presentation)
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      width: isMobile ? 132 : 116,
      className: 'slides-col-actions',
      render: (_, presentation) => (
        <div className="slides-admin-row-actions">
          <MilvenIconButton
            label="Preview"
            onClick={() => openPreview(presentation)}
            icon={<Eye size={17} strokeWidth={1.75} />}
          />
          <MilvenIconButton
            label="Edit details"
            onClick={() => openEdit(presentation)}
            icon={<Pencil size={17} strokeWidth={1.75} />}
          />
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{ items: menuItems(presentation), onClick: ({ key }) => onMenuClick(presentation, key) }}
          >
            <button type="button" className="action-btn" aria-label="More actions">
              <MoreHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Dropdown>
        </div>
      )
    }
  ];

  const selectedCount = selectedRowKeys.length;
  const bulkActionItems = [
    {
      key: 'reindex-selected',
      icon: <RotateCcw size={15} strokeWidth={1.75} />,
      label: 'Re-index Selected',
      disabled: !selectedCount || Boolean(bulkReindexMode)
    },
    {
      key: 'reindex-all',
      icon: <RefreshCw size={15} strokeWidth={1.75} />,
      label: 'Re-index All',
      disabled: Boolean(bulkReindexMode)
    }
  ];

  return (
    <div className="slides-admin-page">
      <MilvenPageHeader
        title="Milven Slides"
        subtitle="Manage curriculum-aligned PowerPoint presentations and searchable learning slides."
      />

      {stats && (() => {
        const failedCount = Number(stats.failed || 0);
        const cards = [
          { title: 'Presentations', value: stats.total, description: 'Total presentations', icon: Presentation, accent: '#2563eb', tint: '#eff6ff' },
          { title: 'Published', value: stats.published, description: 'Available to students', icon: CheckCircle2, accent: '#16a34a', tint: '#ecfdf5' },
          { title: 'Drafts', value: stats.draft, description: 'Not yet published', icon: FileEdit, accent: '#d97706', tint: '#fffbeb' },
          { title: 'Processing', value: stats.processing, description: 'Currently processing', icon: LoaderCircle, accent: '#7c3aed', tint: '#f5f3ff' },
          { title: 'Failed', value: stats.failed, description: 'Requires attention', icon: AlertCircle, accent: failedCount ? '#dc2626' : '#64748b', tint: failedCount ? '#fef2f2' : '#f1f5f9' },
          { title: 'Slides', value: stats.slides, description: 'Total slide pages', icon: Layers3, accent: '#4f46e5', tint: '#eef2ff' }
        ];
        return (
          <UiCard className="slides-admin-stats">
            {cards.map(item => {
              const Icon = item.icon;
              return (
                <div className="slides-admin-stat" key={item.title}>
                  <span className="slides-admin-stat-icon" style={{ background: item.tint, color: item.accent }}>
                    <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="slides-admin-stat-copy">
                    <span className="slides-admin-stat-label">{item.title}</span>
                    <strong className="slides-admin-stat-value">{formatStatValue(item.value)}</strong>
                    <span className="slides-admin-stat-hint">{item.description}</span>
                  </div>
                </div>
              );
            })}
          </UiCard>
        );
      })()}

      {stats?.renderer && !stats.renderer.available && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 14, borderRadius: 12 }}
          message="Slide rendering is not available on this server"
          description="Install LibreOffice and Poppler, or configure LIBREOFFICE_PATH and PDFTOPPM_PATH. Uploads can still be stored, but previews will not render until the renderer is available."
        />
      )}

      <UiCard className="slides-admin-toolbar-card">
        <div className="slides-admin-toolbar">
          <div className="slides-admin-toolbar-search">
            <Input
              allowClear
              prefix={<Search size={16} strokeWidth={1.75} color="#8a9aae" aria-hidden="true" />}
              placeholder="Search presentations, topics, concepts or slide content..."
              aria-label="Search presentations"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <div className="slides-admin-toolbar-actions">
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              menu={{
                items: bulkActionItems,
                onClick: ({ key }) => {
                  if (key === 'reindex-selected') bulkReindex(false);
                  if (key === 'reindex-all') bulkReindex(true);
                }
              }}
            >
              <Button
                icon={bulkReindexMode ? <LoaderCircle size={15} strokeWidth={2} className="slides-spin" aria-hidden="true" /> : <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />}
                loading={Boolean(bulkReindexMode)}
              >
                Bulk actions
              </Button>
            </Dropdown>
            <Button icon={<FileArchive size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={() => setZipOpen(true)}>
              Bulk Upload ZIP
            </Button>
            <Button type="primary" icon={<UploadCloud size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={openUpload}>
              Upload Presentation
            </Button>
          </div>
        </div>

        <div className="slides-admin-filters">
          <div className="slides-admin-filter-group">
            <div className="slides-filter-field">
              <Select
                allowClear
                aria-label="Filter by level"
                placeholder="Level"
                value={filters.courseId}
                onChange={(value) => setFilter('courseId', value)}
                options={courses.map(c => ({ value: c.id, label: `${c.name} (${levelLabel(c.level)})` }))}
                showSearch
                optionFilterProp="label"
              />
            </div>
            <div className="slides-filter-field slides-filter-field--volume">
              <Select
                allowClear
                aria-label="Filter by volume"
                placeholder="Volume"
                value={filters.volumeId}
                onChange={(value) => setFilter('volumeId', value)}
                options={volumeOptions}
                disabled={!filters.courseId}
                showSearch
                optionFilterProp="label"
              />
            </div>
            <div className="slides-filter-field slides-filter-field--module">
              <Select
                allowClear
                aria-label="Filter by learning module"
                placeholder="Learning Module"
                value={filters.moduleId}
                onChange={(value) => setFilter('moduleId', value)}
                options={filterModules.map(m => ({ value: m.id, label: m.name }))}
                disabled={!filters.courseId}
                showSearch
                optionFilterProp="label"
              />
            </div>
            <div className="slides-filter-field slides-filter-field--topic">
              <Select
                allowClear
                aria-label="Filter by topic"
                placeholder="Topic"
                value={filters.topicId}
                onChange={(value) => setFilter('topicId', value)}
                options={filterTopics.map(t => ({ value: t.id, label: t.name }))}
                disabled={!filters.moduleId}
                showSearch
                optionFilterProp="label"
              />
            </div>
            <div className="slides-filter-field slides-filter-field--concept">
              <Select
                allowClear
                aria-label="Filter by concept"
                placeholder="Concept"
                value={filters.conceptId}
                onChange={(value) => setFilter('conceptId', value)}
                options={conceptOptions}
                disabled={!filters.moduleId}
                showSearch
                optionFilterProp="label"
              />
            </div>
          </div>

          <span className="slides-admin-filter-divider" aria-hidden="true" />

          <div className="slides-admin-filter-group slides-admin-filter-group--secondary">
            <div className="slides-filter-field slides-filter-field--year">
              <Select
                allowClear
                aria-label="Filter by year"
                placeholder="Year"
                value={filters.year}
                onChange={(value) => setFilter('year', value)}
                options={[...new Set([2025, 2026, 2027, 2028])].map(y => ({ value: y, label: String(y) }))}
              />
            </div>
            <div className="slides-filter-field slides-filter-field--status">
              <Select
                allowClear
                aria-label="Filter by publication status"
                placeholder="Status"
                value={filters.status}
                onChange={(value) => setFilter('status', value)}
                options={[{ value: 'PUBLISHED', label: 'Published' }, { value: 'DRAFT', label: 'Draft' }]}
              />
            </div>
            <div className="slides-filter-field slides-filter-field--scope">
              <Select
                allowClear
                aria-label="Filter by scope"
                placeholder="Scope"
                value={filters.scope}
                onChange={(value) => setFilter('scope', value)}
                options={[{ value: 'LEARNING_MODULE', label: 'Module' }, { value: 'WHOLE_VOLUME', label: 'Volume Review' }]}
              />
            </div>
          </div>

          <Tooltip title="Reset filters">
            <Button
              className="slides-admin-reset"
              icon={<RotateCcw size={15} strokeWidth={1.75} />}
              onClick={resetFilters}
              aria-label="Reset filters"
            />
          </Tooltip>
        </div>
      </UiCard>

      <div className="slides-admin-list-header">
        <div className="slides-admin-list-summary">
          <strong>{total} presentation{total === 1 ? '' : 's'}</strong>
          {selectedCount > 0 && (
            <span className="slides-admin-selection-note">
              {selectedCount} selected
              <button
                type="button"
                onClick={() => setSelectedRowKeys([])}
                aria-label="Clear selection"
                style={{ display: 'inline-flex', padding: 0, border: 0, background: 'none', color: 'inherit', cursor: 'pointer' }}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
        <div className="slides-admin-view-switch" role="group" aria-label="Presentation view">
          <Button
            type="text"
            className={viewMode === 'cards' ? 'is-active' : ''}
            aria-pressed={viewMode === 'cards'}
            icon={<LayoutGrid size={15} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => changeView('cards')}
          >
            Cards
          </Button>
          <Button
            type="text"
            className={viewMode === 'table' ? 'is-active' : ''}
            aria-pressed={viewMode === 'table'}
            icon={<Table2 size={15} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => changeView('table')}
          >
            Table
          </Button>
        </div>
      </div>

      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          style={{ marginBottom: 14, borderRadius: 12 }}
          action={<Button size="small" onClick={refreshAll}>Retry</Button>}
        />
      )}

      {loading ? (
        viewMode === 'cards' ? (
          <div className="slides-admin-card-grid">
            {[1, 2, 3, 4].map(index => (
              <Card key={index} className="slides-admin-card">
                <Skeleton active paragraph={{ rows: 3 }} />
              </Card>
            ))}
          </div>
        ) : (
          <UiCard className="slides-admin-table-card">
            <div className="slides-admin-skeleton"><Skeleton active paragraph={{ rows: 8 }} /></div>
          </UiCard>
        )
      ) : data.length === 0 ? (
        <UiCard className="slides-admin-table-card">
          <Empty
            description={filters.q || filters.courseId || filters.status
              ? 'No presentations match these filters.'
              : 'No presentations have been uploaded yet.'}
          >
            <Space wrap>
              {(filters.q || filters.courseId || filters.status) && <Button onClick={resetFilters}>Reset Filters</Button>}
              <Button type="primary" icon={<UploadCloud size={15} strokeWidth={1.75} />} onClick={openUpload}>Upload Presentation</Button>
            </Space>
          </Empty>
        </UiCard>
      ) : viewMode === 'cards' ? cardView : (
        <UiCard className="slides-admin-table-card">
          <Table
            className="slides-admin-table"
            rowKey="id"
            rowSelection={{
              selectedRowKeys,
              onChange: keys => setSelectedRowKeys(keys),
              preserveSelectedRowKeys: false,
              columnWidth: 44
            }}
            dataSource={data}
            columns={tableColumns}
            tableLayout="fixed"
            sticky={!isMobile ? { offsetHeader: 64 } : undefined}
            scroll={isMobile ? { x: 660 } : undefined}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              pageSizeOptions: [12, 24, 48, 96],
              responsive: true,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize || pageSize);
              },
              showTotal: (count, range) => `${range[0]}–${range[1]} of ${count} presentation${count === 1 ? '' : 's'}`,
              style: { margin: 0 }
            }}
          />
        </UiCard>
      )}

      <AdminSlidesUploadDrawer
        open={drawerOpen}
        mode={drawerMode}
        presentation={editingPresentation}
        preselect={uploadPreselect}
        courses={courses}
        allVolumes={allVolumes}
        onClose={() => { setDrawerOpen(false); setEditingPresentation(null); }}
        onSaved={refreshAll}
      />

      <AdminSlidesZipWizard
        open={zipOpen}
        courses={courses}
        allVolumes={allVolumes}
        onClose={() => setZipOpen(false)}
        onImported={refreshAll}
      />

      <input
        ref={replaceInputRef}
        type="file"
        accept=".pptx"
        style={{ display: 'none' }}
        onChange={handleReplaceFile}
      />
    </div>
  );
}

export default AdminSlides;
