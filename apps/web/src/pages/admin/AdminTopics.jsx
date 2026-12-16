import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Form, Input, Button, Select, message, Table, Drawer, Space, Popconfirm, Tag, Tabs, Modal, Upload, Steps, Layout, List, Divider, Radio, Descriptions, Typography, Grid, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined, UploadOutlined, FolderOutlined, SearchOutlined, EyeOutlined, BookOutlined, FileTextOutlined, CheckCircleOutlined, BulbOutlined, SettingOutlined, ExclamationCircleFilled, FilePptOutlined, FilePdfOutlined } from '@ant-design/icons';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/dateFormat';

// Natural sort comparison - handles "Volume 1", "Volume 10" correctly
function naturalCompare(a, b) {
  const ax = [], bx = [];
  (a || '').replace(/(\d+)|(\D+)/g, (_, $1, $2) => { ax.push([$1 || Infinity, $2 || '']); });
  (b || '').replace(/(\d+)|(\D+)/g, (_, $1, $2) => { bx.push([$1 || Infinity, $2 || '']); });
  while (ax.length && bx.length) {
    const an = ax.shift();
    const bn = bx.shift();
    const nn = (parseInt(an[0], 10) || 0) - (parseInt(bn[0], 10) || 0) || an[1].localeCompare(bn[1]);
    if (nn) return nn;
  }
  return ax.length - bx.length;
}

function sortByNaturalName(arr) {
  return arr.slice().sort((a, b) => naturalCompare(a.name, b.name));
}

const LEVEL_OPTIONS = [
  { label: 'None', value: 'NONE' },
  { label: 'Level I', value: 'LEVEL1' },
  { label: 'Level II', value: 'LEVEL2' },
  { label: 'Level III', value: 'LEVEL3' }
];

// Cascade delete helper: attempts DELETE, catches 409 with related entities, shows confirm, retries with ?force=true
async function cascadeDelete(url, { onSuccess, onError, entityName = 'item' } = {}) {
  try {
    await api.delete(url);
    message.success(`${entityName} deleted`);
    onSuccess?.();
  } catch (err) {
    if (err?.response?.status === 409 && err?.response?.data?.related) {
      const { related, message: msg } = err.response.data;
      Modal.confirm({
        title: `Delete ${entityName}?`,
        icon: <ExclamationCircleFilled />,
        content: (
          <div>
            <p>{msg || `This ${entityName} has associated entities:`}</p>
            <ul style={{ margin: '8px 0', paddingLeft: 20 }}>{related.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <p><strong>All associated data will be permanently deleted.</strong></p>
          </div>
        ),
        okText: 'Delete All',
        okType: 'danger',
        async onOk() {
          try {
            await api.delete(`${url}${url.includes('?') ? '&' : '?'}force=true`);
            message.success(`${entityName} and all associated data deleted`);
            onSuccess?.();
          } catch {
            message.error(`Failed to delete ${entityName}`);
            onError?.();
          }
        }
      });
    } else {
      message.error(err?.response?.data?.error || `Failed to delete ${entityName}`);
      onError?.();
    }
  }
}

export function AdminTopics() {
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
  const asUrl = (u) => {
    if (!u) return u;
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    if (u.startsWith('/uploads')) return `${API_URL}${u}`;
    return u;
  };
  const [form] = Form.useForm();
  const [moduleForm] = Form.useForm();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [modules, setModules] = useState([]);
  const [volumes, setVolumes] = useState([]);
  const [moduleDrawerOpen, setModuleDrawerOpen] = useState(false);
  const [editingModule, setEditingModule] = useState(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [materials, setMaterials] = useState([]);
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [materialForm] = Form.useForm();
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [activeTab, setActiveTab] = useState('modules');
  const [filterCourseId, setFilterCourseId] = useState('');
  const [filterModuleId, setFilterModuleId] = useState('');
  const [filterQ, setFilterQ] = useState('');
  const [filterModuleCourseId, setFilterModuleCourseId] = useState('');
  const [filterVolumeId, setFilterVolumeId] = useState('');
  const [moduleCourseId, setModuleCourseId] = useState('');
  const [courses, setCourses] = useState([]);
  const [topicStep, setTopicStep] = useState(0);
  const [savingTopic, setSavingTopic] = useState(false);
  const [savingMaterial, setSavingMaterial] = useState(false);
  const [materialEditing, setMaterialEditing] = useState(null);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [examViewOpen, setExamViewOpen] = useState(false);
  const [examViewLoading, setExamViewLoading] = useState(false);
  const [examViewExam, setExamViewExam] = useState(null);
  const [examViewQuestions, setExamViewQuestions] = useState([]);

  // Concept state
  const [conceptDrawerOpen, setConceptDrawerOpen] = useState(false);
  const [conceptForm] = Form.useForm();
  const [conceptMaterialForm] = Form.useForm();
  const [selectedConcept, setSelectedConcept] = useState(null);
  const [conceptStep, setConceptStep] = useState(0);
  const [savingConcept, setSavingConcept] = useState(false);
  const [savingConceptMaterial, setSavingConceptMaterial] = useState(false);
  const [conceptMaterials, setConceptMaterials] = useState([]);
  const [conceptMaterialsLoading, setConceptMaterialsLoading] = useState(false);
  const [conceptParentTopic, setConceptParentTopic] = useState(null);

  // Concepts tab state
  const [conceptsData, setConceptsData] = useState([]);
  const [conceptsLoading, setConceptsLoading] = useState(false);
  const [filterConceptCourseId, setFilterConceptCourseId] = useState('');
  const [filterConceptVolumeId, setFilterConceptVolumeId] = useState('');
  const [filterConceptModuleId, setFilterConceptModuleId] = useState('');
  const [filterConceptTopicId, setFilterConceptTopicId] = useState('');
  const [filterConceptQ, setFilterConceptQ] = useState('');
  // Topics tab volume filter
  const [filterTopicVolumeId, setFilterTopicVolumeId] = useState('');
  const [slideCounts, setSlideCounts] = useState({});

  const load = async () => {
    setLoading(true);
    try {
      const params = {};
      const topicLevel = filterCourseId ? (courses.find(c => c.id === filterCourseId)?.level) : undefined;
      if (filterCourseId) params.courseId = filterCourseId;
      if (topicLevel) params.level = topicLevel;
      if (filterModuleId) params.moduleId = filterModuleId;
      if (filterQ) params.q = filterQ;
      const moduleLevel = filterModuleCourseId ? (courses.find(c => c.id === filterModuleCourseId)?.level) : undefined;
      const moduleParams = filterVolumeId
        ? { volumeId: filterVolumeId }
        : (filterModuleCourseId ? { courseId: filterModuleCourseId, ...(moduleLevel ? { level: moduleLevel } : {}) } : (moduleLevel ? { level: moduleLevel } : {}));
      const [topicsRes, modulesRes, coursesRes] = await Promise.all([
        api.get('/api/cms/topics', { params }),
        api.get('/api/cms/modules', { params: moduleParams }),
        api.get('/api/cms/courses')
      ]);
      setData(topicsRes.data.topics ?? []);
      setTotal(topicsRes.data.total ?? 0);
      setModules(modulesRes.data.modules ?? []);
      setCourses((coursesRes.data.courses ?? []).map(c => ({ id: c.id, name: c.name, level: c.level })));

      try {
        const volRes = await api.get('/api/cms/volumes', { params: filterCourseId ? { courseId: filterCourseId } : {} });
        const volList = sortByNaturalName(volRes.data.volumes ?? []);
        setVolumes(volList);
      } catch {
        setVolumes([]);
      }
    } catch {
      message.error('Failed to load topics');
    } finally {
      setLoading(false);
    }
  };

  const loadConcepts = async () => {
    setConceptsLoading(true);
    try {
      const params = {};
      if (filterConceptCourseId) params.courseId = filterConceptCourseId;
      if (filterConceptModuleId) params.moduleId = filterConceptModuleId;
      if (filterConceptTopicId) params.topicId = filterConceptTopicId;
      if (filterConceptQ) params.q = filterConceptQ;
      const { data: res } = await api.get('/api/cms/concepts', { params });
      setConceptsData(res.concepts ?? []);
    } catch {
      setConceptsData([]);
    } finally {
      setConceptsLoading(false);
    }
  };

  // Derived: topics filtered by volume (client-side, volumes already loaded)
  const filteredTopics = useMemo(() => {
    if (!filterTopicVolumeId) return data;
    return data.filter(t => {
      const mod = modules.find(m => m.id === t.moduleId);
      return mod?.volumeId === filterTopicVolumeId;
    });
  }, [data, modules, filterTopicVolumeId]);

  // Derived: concepts filtered by volume (client-side, volume info included in API response)
  const filteredConcepts = useMemo(() => {
    if (!filterConceptVolumeId) return conceptsData;
    return conceptsData.filter(c => c.topic?.module?.volumeId === filterConceptVolumeId);
  }, [conceptsData, filterConceptVolumeId]);

  // Volume options for Topics tab filtered by selected course
  const topicsTabVolumeOptions = useMemo(() => {
    let vols = volumes || [];
    if (filterCourseId) {
      const ids = new Set(modules.filter(m => m.courseId === filterCourseId).map(m => m.volumeId).filter(Boolean));
      vols = vols.filter(v => ids.has(v.id));
    }
    return vols.map(v => ({ value: v.id, label: v.description ? `${v.name} - ${v.description}` : v.name }));
  }, [volumes, modules, filterCourseId]);

  // Volume options for Concepts tab filtered by selected course
  const conceptsTabVolumeOptions = useMemo(() => {
    let vols = volumes || [];
    if (filterConceptCourseId) {
      const ids = new Set(modules.filter(m => m.courseId === filterConceptCourseId).map(m => m.volumeId).filter(Boolean));
      vols = vols.filter(v => ids.has(v.id));
    }
    return vols.map(v => ({ value: v.id, label: v.description ? `${v.name} - ${v.description}` : v.name }));
  }, [volumes, modules, filterConceptCourseId]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterCourseId, filterModuleId, filterModuleCourseId, filterVolumeId]);

  useEffect(() => {
    if (activeTab === 'concepts') loadConcepts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, filterConceptCourseId, filterConceptModuleId, filterConceptTopicId]);

  const loadMaterials = async (topicId) => {
    try {
      setMaterialsLoading(true);
      const res = await api.get(`/api/cms/topics/${topicId}/materials`);
      setMaterials(res.data.materials ?? []);
    } catch {
      setMaterials([]);
    } finally {
      setMaterialsLoading(false);
    }
  };

  const openPreview = (topic) => {
    const course = (topic?.courseId ? courses.find(c => c.id === topic.courseId) : null) || courses.find(c => c.level === topic.level);
    if (course) {
      const back = encodeURIComponent('/admin/topics');
      navigate(`/admin/courses/${course.id}/preview?topicId=${topic.id}&back=${back}`);
    } else {
      message.warning('No course with this topic\'s level. Create a course for this level to use the full preview.');
    }
  };

  const openExamView = async (examRow) => {
    try {
      setExamViewLoading(true);
      const { data: ed } = await api.get(`/api/exams/${examRow.id}`);
      const exam = ed.exam;
      setExamViewExam(exam);
      const params = exam?.type === 'QUIZ' && exam?.topicId ? { topicId: exam.topicId } : { level: exam.level };
      const { data: ql } = await api.get('/api/cms/questions', { params });
      const detailed = await Promise.all(
        (ql.questions || []).map(async (q) => {
          const { data } = await api.get(`/api/cms/questions/${q.id}`);
          return data.question;
        })
      );
      setExamViewQuestions(detailed);
      setExamViewOpen(true);
    } catch (e) {
      message.error('Failed to load exam');
    } finally {
      setExamViewLoading(false);
    }
  };

  const addQuiz = (topic) => {
    const back = encodeURIComponent('/admin/topics');
    const params = new URLSearchParams({ mode: 'quiz', back, topicId: topic?.id || '' }).toString();
    navigate(`/admin/exams/builder?${params}`);
  };

  // Concept functions
  const openConceptDrawer = (topic) => {
    setSelectedConcept(null);
    setConceptParentTopic(topic);
    conceptForm.resetFields();
    conceptForm.setFieldsValue({ topicId: topic.id, topicName: topic.name });
    setConceptStep(0);
    setConceptMaterials([]);
    setConceptDrawerOpen(true);
  };

  // Open the New Topic drawer pre-populated for a specific Learning Module row.
  // Mirrors openConceptDrawer (which prepopulates topicId for a new concept).
  const openAddTopicForModule = (mod) => {
    if (!mod?.id) return;
    setEditing(null);
    setTopicStep(0);
    setMaterialEditing(null);
    setMaterials([]);
    form.resetFields();
    // Derive course/volume if the module object does not carry them directly.
    const courseId = mod.courseId || (courses.find(c => c.level === mod.level)?.id ?? '');
    const volumeId = mod.volumeId || undefined;
    // Default order = next available order within THIS module's topics.
    const existingTopics = Array.isArray(mod.topics) ? mod.topics : (data || []).filter(t => t.moduleId === mod.id);
    const maxOrder = existingTopics.length ? Math.max(...existingTopics.map(t => t.order ?? 0), 0) : 0;
    form.setFieldsValue({ courseId, volumeId, moduleId: mod.id, order: maxOrder + 1 });
    setActiveTab('modules');
    setDrawerOpen(true);
  };

  const openEditConceptDrawer = async (concept, topic) => {
    setSelectedConcept(concept);
    setConceptParentTopic(topic);
    conceptForm.resetFields();
    conceptForm.setFieldsValue({ name: concept.name, order: concept.order, topicId: concept.topicId, topicName: topic?.name || '', losCode: concept.losCode || '', commandWord: concept.commandWord || '', learningOutcomeStatement: concept.learningOutcomeStatement || '' });
    setConceptStep(0);
    await loadConceptMaterials(concept.id);
    setConceptDrawerOpen(true);
  };

  const loadConceptMaterials = async (conceptId) => {
    if (!conceptId) return;
    setConceptMaterialsLoading(true);
    try {
      const { data } = await api.get(`/api/cms/concepts/${conceptId}/materials`);
      setConceptMaterials(data.materials || []);
    } catch {
      setConceptMaterials([]);
    } finally {
      setConceptMaterialsLoading(false);
    }
  };

  const loadConceptsForTopic = async (topicId) => {
    try {
      const { data } = await api.get('/api/cms/concepts', { params: { topicId } });
      return data.concepts || [];
    } catch {
      return [];
    }
  };

  const saveConceptForm = async (values) => {
    try {
      setSavingConcept(true);
      if (selectedConcept) {
        await api.put(`/api/cms/concepts/${selectedConcept.id}`, { name: values.name, order: values.order ? Number(values.order) : undefined, losCode: values.losCode || null, commandWord: values.commandWord || null, learningOutcomeStatement: values.learningOutcomeStatement || null });
        message.success('Concept updated');
        await loadConceptMaterials(selectedConcept.id);
        setConceptStep(1);
      } else {
        const { data } = await api.post('/api/cms/concepts', { name: values.name, topicId: values.topicId, order: values.order ? Number(values.order) : undefined, losCode: values.losCode || undefined, commandWord: values.commandWord || undefined, learningOutcomeStatement: values.learningOutcomeStatement || undefined });
        const created = data?.concept;
        if (created?.id) {
          setSelectedConcept(created);
          setConceptStep(1);
          message.success('Concept created');
        }
      }
      load();
    } catch {
      message.error('Failed to save concept');
    } finally {
      setSavingConcept(false);
    }
  };

  const saveConceptMaterial = async (values) => {
    if (!selectedConcept) return;
    try {
      setSavingConceptMaterial(true);
      await api.post(`/api/cms/concepts/${selectedConcept.id}/materials`, values);
      conceptMaterialForm.resetFields();
      await loadConceptMaterials(selectedConcept.id);
      message.success('Material added');
    } catch {
      message.error('Failed to add material');
    } finally {
      setSavingConceptMaterial(false);
    }
  };

  const deleteConcept = async (concept) => {
    await cascadeDelete(`/api/cms/concepts/${concept.id}`, { entityName: 'Concept', onSuccess: () => { load(); if (activeTab === 'concepts') loadConcepts(); } });
  };

  const submit = async (values) => {
    try {
      setSavingTopic(true);
      const course = courses.find(c => c.id === values.courseId);
      const level = course?.level;
      if (!level) {
        message.error('Please select a course');
        return;
      }
      if (!values.moduleId) {
        message.error('Please select a module');
        return;
      }
      const payload = {
        name: values.name,
        courseId: values.courseId,
        moduleId: values.moduleId,
        level,
        order: values.order != null ? Number(values.order) : undefined,
        losCode: values.losCode || undefined,
        commandWord: values.commandWord || undefined,
        learningOutcomeStatement: values.learningOutcomeStatement || undefined
      };
      if (editing) {
        await api.put(`/api/cms/topics/${editing.id}`, payload);
        message.success('Topic updated');
        setTopicStep(1);
        await loadMaterials(editing.id);
        load();
      } else {
        const { data } = await api.post('/api/cms/topics', payload);
        const created = data?.topic;
        if (created?.id) {
          message.success('Topic created');
          setEditing(created);
          setTopicStep(1);
          await loadMaterials(created.id);
          load();
        } else {
          form.resetFields();
          setDrawerOpen(false);
          load();
        }
      }
    } catch {
      message.error('Failed to save topic (admin only)');
    } finally {
      setSavingTopic(false);
    }
  };

  const submitModule = async (values) => {
    try {
      const volumeId = values.volumeId ? String(values.volumeId) : '';
      const courseId = values.courseId ? String(values.courseId) : '';
      if (!courseId) {
        message.error('Please select a course');
        return;
      }
      if (!volumeId) {
        message.error('Please select a topic');
        return;
      }

      const course = courses.find(c => c.id === courseId);
      const level = course?.level;
      if (editingModule) {
        await api.put(`/api/cms/modules/${editingModule.id}`, {
          name: values.name,
          ...(courseId ? { courseId } : {}),
          ...(typeof level !== 'undefined' ? { level } : {}),
          volumeId,
          order: values.order != null ? Number(values.order) : undefined
        });
        message.success('Module updated');
      } else {
        await api.post('/api/cms/modules', {
          name: values.name,
          ...(courseId ? { courseId } : {}),
          ...(typeof level !== 'undefined' ? { level } : {}),
          volumeId,
          order: values.order != null ? Number(values.order) : undefined
        });
        message.success('Module created');
      }
      moduleForm.resetFields();
      setEditingModule(null);
      setModuleDrawerOpen(false);
      load();
    } catch (err) {
      message.error(err?.response?.data?.error || 'Failed to save module');
    }
  };

  const removeModule = async (record) => {
    await cascadeDelete(`/api/cms/modules/${record.id}`, { entityName: 'Learning Module', onSuccess: load });
  };

  const remove = async (record) => {
    await cascadeDelete(`/api/cms/topics/${record.id}`, { entityName: 'Topic', onSuccess: load });
  };

  const moveTopic = async (record, direction) => {
    const idx = data.findIndex(t => t.id === record.id);
    if (idx < 0) return;
    const arr = [...data];
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= arr.length) return;
    const tmp = arr[idx]; arr[idx] = arr[swapIdx]; arr[swapIdx] = tmp;
    // optimistic update
    setData(arr);
    try {
      await api.post('/api/cms/topics/reorder', { ids: arr.map(t => t.id) });
      message.success('Reordered');
    } catch {
      message.error('Reorder failed');
      load();
    }
  };

  const openManage = async (record) => {
    setEditing(record);
    await loadMaterials(record.id);
    setManageOpen(true);
  };

  const saveMaterial = async (values) => {
    try {
      if (!editing) return;
      if (values.id) {
        await api.put(`/api/cms/materials/${values.id}`, values);
        message.success('Material updated');
      } else {
        await api.post(`/api/cms/topics/${editing.id}/materials`, values);
        message.success('Material created');
      }
      setMaterialModalOpen(false);
      materialForm.resetFields();
      loadMaterials(editing.id);
    } catch {
      message.error('Failed to save material');
    }
  };

  const removeMaterial = async (row) => {
    try {
      await api.delete(`/api/cms/materials/${row.id}`);
      message.success('Deleted');
      loadMaterials(editing.id);
    } catch {
      message.error('Delete failed');
    }
  };

  const materialsColumns = [
    { title: 'Title', dataIndex: 'title' },
    { title: 'Kind', dataIndex: 'kind' },
    { title: 'Est. min', dataIndex: 'estimatedSeconds', render: (v) => v ? Math.ceil(v / 60) : '-' },
    { title: 'URL', dataIndex: 'url', render: (v) => v ? <a href={asUrl(v)} target="_blank" rel="noreferrer">{v}</a> : '-' },
    { title: 'Updated', dataIndex: 'updatedAt', render: v => formatDateTime(v, '-') },
    {
      title: 'Actions',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => { materialForm.setFieldsValue(row); setMaterialModalOpen(true); }}>Edit</Button>
          <Popconfirm title="Delete material?" onConfirm={() => removeMaterial(row)}>
            <Button size="small" danger>Delete</Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  const columns = [
    { title: 'Order', dataIndex: 'order', width: 70, render: (v) => v ?? '—' },
    { title: 'Learning Module', dataIndex: ['module', 'name'], width: 140, render: (v) => v ? <Tag color="default">{v}</Tag> : '—' },
    { title: 'Name', dataIndex: 'name' },
    {
      title: 'Course',
      key: 'course',
      width: 160,
      render: (_, record) => {
        const linked = record.courseId ? courses.find(c => c.id === record.courseId) : null;
        if (linked) return <Tag color="blue">{linked.name}</Tag>;
        const matching = courses.filter(c => c.level === record.level);
        if (matching.length === 0) return <span style={{ color: '#999' }}>—</span>;
        return matching.map(c => <Tag key={c.id} color="blue" style={{ marginBottom: 2 }}>{c.name}</Tag>);
      }
    },
    {
      title: 'Concepts',
      width: 80,
      render: (_, r) => {
        const count = (r.concepts || []).length;
        return count > 0 ? <Tag color="purple">{count}</Tag> : '—';
      }
    },
    {
      title: 'Actions',
      width: 160,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="Edit"><Button type="text" icon={<EditOutlined />} size="small" onClick={() => {
            setEditing(record);
            setTopicStep(0);
            const courseId = record.courseId ?? (courses.find(c => c.level === record.level)?.id ?? '');
            const mod = modules.find(m => m.id === record.moduleId);
            form.setFieldsValue({ name: record.name, moduleId: record.moduleId || '', courseId, volumeId: mod?.volumeId || undefined, order: record.order ?? '', losCode: record.losCode || '', commandWord: record.commandWord || '', learningOutcomeStatement: record.learningOutcomeStatement || '' });
            setDrawerOpen(true);
          }} /></Tooltip>
          <Tooltip title="Add Concept"><Button type="text" icon={<BulbOutlined />} size="small" style={{ color: '#722ed1' }} onClick={() => openConceptDrawer(record)} /></Tooltip>
          <Tooltip title="Manage"><Button type="text" icon={<SettingOutlined />} size="small" onClick={() => openManage(record)} /></Tooltip>
          <Tooltip title="Preview"><Button type="text" icon={<EyeOutlined />} size="small" onClick={() => openPreview(record)} /></Tooltip>
          <Popconfirm title="Delete topic?" onConfirm={() => remove(record)}>
            <Tooltip title="Delete"><Button type="text" danger icon={<DeleteOutlined />} size="small" /></Tooltip>
          </Popconfirm>
        </Space>
      )
    }
  ];

  // Group modules by volume and sort by volume name (natural), then by module order
  const moduleOptions = useMemo(() => {
    const grouped = {};
    const noVolume = [];
    
    modules.forEach(m => {
      if (m.volumeId && m.volume) {
        if (!grouped[m.volumeId]) {
          grouped[m.volumeId] = { volume: m.volume, modules: [] };
        }
        grouped[m.volumeId].modules.push(m);
      } else {
        noVolume.push(m);
      }
    });

    // Sort volumes naturally
    const sortedVolumeIds = Object.keys(grouped).sort((a, b) => 
      naturalCompare(grouped[a].volume?.name || '', grouped[b].volume?.name || '')
    );

    const options = [];
    sortedVolumeIds.forEach(volId => {
      const { volume, modules: volModules } = grouped[volId];
      // Sort modules by order within each volume
      const sortedModules = volModules.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      options.push({
        label: volume?.name || 'Unknown Volume',
        options: sortedModules.map(m => ({ 
          value: m.id, 
          label: m.order != null ? `${m.order}. ${m.name}` : m.name 
        }))
      });
    });

    // Add modules without volume at the end
    if (noVolume.length > 0) {
      const sortedNoVolume = noVolume.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      options.push({
        label: 'No Volume',
        options: sortedNoVolume.map(m => ({ 
          value: m.id, 
          label: m.order != null ? `${m.order}. ${m.name} (${m.level})` : `${m.name} (${m.level})` 
        }))
      });
    }

    return options;
  }, [modules]);

  const [bulkUploading, setBulkUploading] = useState(false);
  const handleBulkUpload = async (file, endpoint, entityLabel) => {
    setBulkUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data: res } = await api.post(`/api/cms/bulk/${endpoint}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const msg = `${res.created ?? 0} ${entityLabel}(s) created.`;
      if (res.errors?.length) {
        Modal.warning({ title: `Bulk Upload: ${entityLabel}`, content: (<div><p>{msg}</p><p style={{ color: '#f5222d' }}>{res.errors.length} error(s):</p><ul style={{ maxHeight: 200, overflow: 'auto', paddingLeft: 20 }}>{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>) });
      } else {
        message.success(msg);
      }
      load();
      if (activeTab === 'concepts') loadConcepts();
    } catch (err) {
      message.error(err?.response?.data?.error || `Bulk upload failed`);
    } finally {
      setBulkUploading(false);
    }
    return false;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="icon-badge icon-badge-cyan">
              <BookOutlined style={{ fontSize: 20 }} />
            </div>
            Learning Modules
          </Typography.Title>
          <Typography.Text type="secondary" className="page-header-subtitle">
            Organize course content into learning modules and topics
          </Typography.Text>
        </div>
        <Space wrap>
          <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(f) => handleBulkUpload(f, 'volumes', 'Volume')} disabled={bulkUploading}>
            <Tooltip title="Excel: Course Name, Volume Name/Description, Volume Number"><Button icon={<UploadOutlined />} size="small" loading={bulkUploading}>Bulk Volumes</Button></Tooltip>
          </Upload>
          <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(f) => handleBulkUpload(f, 'modules', 'Learning Module')} disabled={bulkUploading}>
            <Tooltip title="Excel: Course Name, Volume Name/Description, LM Name/Description, Order Number"><Button icon={<UploadOutlined />} size="small" loading={bulkUploading}>Bulk LMs</Button></Tooltip>
          </Upload>
          <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(f) => handleBulkUpload(f, 'topics', 'Topic')} disabled={bulkUploading}>
            <Tooltip title="Excel: Course Name, Volume Name/Description, LM Name/Description, Topic Name/Description, Order Number"><Button icon={<UploadOutlined />} size="small" loading={bulkUploading}>Bulk Topics</Button></Tooltip>
          </Upload>
          <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(f) => handleBulkUpload(f, 'concepts', 'Concept')} disabled={bulkUploading}>
            <Tooltip title="Excel: Course Name, LM Name/Description, Topic Name/Description, Concept Name/Description, Order Number, LOS Code, Command Word, Learning Outcome Statement"><Button icon={<UploadOutlined />} size="small" loading={bulkUploading}>Bulk Concepts</Button></Tooltip>
          </Upload>
          <Button 
            icon={<FolderOutlined />} 
            onClick={() => { setEditingModule(null); moduleForm.resetFields(); moduleForm.setFieldsValue({ courseId: filterModuleCourseId || '', level: 'LEVEL1' }); setModuleDrawerOpen(true); }}
            style={{ borderRadius: 10 }}
          >
            New Learning Module
          </Button>
          <Button 
            type="primary" 
            icon={<PlusOutlined />} 
            onClick={() => { setEditing(null); setTopicStep(0); form.resetFields(); form.setFieldsValue({ courseId: '', volumeId: undefined, moduleId: '' }); setDrawerOpen(true); }}
            style={{ background: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)', border: 'none', borderRadius: 10, height: 40, fontWeight: 500 }}
          >
            New Topic
          </Button>
        </Space>
      </div>
    <Card className="modern-card">
      <Tabs activeKey={activeTab} onChange={setActiveTab} className="modern-tabs" items={[
        {
          key: 'modules',
          label: 'Learning Modules',
          children: (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space wrap align="center">
                <span>Course:</span>
                <Select
                  value={filterModuleCourseId || undefined}
                  onChange={(v) => { setFilterModuleCourseId(v ?? ''); setFilterVolumeId(''); }}
                  placeholder="All courses"
                  allowClear
                  style={{ minWidth: 220 }}
                  options={[
                    { label: 'All courses', value: '' },
                    ...(courses || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: `${c.name} (${c.level})` }))
                  ]}
                  showSearch
                  optionFilterProp="label"
                />
                <span>Volume:</span>
                <Select
                  value={filterVolumeId || undefined}
                  onChange={(v) => setFilterVolumeId(v ?? '')}
                  placeholder="All volumes"
                  allowClear
                  style={{ minWidth: 220 }}
                  options={(() => {
                    // Filter volumes by selected course
                    let filteredVols = volumes || [];
                    if (filterModuleCourseId) {
                      const courseModules = modules.filter(m => m.courseId === filterModuleCourseId);
                      const courseVolumeIds = new Set(courseModules.map(m => m.volumeId).filter(Boolean));
                      filteredVols = filteredVols.filter(v => courseVolumeIds.has(v.id));
                    }
                    return [
                      { label: 'All volumes', value: '' },
                      ...filteredVols.map(v => ({ value: v.id, label: v.description ? `${v.name} - ${v.description}` : v.name }))
                    ];
                  })()}
                  showSearch
                  optionFilterProp="label"
                />
                <Button onClick={() => { setFilterModuleCourseId(''); setFilterVolumeId(''); }}>Reset</Button>
              </Space>
              <Table
                rowKey="id"
                loading={loading}
                dataSource={modules}
                size={isMobile ? 'small' : 'middle'}
                scroll={isMobile ? { x: 'max-content' } : undefined}
                pagination={{ pageSize: 20 }}
                expandable={{
                  defaultExpandAllRows: false,
                  expandedRowRender: (record) => {
                    const topicList = record.topics ?? [];
                    if (topicList.length === 0) return <span style={{ color: '#999', paddingLeft: 8 }}>No topics in this module</span>;
                    return (
                      <Table
                        size="small"
                        rowKey="id"
                        dataSource={topicList}
                        scroll={isMobile ? { x: 'max-content' } : undefined}
                        pagination={false}
                        expandable={{
                          expandedRowRender: (topicRow) => {
                            const concepts = topicRow.concepts || [];
                            if (concepts.length === 0) return <Typography.Text type="secondary" style={{ fontSize: 12, paddingLeft: 16 }}>No concepts yet</Typography.Text>;
                            return (
                              <div style={{ paddingLeft: 16 }}>
                                <Typography.Text strong style={{ fontSize: 12, color: '#722ed1' }}><BulbOutlined /> Concepts ({concepts.length})</Typography.Text>
                                {concepts.map(c => (
                                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 8px', marginTop: 4, background: '#faf5ff', borderLeft: '3px solid #722ed1', borderRadius: 4 }}>
                                    <Space>
                                      <BulbOutlined style={{ color: '#722ed1' }} />
                                      <span>{c.order != null ? `${c.order}. ` : ''}{c.name}</span>
                                    </Space>
                                    <Space size={4}>
                                      <Button size="small" type="text" icon={<EditOutlined />} onClick={() => openEditConceptDrawer(c, topicRow)} />
                                      <Popconfirm title="Delete concept?" onConfirm={() => deleteConcept(c)}>
                                        <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                                      </Popconfirm>
                                    </Space>
                                  </div>
                                ))}
                              </div>
                            );
                          },
                          rowExpandable: (topicRow) => (topicRow.concepts || []).length > 0
                        }}
                        columns={[
                          { title: 'Order', dataIndex: 'order', width: 70 },
                          { title: 'Name', dataIndex: 'name' },
                          { title: 'Concepts', width: 90, render: (_, r) => (r.concepts || []).length > 0 ? <Tag color="purple">{(r.concepts || []).length}</Tag> : '—' },
                          { title: 'Level', dataIndex: 'level', render: (v) => v ? <Tag color="blue">{v}</Tag> : '—' },
                          {
                            title: 'Actions',
                            width: 180,
                            render: (_, topicRow) => (
                              <Space size={4}>
                                <Tooltip title="Edit"><Button type="text" icon={<EditOutlined />} size="small" onClick={() => {
                                  setEditing(topicRow);
                                  const courseId = topicRow.courseId ?? (courses.find(c => c.level === topicRow.level)?.id ?? '');
                                  const mod = modules.find(m => m.id === topicRow.moduleId);
                                  form.setFieldsValue({ name: topicRow.name, moduleId: topicRow.moduleId || '', courseId, volumeId: mod?.volumeId || undefined, order: topicRow.order ?? '', losCode: topicRow.losCode || '', commandWord: topicRow.commandWord || '', learningOutcomeStatement: topicRow.learningOutcomeStatement || '' });
                                  setDrawerOpen(true);
                                }} /></Tooltip>
                                <Tooltip title="Add Concept"><Button type="text" size="small" style={{ color: '#722ed1' }} icon={<BulbOutlined />} onClick={() => openConceptDrawer(topicRow)} /></Tooltip>
                                <Tooltip title="Manage"><Button type="text" size="small" icon={<SettingOutlined />} onClick={() => openManage(topicRow)} /></Tooltip>
                                <Tooltip title="Preview"><Button type="text" size="small" icon={<EyeOutlined />} onClick={() => openPreview(topicRow)} /></Tooltip>
                                <Popconfirm title="Delete topic?" onConfirm={() => remove(topicRow)}>
                                  <Tooltip title="Delete"><Button type="text" danger icon={<DeleteOutlined />} size="small" /></Tooltip>
                                </Popconfirm>
                              </Space>
                            )
                          }
                        ]}
                      />
                    );
                  },
                  rowExpandable: () => true
                }}
                columns={[
                  { title: 'Name', dataIndex: 'name' },
                  {
                    title: 'Course',
                    key: 'course',
                    render: (_, record) => {
                      const linked = record.courseId ? courses.find(c => c.id === record.courseId) : null;
                      if (linked) return <Tag key={linked.id} color="blue" style={{ marginBottom: 2 }}>{linked.name}</Tag>;
                      const matching = courses.filter(c => c.level === record.level);
                      if (matching.length === 0) return <span style={{ color: '#999' }}>—</span>;
                      return matching.map(c => <Tag key={c.id} color="blue" style={{ marginBottom: 2 }}>{c.name}</Tag>);
                    }
                  },
                  { title: 'Order', dataIndex: 'order', width: 80 },
                  {
                    title: 'Topics',
                    dataIndex: 'topics',
                    width: 90,
                    render: (arr) => (arr?.length ?? 0)
                  },
                  {
                    title: 'Actions',
                    width: 180,
                    render: (_, record) => (
                      <Space>
                        <Tooltip title="Add Topic"><Button size="small" type="text" icon={<PlusOutlined />} style={{ color: '#06b6d4' }} onClick={() => openAddTopicForModule(record)} /></Tooltip>
                        <Tooltip title="Edit"><Button size="small" type="text" icon={<EditOutlined />} onClick={async () => {
                          setEditingModule(record);
                          // Load volumes for the module's course so the volumeId Select has options
                          if (record.courseId) {
                            setModuleCourseId(record.courseId);
                            try {
                              const volRes = await api.get('/api/cms/volumes', { params: { courseId: record.courseId } });
                              setVolumes(sortByNaturalName(volRes.data.volumes ?? []));
                            } catch { setVolumes([]); }
                          }
                          moduleForm.setFieldsValue({ name: record.name, courseId: record.courseId, volumeId: record.volumeId, order: record.order });
                          setModuleDrawerOpen(true);
                        }} /></Tooltip>
                        <Popconfirm title="Delete module and all its topics?" onConfirm={() => removeModule(record)}>
                          <Tooltip title="Delete"><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                        </Popconfirm>
                      </Space>
                    )
                  }
                ]}
              />
            </Space>
          )
        },
        {
          key: 'topics',
          label: 'Topics',
          children: (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space wrap align="center">
                <span>Course:</span>
                <Select
                  value={filterCourseId || undefined}
                  onChange={(v) => { setFilterCourseId(v ?? ''); setFilterTopicVolumeId(''); setFilterModuleId(''); }}
                  options={[
                    { label: 'All courses', value: '' },
                    ...(courses || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: `${c.name} (${c.level})` }))
                  ]}
                  style={{ minWidth: 220 }}
                  allowClear
                  placeholder="All courses"
                  showSearch
                  optionFilterProp="label"
                />
                <span>Volume:</span>
                <Select
                  value={filterTopicVolumeId || undefined}
                  onChange={(v) => { setFilterTopicVolumeId(v ?? ''); setFilterModuleId(''); }}
                  options={[{ label: 'All volumes', value: '' }, ...topicsTabVolumeOptions]}
                  style={{ minWidth: 200 }}
                  allowClear
                  placeholder="All volumes"
                  showSearch
                  optionFilterProp="label"
                />
                <span>Learning Module:</span>
                <Select
                  value={filterModuleId || undefined}
                  onChange={(v) => setFilterModuleId(v ?? '')}
                  options={(() => {
                    const filteredMods = modules.filter(m => {
                      if (filterTopicVolumeId && m.volumeId !== filterTopicVolumeId) return false;
                      if (!filterCourseId) return true;
                      if (m.courseId) return m.courseId === filterCourseId;
                      const lvl = courses.find(c => c.id === filterCourseId)?.level;
                      return lvl ? m.level === lvl : true;
                    });
                    
                    // Group by volume
                    const grouped = {};
                    const noVol = [];
                    filteredMods.forEach(m => {
                      if (m.volumeId && m.volume) {
                        if (!grouped[m.volumeId]) grouped[m.volumeId] = { volume: m.volume, modules: [] };
                        grouped[m.volumeId].modules.push(m);
                      } else {
                        noVol.push(m);
                      }
                    });
                    
                    // Sort volumes naturally
                    const sortedVolIds = Object.keys(grouped).sort((a, b) => 
                      naturalCompare(grouped[a].volume?.name || '', grouped[b].volume?.name || '')
                    );
                    
                    const opts = [{ label: 'All modules', value: '' }];
                    sortedVolIds.forEach(volId => {
                      const { volume, modules: volMods } = grouped[volId];
                      const sortedMods = volMods.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
                      opts.push({
                        label: volume?.name || 'Unknown Volume',
                        options: sortedMods.map(m => ({ 
                          value: m.id, 
                          label: m.order != null ? `${m.order}. ${m.name}` : m.name 
                        }))
                      });
                    });
                    
                    if (noVol.length > 0) {
                      const sortedNoVol = noVol.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
                      opts.push({
                        label: 'No Volume',
                        options: sortedNoVol.map(m => ({ 
                          value: m.id, 
                          label: m.order != null ? `${m.order}. ${m.name} (${m.level})` : `${m.name} (${m.level})` 
                        }))
                      });
                    }
                    
                    return opts;
                  })()}
                  style={{ minWidth: 200 }}
                  allowClear
                  placeholder="All learning modules"
                  showSearch
                  optionFilterProp="label"
                />
                <Input
                  prefix={<SearchOutlined />}
                  placeholder="Search topic name"
                  value={filterQ}
                  onChange={(e) => setFilterQ(e.target.value)}
                  allowClear
                  style={{ width: 220 }}
                  onPressEnter={() => load()}
                />
                <Button onClick={() => load()}>Apply</Button>
                <Button onClick={() => { setFilterCourseId(''); setFilterTopicVolumeId(''); setFilterModuleId(''); setFilterQ(''); }}>Reset</Button>
              </Space>
              <Table
                rowKey="id"
                loading={loading}
                dataSource={filteredTopics}
                columns={columns}
                pagination={{ pageSize: 20 }}
                expandable={{
                  defaultExpandAllRows: false,
                  expandedRowRender: (record) => {
                    const concepts = record.concepts || [];
                    if (concepts.length === 0) return (
                      <div style={{ paddingLeft: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>No concepts in this topic</Typography.Text>
                        <Button size="small" type="link" icon={<PlusOutlined />} style={{ color: '#722ed1' }} onClick={() => openConceptDrawer(record)}>Add Concept</Button>
                      </div>
                    );
                    return (
                      <div style={{ paddingLeft: 16 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <Typography.Text strong style={{ fontSize: 12, color: '#722ed1' }}><BulbOutlined /> Concepts ({concepts.length})</Typography.Text>
                          <Button size="small" type="link" icon={<PlusOutlined />} style={{ color: '#722ed1' }} onClick={() => openConceptDrawer(record)}>Add Concept</Button>
                        </div>
                        {concepts.map(c => (
                          <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 8px', marginTop: 4, background: '#faf5ff', borderLeft: '3px solid #722ed1', borderRadius: 4 }}>
                            <Space>
                              <BulbOutlined style={{ color: '#722ed1' }} />
                              <span>{c.order != null ? `${c.order}. ` : ''}{c.name}</span>
                            </Space>
                            <Space size={4}>
                              <Tooltip title="Edit"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => {
                                const topic = data.find(t => t.id === record.id) || record;
                                openEditConceptDrawer(c, topic);
                              }} /></Tooltip>
                              <Popconfirm title="Delete concept?" onConfirm={() => deleteConcept(c)}>
                                <Tooltip title="Delete"><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                              </Popconfirm>
                            </Space>
                          </div>
                        ))}
                      </div>
                    );
                  },
                  rowExpandable: () => true
                }}
              />
            </Space>
          )
        },
        {
          key: 'concepts',
          label: 'Concepts',
          children: (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space wrap align="center">
                <span>Course:</span>
                <Select
                  value={filterConceptCourseId || undefined}
                  onChange={(v) => { setFilterConceptCourseId(v ?? ''); setFilterConceptVolumeId(''); setFilterConceptModuleId(''); setFilterConceptTopicId(''); }}
                  placeholder="All courses"
                  allowClear
                  style={{ minWidth: 220 }}
                  options={[
                    { label: 'All courses', value: '' },
                    ...(courses || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: `${c.name} (${c.level})` }))
                  ]}
                  showSearch
                  optionFilterProp="label"
                />
                <span>Volume:</span>
                <Select
                  value={filterConceptVolumeId || undefined}
                  onChange={(v) => { setFilterConceptVolumeId(v ?? ''); setFilterConceptModuleId(''); setFilterConceptTopicId(''); }}
                  options={[{ label: 'All volumes', value: '' }, ...conceptsTabVolumeOptions]}
                  style={{ minWidth: 200 }}
                  allowClear
                  placeholder="All volumes"
                  showSearch
                  optionFilterProp="label"
                />
                <span>Learning Module:</span>
                <Select
                  value={filterConceptModuleId || undefined}
                  onChange={(v) => { setFilterConceptModuleId(v ?? ''); setFilterConceptTopicId(''); }}
                  placeholder="All modules"
                  allowClear
                  style={{ minWidth: 200 }}
                  options={(() => {
                    let filteredMods = modules || [];
                    if (filterConceptVolumeId) filteredMods = filteredMods.filter(m => m.volumeId === filterConceptVolumeId);
                    if (filterConceptCourseId) filteredMods = filteredMods.filter(m => m.courseId === filterConceptCourseId);
                    return [
                      { label: 'All modules', value: '' },
                      ...filteredMods.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).map(m => ({ value: m.id, label: m.order != null ? `${m.order}. ${m.name}` : m.name }))
                    ];
                  })()}
                  showSearch
                  optionFilterProp="label"
                />
                <span>Topic:</span>
                <Select
                  value={filterConceptTopicId || undefined}
                  onChange={(v) => setFilterConceptTopicId(v ?? '')}
                  placeholder="All topics"
                  allowClear
                  style={{ minWidth: 200 }}
                  options={(() => {
                    let filteredTopics = data || [];
                    if (filterConceptCourseId) filteredTopics = filteredTopics.filter(t => t.courseId === filterConceptCourseId);
                    if (filterConceptModuleId) filteredTopics = filteredTopics.filter(t => t.moduleId === filterConceptModuleId);
                    return [
                      { label: 'All topics', value: '' },
                      ...filteredTopics.map(t => ({ value: t.id, label: t.name }))
                    ];
                  })()}
                  showSearch
                  optionFilterProp="label"
                />
                <Input
                  prefix={<SearchOutlined />}
                  placeholder="Search concept name"
                  value={filterConceptQ}
                  onChange={(e) => setFilterConceptQ(e.target.value)}
                  allowClear
                  style={{ width: 220 }}
                  onPressEnter={() => loadConcepts()}
                />
                <Button onClick={() => loadConcepts()}>Apply</Button>
                <Button onClick={() => { setFilterConceptCourseId(''); setFilterConceptVolumeId(''); setFilterConceptModuleId(''); setFilterConceptTopicId(''); setFilterConceptQ(''); }}>Reset</Button>
              </Space>
              <Table
                rowKey="id"
                loading={conceptsLoading}
                dataSource={filteredConcepts}
                pagination={{ pageSize: 20 }}
                columns={[
                  { title: 'Order', dataIndex: 'order', width: 70, render: (v) => v ?? '—' },
                  {
                    title: 'Learning Module',
                    width: 160,
                    render: (_, r) => {
                      const mod = r.topic?.module;
                      return mod ? <Tag color="default">{mod.name}</Tag> : '—';
                    }
                  },
                  {
                    title: 'Topic Name',
                    width: 160,
                    render: (_, r) => r.topic?.name || '—'
                  },
                  { title: 'Concept Name', dataIndex: 'name' },
                  {
                    title: 'Course',
                    width: 140,
                    render: (_, r) => {
                      const course = r.topic?.course;
                      return course ? <Tag color="blue">{course.name}</Tag> : '—';
                    }
                  },
                  {
                    title: 'Actions',
                    width: 100,
                    render: (_, record) => (
                      <Space size={4}>
                        <Tooltip title="Edit"><Button type="text" icon={<EditOutlined />} size="small" onClick={() => {
                          const topic = record.topic ? { id: record.topic.id, name: record.topic.name } : null;
                          if (topic) openEditConceptDrawer(record, topic);
                        }} /></Tooltip>
                        <Popconfirm title="Delete concept?" onConfirm={() => deleteConcept(record)}>
                          <Tooltip title="Delete"><Button type="text" danger icon={<DeleteOutlined />} size="small" /></Tooltip>
                        </Popconfirm>
                      </Space>
                    )
                  }
                ]}
              />
            </Space>
          )
        }
      ]} />

      <Drawer
        title={editingModule ? 'Edit Learning Module' : 'Create Learning Module'}
        open={moduleDrawerOpen}
        onClose={() => setModuleDrawerOpen(false)}
        width={400}
        destroyOnClose
        className="modern-drawer"
      >
        <Form layout="vertical" form={moduleForm} onFinish={submitModule} initialValues={{ level: 'LEVEL1' }}>
          <Form.Item name="name" label="Learning Module Name/Description" rules={[{ required: true }]}>
            <Input placeholder="e.g. Module 1: Ethics" />
          </Form.Item>
          <Form.Item name="courseId" label="Course" rules={[{ required: true, message: 'Select a course' }]}>
            <Select
              placeholder="Select a course"
              options={(courses || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: `${c.name} (${c.level})` }))}
              showSearch
              optionFilterProp="label"
														onChange={async (v) => {
															setModuleCourseId(v ?? '');
															moduleForm.setFieldsValue({ volumeId: undefined });
															try {
																const volRes = await api.get('/api/cms/volumes', { params: v ? { courseId: v } : {} });
																const volList = sortByNaturalName(volRes.data.volumes ?? []);
																setVolumes(volList);
															} catch {
																setVolumes([]);
															}
														}}
            />
          </Form.Item>
          <Form.Item name="volumeId" label="Topic" rules={[{ required: true, message: 'Select a topic' }]}>
            <Select
              placeholder="Select a topic"
              options={(volumes || []).map(v => ({ value: v.id, label: v.description ? `${v.description} (${v.name})` : v.name }))}
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item name="level" label="Level" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="order" label="Order">
            <Input type="number" min={0} placeholder="Display order" />
          </Form.Item>
          <Space>
            <Button onClick={() => setModuleDrawerOpen(false)} style={{ borderRadius: 8 }}>Cancel</Button>
            <Button type="primary" htmlType="submit" style={{ background: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)', border: 'none', borderRadius: 8 }}>{editingModule ? 'Update' : 'Create'}</Button>
          </Space>
        </Form>
      </Drawer>

      <Drawer
        title={editing ? `Edit Topic · ${editing.name}` : 'New Topic'}
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setTopicStep(0); setEditing(null); }}
        width={860}
        destroyOnClose={false}
        className="modern-drawer"
      >
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Steps size="small" current={topicStep} items={[{ title: 'Details' }, { title: 'Learning Materials' }]} />
          <Form layout="vertical" form={form} onFinish={submit} initialValues={{ courseId: '', moduleId: '' }}>
            {topicStep === 0 && (
              <>
                <Form.Item name="name" label="Topic Name" rules={[{ required: true }]}>
                  <Input placeholder="e.g. Ethics and Professional Standards" />
                </Form.Item>
                <Form.Item name="courseId" label="Course" rules={[{ required: true, message: 'Select a course' }]}>
                  <Select
                    placeholder="Select a course (topic level = course level)"
                    options={(courses || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: `${c.name} (${c.level})` }))}
                    showSearch
                    optionFilterProp="label"
                    onChange={() => {
                      form.setFieldsValue({ volumeId: undefined, moduleId: undefined });
                    }}
                  />
                </Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, curr) => prev.courseId !== curr.courseId}>
                  {({ getFieldValue }) => {
                    const courseId = getFieldValue('courseId');
                    const course = courses.find(c => c.id === courseId);
                    const filteredModules = courseId
                      ? modules.filter(m => (m.courseId ? m.courseId === courseId : (course ? m.level === course.level : true)))
                      : modules;
                    // Derive unique volumes from filtered modules
                    const volumeMap = new Map();
                    filteredModules.forEach(m => {
                      if (m.volumeId && m.volume && !volumeMap.has(m.volumeId)) {
                        volumeMap.set(m.volumeId, m.volume);
                      }
                    });
                    const volumeOpts = sortByNaturalName(Array.from(volumeMap.values())).map(v => ({
                      value: v.id,
                      label: v.description ? `${v.name} - ${v.description}` : v.name
                    }));
                    return (
                      <Form.Item name="volumeId" label="Volume">
                        <Select
                          placeholder="Select a volume"
                          options={volumeOpts}
                          showSearch
                          optionFilterProp="label"
                          allowClear
                          disabled={!courseId || volumeOpts.length === 0}
                          onChange={() => {
                            form.setFieldsValue({ moduleId: undefined });
                          }}
                        />
                      </Form.Item>
                    );
                  }}
                </Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, curr) => prev.courseId !== curr.courseId || prev.volumeId !== curr.volumeId}>
                  {({ getFieldValue }) => {
                    const courseId = getFieldValue('courseId');
                    const volumeId = getFieldValue('volumeId');
                    const course = courses.find(c => c.id === courseId);
                    let filteredModules = courseId
                      ? modules.filter(m => (m.courseId ? m.courseId === courseId : (course ? m.level === course.level : true)))
                      : modules;
                    if (volumeId) {
                      filteredModules = filteredModules.filter(m => m.volumeId === volumeId);
                    }
                    const sortedModules = filteredModules.slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
                    const moduleOpts = sortedModules.map(m => ({
                      value: m.id,
                      label: m.order != null ? `${m.order}. ${m.name}` : m.name
                    }));
                    return (
                      <Form.Item name="moduleId" label="Learning Module" rules={[{ required: true, message: 'Select a learning module' }]}>
                        <Select
                          placeholder="Select a learning module"
                          options={moduleOpts}
                          showSearch
                          optionFilterProp="label"
                          disabled={moduleOpts.length === 0}
                        />
                      </Form.Item>
                    );
                  }}
                </Form.Item>
                <Form.Item name="order" label="Order" tooltip="Auto-populated based on existing topics in the same module">
                  <Input type="number" min={1} placeholder="Display order" />
                </Form.Item>
                <Form.Item name="losCode" label="LOS Code" tooltip="e.g. LOS 1.a">
                  <Input placeholder="e.g. LOS 1.a" />
                </Form.Item>
                <Form.Item name="commandWord" label="Command Word" tooltip="e.g. describe, calculate, evaluate">
                  <Input placeholder="e.g. describe" />
                </Form.Item>
                <Form.Item name="learningOutcomeStatement" label="Learning Outcome Statement">
                  <Input.TextArea rows={3} placeholder="Enter the full learning outcome statement" />
                </Form.Item>
                <Space>
                  <Button onClick={() => { setDrawerOpen(false); setTopicStep(0); setEditing(null); }}>Cancel</Button>
                  <Button type="primary" loading={savingTopic} htmlType="submit">{editing ? 'Save & Continue' : 'Create & Continue'}</Button>
                </Space>
              </>
            )}
          </Form>
          {topicStep === 1 && editing && (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Typography.Title level={5} style={{ margin: 0 }}>Learning Materials</Typography.Title>
              <Space style={{ marginBottom: 12 }}>
                <Button type="primary" onClick={() => { materialForm.resetFields(); setMaterialEditing(null); setMaterialModalOpen(true); }}>New Material</Button>
              </Space>
              <Table
                rowKey="id"
                loading={materialsLoading}
                dataSource={materials}
                columns={materialsColumns}
                size={isMobile ? 'small' : 'middle'}
                scroll={isMobile ? { x: 'max-content' } : undefined}
                pagination={false}
              />
              <Space>
                <Button onClick={() => setTopicStep(0)}>Back</Button>
                <Button type="primary" onClick={() => { setDrawerOpen(false); setTopicStep(0); setEditing(null); }}>Done</Button>
              </Space>
            </Space>
          )}
        </Space>
      </Drawer>

      <Drawer
        title={editing ? `Manage: ${editing.name}` : 'Manage Topic'}
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        width={840}
        destroyOnClose
        className="modern-drawer"
      >
        <Tabs
          defaultActiveKey="materials"
          items={[
            {
              key: 'materials',
              label: 'Learning Materials',
              children: (
                <>
                  <Space style={{ marginBottom: 12 }}>
                    <Button type="primary" onClick={() => { materialForm.resetFields(); setMaterialModalOpen(true); }}>New Material</Button>
                  </Space>
                  <Table rowKey="id" dataSource={materials} columns={materialsColumns} pagination={false} />
                </>
              )
            },
            {
              key: 'exams',
              label: 'Exams (Builder)',
              children: (
                <div>
                  Build topic-specific exams in the Exam Builder (filter by level). Go to Testing → Exam Builder.
                </div>
              )
            }
          ]}
        />
      </Drawer>

      {/* Concept Drawer */}
      <Drawer
        title={selectedConcept ? `Edit Concept · ${selectedConcept.name}` : 'Add New Concept'}
        open={conceptDrawerOpen}
        onClose={() => setConceptDrawerOpen(false)}
        width={860}
        destroyOnClose={false}
        className="modern-drawer"
      >
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Steps size="small" current={conceptStep} items={[{ title: 'Concept Details' }, { title: 'Learning Materials' }]} />
          {conceptStep === 0 && (
            <Form layout="vertical" form={conceptForm} onFinish={saveConceptForm}>
              <Form.Item name="topicId" hidden><Input /></Form.Item>
              <Form.Item name="topicName" label="Related Topic">
                <Input disabled />
              </Form.Item>
              <Form.Item name="name" label="Concept Name" rules={[{ required: true, min: 2 }]}>
                <Input placeholder="Enter concept name" />
              </Form.Item>
              <Form.Item name="order" label="Order" tooltip="Order within this topic">
                <Input type="number" min={1} placeholder="Display order" />
              </Form.Item>
              <Form.Item name="losCode" label="LOS Code">
                <Input placeholder="e.g. 1.A.1" />
              </Form.Item>
              <Form.Item name="commandWord" label="Command Word">
                <Input placeholder="e.g. Describe, Calculate, Explain" />
              </Form.Item>
              <Form.Item name="learningOutcomeStatement" label="Learning Outcome Statement">
                <Input.TextArea rows={2} placeholder="e.g. Candidates should be able to..." />
              </Form.Item>
              <Space>
                <Button onClick={() => setConceptDrawerOpen(false)}>Cancel</Button>
                <Button type="primary" loading={savingConcept} htmlType="submit">
                  {selectedConcept ? 'Save & Continue' : 'Create & Continue'}
                </Button>
              </Space>
            </Form>
          )}
          {conceptStep === 1 && selectedConcept && (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Typography.Title level={5} style={{ margin: 0 }}>
                <BulbOutlined style={{ color: '#722ed1', marginRight: 8 }} />
                Learning Materials for: {selectedConcept.name}
              </Typography.Title>
              <Form layout="vertical" form={conceptMaterialForm} onFinish={saveConceptMaterial}>
                <Form.Item name="kind" label="Type" rules={[{ required: true }]}>
                  <Select options={[
                    { value: 'LINK', label: 'Link' },
                    { value: 'PDF', label: 'PDF' },
                    { value: 'VIDEO', label: 'Video' },
                    { value: 'IMAGE', label: 'Image' },
                    { value: 'HTML', label: 'HTML Content' }
                  ]} />
                </Form.Item>
                <Form.Item name="title" label="Title" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
                <Form.Item noStyle shouldUpdate>
                  {({ getFieldValue, setFieldsValue }) => {
                    const kind = getFieldValue('kind');
                    const doUpload = async ({ file, onSuccess, onError }) => {
                      try {
                        const fd = new FormData();
                        fd.append('file', file);
                        const { data: upData } = await api.post('/api/cms/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                        setFieldsValue({ url: upData.url });
                        onSuccess?.(upData, file);
                      } catch (e) { onError?.(e); }
                    };
                    return (
                      <>
                        {(kind === 'LINK' || kind === 'PDF' || kind === 'VIDEO' || kind === 'IMAGE') && (
                          <>
                            <Form.Item name="url" label="URL" rules={[{ required: true }]}>
                              <Input placeholder="https://..." />
                            </Form.Item>
                            <Upload customRequest={doUpload} showUploadList={false}>
                              <Button icon={<UploadOutlined />}>Upload File</Button>
                            </Upload>
                          </>
                        )}
                        {kind === 'HTML' && (
                          <Form.Item name="contentHtml" label="HTML Content" rules={[{ required: true }]}>
                            <Input.TextArea rows={6} placeholder="Enter HTML content" />
                          </Form.Item>
                        )}
                      </>
                    );
                  }}
                </Form.Item>
                <Space style={{ marginTop: 12 }}>
                  <Button onClick={() => conceptMaterialForm.resetFields()}>Reset</Button>
                  <Button type="primary" loading={savingConceptMaterial} htmlType="submit">Add Material</Button>
                </Space>
              </Form>
              <Table
                rowKey="id"
                size="small"
                loading={conceptMaterialsLoading || savingConceptMaterial}
                dataSource={conceptMaterials}
                columns={[
                  { title: 'Title', dataIndex: 'title' },
                  { title: 'Kind', dataIndex: 'kind' },
                  { title: 'URL', dataIndex: 'url', render: (v) => v ? <a href={asUrl(v)} target="_blank" rel="noreferrer">{v}</a> : '-' },
                  { title: 'Actions', render: (_, row) => (
                    <Popconfirm title="Delete material?" onConfirm={async () => {
                      await api.delete(`/api/cms/materials/${row.id}`);
                      await loadConceptMaterials(selectedConcept.id);
                      message.success('Material deleted');
                    }}>
                      <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
                    </Popconfirm>
                  )}
                ]}
                pagination={false}
              />
              <Space>
                <Button onClick={() => setConceptStep(0)}>Back</Button>
                <Button type="primary" onClick={() => setConceptDrawerOpen(false)}>Done</Button>
              </Space>
            </Space>
          )}
        </Space>
      </Drawer>

      {/* Exam / Quiz View Drawer */}
      <Drawer
        title={examViewExam ? (examViewExam.type === 'QUIZ' ? 'Quiz Preview' : 'Exam Preview') : 'Exam Preview'}
        open={examViewOpen}
        width={820}
        onClose={() => setExamViewOpen(false)}
        className="modern-drawer"
      >
        {examViewLoading ? (
          <Typography.Text>Loading...</Typography.Text>
        ) : (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {examViewExam && (
              <Descriptions bordered size="small" column={2}>
                <Descriptions.Item label="Name" span={2}>{examViewExam.name}</Descriptions.Item>
                <Descriptions.Item label="Type">{examViewExam.type || (examViewExam.name?.toLowerCase().includes('quiz') ? 'QUIZ' : 'COURSE')}</Descriptions.Item>
                <Descriptions.Item label="Level">{examViewExam.level}</Descriptions.Item>
                <Descriptions.Item label="Time Limit (min)">{examViewExam.timeLimitMinutes}</Descriptions.Item>
                <Descriptions.Item label="Active">{examViewExam.active ? 'Yes' : 'No'}</Descriptions.Item>
              </Descriptions>
            )}
            <Divider />
            {(examViewQuestions || []).map((q, idx) => (
              <Card key={q.id} size="small" bordered>
                <Space direction="vertical" style={{ width: '100%' }}>
                  <Typography.Text strong>{`Q${idx + 1}. ${q.stem}`}</Typography.Text>
                  {q.type === 'MCQ' || q.type === 'VIGNETTE_MCQ' ? (
                    <Radio.Group
                      value={(q.options || []).find(o => o.isCorrect)?.id}
                      style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                      disabled
                    >
                      {(q.options || []).map(o => (
                        <Radio key={o.id} value={o.id}>{o.text}</Radio>
                      ))}
                    </Radio.Group>
                  ) : (
                    <Typography.Text type="secondary">Constructed Response (no choices)</Typography.Text>
                  )}
                </Space>
              </Card>
            ))}
          </Space>
        )}
      </Drawer>

      <Modal
        title="Learning Material"
        open={materialModalOpen}
        onCancel={() => setMaterialModalOpen(false)}
        onOk={() => materialForm.submit()}
        className="modern-modal"
        okButtonProps={{ style: { background: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)', border: 'none', borderRadius: 8 } }}
        cancelButtonProps={{ style: { borderRadius: 8 } }}
      >
        <Form layout="vertical" form={materialForm} onFinish={saveMaterial}>
          <Form.Item name="id" hidden><Input /></Form.Item>
          <Form.Item name="kind" label="Type" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'LINK', label: 'Link' },
                { value: 'PDF', label: 'PDF' },
                { value: 'VIDEO', label: 'Video' },
                { value: 'IMAGE', label: 'Image' },
                { value: 'HTML', label: 'HTML Content' }
              ]}
            />
          </Form.Item>
          <Form.Item name="title" label="Title" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item noStyle shouldUpdate>
            {({ getFieldValue, setFieldsValue }) => {
              const kind = getFieldValue('kind');
              const doUpload = async ({ file, onSuccess, onError }) => {
                try {
                  setUploading(true);
                  setUploadPct(0);
                  const fd = new FormData();
                  fd.append('file', file);
                  const { data } = await api.post('/api/cms/upload', fd, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                    onUploadProgress: (e) => {
                      if (e.total) {
                        const pct = Math.round((e.loaded * 100) / e.total);
                        setUploadPct(pct);
                      } else {
                        setUploadPct(p => (p < 95 ? p + 5 : p));
                      }
                    }
                  });
                  setFieldsValue({ url: data.url });
                  // Try auto-detect duration for videos to prefill estimatedMinutes
                  try {
                    const currentKind = getFieldValue('kind');
                    if (currentKind === 'VIDEO' && data.url && typeof document !== 'undefined') {
                      const videoEl = document.createElement('video');
                      videoEl.style.position = 'fixed';
                      videoEl.style.left = '-9999px';
                      videoEl.src = data.url;
                      const onMeta = () => {
                        const dur = Math.max(1, Math.ceil((videoEl.duration || 0) / 60));
                        if (Number.isFinite(dur) && dur > 0) {
                          setFieldsValue({ estimatedMinutes: dur });
                        }
                        cleanup();
                      };
                      const onErr = () => cleanup();
                      const cleanup = () => {
                        try {
                          videoEl.removeEventListener('loadedmetadata', onMeta);
                          videoEl.removeEventListener('error', onErr);
                          videoEl.pause?.();
                          videoEl.src = '';
                        } catch {}
                      };
                      videoEl.addEventListener('loadedmetadata', onMeta);
                      videoEl.addEventListener('error', onErr);
                      // Kick off loading
                      videoEl.load?.();
                    }
                  } catch {}
                  onSuccess?.(data, file);
                  message.success('File uploaded');
                } catch (e) {
                  onError?.(e);
                  message.error('Upload failed');
                } finally {
                  setUploading(false);
                  setUploadPct(0);
                }
              };
              return (
                <>
                  {(kind === 'LINK' || kind === 'PDF' || kind === 'VIDEO' || kind === 'IMAGE') && (
                    <>
                      <Form.Item name="url" label="URL" rules={[{ required: true }]}>
                        <Input placeholder="https://..." />
                      </Form.Item>
                      <Upload customRequest={doUpload} showUploadList={false} disabled={uploading}>
                        <Button icon={<UploadOutlined />} loading={uploading}>
                          {uploading ? `Uploading ${uploadPct}%` : 'Upload File'}
                        </Button>
                      </Upload>
                      <Form.Item
                        name="estimatedMinutes"
                        label="Estimated time (minutes)"
                        tooltip="Used to calculate topic total time and progress. Auto-filled for videos where possible."
                        rules={[{ required: kind !== 'HTML', message: 'Please estimate minutes (or provide TEXT content).' }]}
                      >
                        <Input type="number" min={1} placeholder="e.g. 5" />
                      </Form.Item>
                    </>
                  )}
                  {kind === 'HTML' && (
                    <Form.Item name="contentHtml" label="TEXT Content" rules={[{ required: true }]}>
                      <Input.TextArea rows={6} placeholder="<p>Content...</p>" />
                    </Form.Item>
                  )}
                </>
              );
            }}
          </Form.Item>
        </Form>
      </Modal>
    </Card>
    </div>
  );
}
