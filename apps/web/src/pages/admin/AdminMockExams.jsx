import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Card, Button, Typography, Table, Tag, Modal, Form, Input, Select, DatePicker,
  Space, message, Empty, Popconfirm, Row, Col, Radio
} from 'antd';
import {
  PlusOutlined, DeleteOutlined, CalendarOutlined, TeamOutlined,
  ClockCircleOutlined, CheckCircleOutlined, SyncOutlined, ExclamationCircleOutlined,
  ReloadOutlined, EyeOutlined, StopOutlined, ScheduleOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { DAYJS_DATE_TIME_FORMAT, formatDateTime } from '../../lib/dateFormat';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const MASTER_STATUS = {
  SCHEDULED: { label: 'Scheduled', color: '#102540', bg: '#eef2f7', icon: <CalendarOutlined /> },
  PENDING: { label: 'Pending', color: '#9a7400', bg: '#fffbeb', icon: <ClockCircleOutlined /> },
  IN_PROGRESS: { label: 'In Progress', color: '#1d4ed8', bg: '#eff6ff', icon: <SyncOutlined spin /> },
  COMPLETED: { label: 'Completed', color: '#15803d', bg: '#f0fdf4', icon: <CheckCircleOutlined /> },
  CLOSED: { label: 'Closed', color: '#475569', bg: '#f1f5f9', icon: <StopOutlined /> },
  CANCELLED: { label: 'Cancelled', color: '#b91c1c', bg: '#fef2f2', icon: <ExclamationCircleOutlined /> },
  EXPIRED: { label: 'Expired', color: '#9a3412', bg: '#fff7ed', icon: <ExclamationCircleOutlined /> }
};

const SUMMARY_CARDS = [
  { key: 'all', title: 'Total Scheduled', summaryKey: 'total', accent: '#102540', icon: <CalendarOutlined /> },
  { key: 'SCHEDULED', title: 'Scheduled', summaryKey: 'scheduled', accent: '#102540', icon: <ScheduleOutlined /> },
  { key: 'PENDING', title: 'Pending', summaryKey: 'pending', accent: '#d4a72c', icon: <ClockCircleOutlined /> },
  { key: 'IN_PROGRESS', title: 'In Progress', summaryKey: 'inProgress', accent: '#1d4ed8', icon: <SyncOutlined /> },
  { key: 'COMPLETED', title: 'Completed', summaryKey: 'completed', accent: '#15803d', icon: <CheckCircleOutlined /> },
  { key: 'closed', title: 'Closed / Cancelled', summaryKey: 'closed', accent: '#475569', icon: <StopOutlined /> }
];

function statusTag(status) {
  const config = MASTER_STATUS[status] || MASTER_STATUS.PENDING;
  return (
    <Tag
      style={{
        color: config.color,
        background: config.bg,
        borderColor: `${config.accent || config.color}55`,
        fontWeight: 600,
        borderRadius: 999
      }}
      icon={config.icon}
    >
      {config.label}
    </Tag>
  );
}

export default function AdminMockExams() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState([]);
  const [summary, setSummary] = useState({ total: 0, scheduled: 0, pending: 0, inProgress: 0, completed: 0, closed: 0 });
  const [courses, setCourses] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [filterCourse, setFilterCourse] = useState(null);
  const [filterStatus, setFilterStatus] = useState('all');
  const [studentMode, setStudentMode] = useState('all');
  const [form] = Form.useForm();
  const selectedCourseId = Form.useWatch('courseId', form);

  const selectedCourse = useMemo(() => courses.find(c => c.id === selectedCourseId), [courses, selectedCourseId]);
  const selectedLevel = selectedCourse?.level;

  const studentsAtLevel = useMemo(() => {
    if (!selectedLevel) return students;
    return students.filter(s => s.level === selectedLevel);
  }, [students, selectedLevel]);

  const fetchScheduled = useCallback(async () => {
    setLoading(true);
    try {
      const params = filterCourse ? `?courseId=${filterCourse}` : '';
      const { data } = await api.get(`/api/exams/mock/scheduled/exams${params}`);
      setSchedules(Array.isArray(data?.schedules) ? data.schedules : []);
      setSummary(data?.summary || { total: 0, scheduled: 0, pending: 0, inProgress: 0, completed: 0, closed: 0 });
    } catch (err) {
      message.error('Failed to load scheduled mock exams');
    } finally {
      setLoading(false);
    }
  }, [filterCourse]);

  const fetchCourses = useCallback(async () => {
    try {
      const { data } = await api.get('/api/cms/courses');
      setCourses(data.courses || data || []);
    } catch { /* ignore */ }
  }, []);

  const fetchStudents = useCallback(async () => {
    try {
      const { data } = await api.get('/api/users?role=STUDENT&take=100');
      setStudents(data.users || data || []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchCourses(); fetchStudents(); }, [fetchCourses, fetchStudents]);
  useEffect(() => { fetchScheduled(); }, [fetchScheduled]);

  const handleCreate = async (values) => {
    const resolvedStudentIds = studentMode === 'all'
      ? studentsAtLevel.map(s => s.id)
      : values.studentIds;

    if (!resolvedStudentIds || resolvedStudentIds.length === 0) {
      message.warning(studentMode === 'all' ? 'No active students found at this level' : 'Please select at least one student');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        courseId: values.courseId,
        studentIds: resolvedStudentIds,
        title: values.title,
      };
      if (values.dateRange?.[0]) payload.availableFrom = values.dateRange[0].toISOString();
      if (values.dateRange?.[1]) payload.availableUntil = values.dateRange[1].toISOString();

      const { data } = await api.post('/api/exams/mock/schedule', payload);
      message.success(`Scheduled for ${data.created} student(s)${data.skipped ? ` (${data.skipped} skipped)` : ''}`);
      setModalOpen(false);
      form.resetFields();
      setStudentMode('all');
      setFilterStatus('all');
      fetchScheduled();
    } catch (err) {
      message.error(err?.response?.data?.error || 'Failed to schedule mock exam');
    } finally {
      setCreating(false);
    }
  };

  const handleMasterAction = async (schedule, action) => {
    try {
      const endpoint = action === 'close' ? 'close' : 'cancel';
      const { data } = await api.post(`/api/exams/mock/scheduled/exams/${schedule.id}/${endpoint}`);
      const affected = data?.affectedAssignments ?? 0;
      message.success(
        action === 'close'
          ? `Master examination closed${data?.changed ? ` (${affected} student assignment${affected === 1 ? '' : 's'} affected)` : ''}`
          : `Master examination cancelled${data?.changed ? ` (${affected} student assignment${affected === 1 ? '' : 's'} affected)` : ''}`
      );
      fetchScheduled();
    } catch (err) {
      message.error(err?.response?.data?.error || `Failed to ${action} scheduled examination`);
    }
  };

  const filteredSchedules = useMemo(() => {
    return schedules.filter(schedule => {
      if (filterStatus === 'all') return true;
      if (filterStatus === 'closed') return ['CLOSED', 'CANCELLED', 'EXPIRED'].includes(schedule.lifecycleStatus);
      return schedule.lifecycleStatus === filterStatus;
    });
  }, [schedules, filterStatus]);

  const columns = [
    {
      title: 'Examination',
      dataIndex: 'title',
      key: 'title',
      render: (title, record) => (
        <div>
          <Text strong style={{ color: '#102540' }}>{title || 'Untitled Scheduled Mock'}</Text>
          <div><Text type="secondary" className="text-xs">{record.course?.name || 'Course'} · {record.scheduledBy?.email || 'Administrator'}</Text></div>
        </div>
      ),
      ellipsis: true,
    },
    {
      title: 'Course',
      key: 'course',
      render: (_, record) => <Tag color="blue">{record.course?.name}</Tag>,
      filters: courses.map(c => ({ text: c.name, value: c.id })),
      onFilter: (value, record) => record.courseId === value,
    },
    {
      title: 'Status',
      dataIndex: 'lifecycleStatus',
      key: 'status',
      render: statusTag,
    },
    {
      title: 'Students',
      key: 'students',
      render: (_, record) => {
        const counts = record.assignmentStatusCounts || {};
        return (
          <div>
            <Text strong>{record.studentCount || 0}</Text> assigned
            <div className="text-xs text-slate-500">
              {counts.completed || 0} completed · {counts.inProgress || 0} in progress · {(counts.expired || 0) + (counts.cancelled || 0) + (counts.closed || 0)} closed
            </div>
          </div>
        );
      },
    },
    {
      title: 'Availability',
      key: 'available',
      render: (_, record) => {
        if (!record.availableFrom && !record.availableUntil) return <Text type="secondary">Anytime</Text>;
        return (
          <div className="text-xs">
            {record.availableFrom && <div>From: {formatDateTime(record.availableFrom)}</div>}
            {record.availableUntil && <div>Until: {formatDateTime(record.availableUntil)}</div>}
          </div>
        );
      },
    },
    {
      title: 'Questions',
      key: 'questions',
      render: (_, record) => <Text>{record.questionCount || 0} Qs</Text>,
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'created',
      render: (value) => <Text type="secondary" className="text-xs">{formatDateTime(value)}</Text>,
      sorter: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      defaultSortOrder: 'descend',
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 250,
      render: (_, record) => {
        const terminal = ['CLOSED', 'CANCELLED', 'EXPIRED'].includes(record.lifecycleStatus);
        const counts = record.assignmentStatusCounts || {};
        const finished = (counts.completed || 0) + (counts.cancelled || 0) + (counts.expired || 0) + (counts.closed || 0);
        const affectedCount = Math.max(0, (record.studentCount || 0) - finished);
        return (
          <Space size={4} wrap>
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => navigate(`/admin/mock-exams/${record.id}`)}
            >
              Details
            </Button>
            {!terminal && (
              <Popconfirm
                title="Close master examination?"
                description={`This will close ${affectedCount} affected student assignment${affectedCount === 1 ? '' : 's'} and finalize their active attempts.`}
                okText="Close Master"
                cancelText="Keep Open"
                onConfirm={() => handleMasterAction(record, 'close')}
              >
                <Button type="link" size="small" icon={<StopOutlined />}>Close</Button>
              </Popconfirm>
            )}
            {!terminal && (
              <Popconfirm
                title="Cancel master examination?"
                description={`This will cancel ${affectedCount} affected student assignment${affectedCount === 1 ? '' : 's'} and release their active-exam locks.`}
                okText="Cancel Master"
                okButtonProps={{ danger: true }}
                cancelText="Keep"
                onConfirm={() => handleMasterAction(record, 'cancel')}
              >
                <Button type="link" danger size="small" icon={<DeleteOutlined />}>Cancel</Button>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  const selectedCard = SUMMARY_CARDS.find(card => card.key === filterStatus) || SUMMARY_CARDS[0];

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <Title level={3} className="!mb-1" style={{ color: '#102540' }}>Scheduled Mock Exams</Title>
          <Text type="secondary">Create, monitor and manage Milven scheduled mock examinations for students</Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={fetchScheduled} loading={loading}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)} style={{ background: '#102540', borderColor: '#102540' }}>
            Schedule Mock Exam
          </Button>
        </Space>
      </div>

      <Row gutter={[12, 12]} className="mb-5">
        {SUMMARY_CARDS.map(card => {
          const active = filterStatus === card.key;
          return (
            <Col xs={12} sm={8} lg={4} key={card.key}>
              <button
                type="button"
                onClick={() => setFilterStatus(card.key)}
                aria-pressed={active}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderRadius: 12,
                  padding: '12px 14px',
                  background: active ? '#102540' : '#ffffff',
                  color: active ? '#ffffff' : '#102540',
                  border: active ? '1px solid #d4a72c' : '1px solid #e2e8f0',
                  borderTop: `3px solid ${active ? '#d4a72c' : card.accent}`,
                  boxShadow: active ? '0 8px 20px rgba(16,37,64,0.18)' : '0 1px 3px rgba(16,37,64,0.06)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, opacity: active ? 0.92 : 0.72 }}>{card.title}</span>
                  <span style={{ color: active ? '#d4a72c' : card.accent }}>{card.icon}</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.2, marginTop: 6 }}>
                  {summary[card.summaryKey] ?? 0}
                </div>
              </button>
            </Col>
          );
        })}
      </Row>

      <Card className="modern-card" style={{ borderTop: '3px solid #102540' }}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Space wrap>
            <Select
              allowClear
              placeholder="Filter by course"
              style={{ width: 240 }}
              value={filterCourse}
              onChange={setFilterCourse}
              options={courses.map(c => ({ label: c.name, value: c.id }))}
            />
            <Tag style={{ background: '#fffbeb', color: '#9a7400', borderColor: '#f1d58a', borderRadius: 999, fontWeight: 600 }}>
              Filter: {selectedCard.title} ({filteredSchedules.length})
            </Tag>
            {filterStatus !== 'all' && (
              <Button size="small" onClick={() => setFilterStatus('all')}>Clear status filter</Button>
            )}
          </Space>
          <Text type="secondary" className="text-xs">Click a summary card to filter scheduled examinations</Text>
        </div>
        <Table
          dataSource={filteredSchedules}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          scroll={{ x: 1050 }}
          locale={{ emptyText: <Empty description="No scheduled mock exams match this view" /> }}
          className="modern-table"
        />
      </Card>

      <Modal
        title="Schedule Mock Exam"
        open={modalOpen}
        onCancel={() => { setModalOpen(false); form.resetFields(); }}
        footer={null}
        width={600}
        className="modern-modal"
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={handleCreate} className="mt-4">
          <Form.Item name="title" label="Exam Title" rules={[{ required: true, message: 'Enter a title' }]}>
            <Input placeholder="e.g. Mid-Term Mock Exam - June 2026" maxLength={200} />
          </Form.Item>

          <Form.Item name="courseId" label="Course" rules={[{ required: true, message: 'Select a course' }]}>
            <Select
              placeholder="Select course"
              showSearch
              optionFilterProp="label"
              options={courses.map(c => ({ label: `${c.name} (${c.level?.replace('LEVEL', 'L')})`, value: c.id }))}
            />
          </Form.Item>

          <Form.Item label="Students">
            <Radio.Group value={studentMode} onChange={e => { setStudentMode(e.target.value); form.setFieldsValue({ studentIds: undefined }); }} className="mb-3">
              <Radio value="all">All active students at this level</Radio>
              <Radio value="individual">Select individual students</Radio>
            </Radio.Group>
            {studentMode === 'all' ? (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-sm">
                <TeamOutlined className="mr-2" />
                {selectedLevel
                  ? <><strong>{studentsAtLevel.length}</strong> {selectedLevel.replace('LEVEL', 'Level ')} student(s) will receive this mock exam</>
                  : 'Select a course first to see the student count'}
              </div>
            ) : (
              <Form.Item name="studentIds" noStyle rules={[{ required: studentMode === 'individual', message: 'Select at least one student' }]}>
                <Select
                  mode="multiple"
                  placeholder="Search and select students"
                  showSearch
                  optionFilterProp="label"
                  maxTagCount={5}
                  options={studentsAtLevel.map(s => ({
                    label: `${s.firstName || ''} ${s.lastName || ''} (${s.email})`.trim(),
                    value: s.id
                  }))}
                />
              </Form.Item>
            )}
          </Form.Item>

          <Form.Item name="dateRange" label="Availability Window (optional)">
            <RangePicker
              showTime={{ format: 'HH:mm' }}
              format={DAYJS_DATE_TIME_FORMAT}
              placeholder={['Available from', 'Available until']}
              style={{ width: '100%' }}
            />
          </Form.Item>

          <div className="flex justify-end gap-3 mt-6">
            <Button onClick={() => { setModalOpen(false); form.resetFields(); }}>Cancel</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={creating}
              icon={<CalendarOutlined />}
              style={{ background: '#102540', borderColor: '#102540' }}
            >
              Schedule
            </Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
