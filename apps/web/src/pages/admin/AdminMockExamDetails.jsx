import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Col, Empty, Popconfirm, Row, Space, Spin, Table, Tag,
  Typography, message
} from 'antd';
import {
  ArrowLeftOutlined, CheckCircleOutlined, CloseCircleOutlined, ReloadOutlined,
  SafetyCertificateOutlined, StopOutlined, ThunderboltOutlined
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/dateFormat';
import { getMockStatusLabel, isTerminalMockStatus } from '../../lib/examLifecycle';
import { numberQuestionEntries, stripQuestionNumberPrefix } from '../../lib/questionNumbering.js';

const { Title, Text, Paragraph } = Typography;

const STATUS_COLORS = {
  SCHEDULED: 'default',
  PENDING: 'gold',
  SESSION1: 'processing',
  BREAK: 'orange',
  SESSION2: 'processing',
  IN_PROGRESS: 'processing',
  COMPLETED: 'success',
  CANCELLED: 'error',
  EXPIRED: 'warning',
  CLOSED: 'default',
  TERMINATED: 'error',
  FAILED: 'error'
};

const ATTEMPT_COLORS = {
  IN_PROGRESS: 'processing',
  SUBMITTED: 'success',
  EXPIRED: 'warning',
  CLOSED: 'default',
  CANCELLED: 'error',
  TERMINATED: 'error',
  FAILED: 'error'
};

function statusTag(status) {
  return (
    <Tag color={STATUS_COLORS[status] || 'default'} style={{ borderRadius: 999, fontWeight: 600 }}>
      {getMockStatusLabel(status)}
    </Tag>
  );
}

function stripText(value, limit = 180) {
  const raw = stripQuestionNumberPrefix(value);
  const text = String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function attemptCell(attempt) {
  if (!attempt) return <Text type="secondary">Not started</Text>;
  return (
    <div>
      <Tag color={ATTEMPT_COLORS[attempt.status] || 'default'} style={{ borderRadius: 999 }}>
        {getMockStatusLabel(attempt.status)}
      </Tag>
      {attempt.scorePercent != null && <Text strong>{Number(attempt.scorePercent).toFixed(1)}%</Text>}
      <div className="text-xs text-slate-500">
        {attempt.submittedAt ? `Ended ${formatDateTime(attempt.submittedAt)}` : (attempt.deadlineAt ? `Due ${formatDateTime(attempt.deadlineAt)}` : formatDateTime(attempt.startedAt))}
      </div>
    </div>
  );
}

function integrityCell(attempt) {
  if (!attempt) return <Text type="secondary">—</Text>;
  const flagged = attempt.integrityFlagged || attempt.integrityStatus === 'FLAGGED' || attempt.integrityStatus === 'TERMINATED';
  return (
    <div>
      <Tag color={attempt.integrityStatus === 'CLEAN' ? 'success' : (flagged ? 'error' : 'warning')} style={{ borderRadius: 999 }}>
        {attempt.integrityStatus || 'CLEAN'}
      </Tag>
      <div className="text-xs text-slate-500">
        {attempt.integrityWarningCount || 0} warning{(attempt.integrityWarningCount || 0) === 1 ? '' : 's'}
        {attempt._count?.integrityEvents != null ? ` · ${attempt._count.integrityEvents} event${attempt._count.integrityEvents === 1 ? '' : 's'}` : ''}
      </div>
    </div>
  );
}

export default function AdminMockExamDetails() {
  const { scheduleId } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);
  const [busyAction, setBusyAction] = useState(null);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(`/api/exams/mock/scheduled/exams/${scheduleId}`);
      setSchedule(data?.schedule || null);
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to load scheduled examination details');
    } finally {
      setLoading(false);
    }
  }, [scheduleId]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);

  const counts = useMemo(() => schedule?.assignmentStatusCounts || {}, [schedule]);

  const runMasterAction = async (action) => {
    setBusyAction(`master-${action}`);
    try {
      const { data } = await api.post(`/api/exams/mock/scheduled/exams/${scheduleId}/${action}`);
      const affected = data?.affectedAssignments ?? 0;
      message.success(
        data?.changed
          ? `Master examination ${action === 'close' ? 'closed' : 'cancelled'} — ${affected} student assignment${affected === 1 ? '' : 's'} affected`
          : 'Master examination was already terminal'
      );
      await fetchDetail();
    } catch (err) {
      message.error(err?.response?.data?.error || `Failed to ${action} master examination`);
    } finally {
      setBusyAction(null);
    }
  };

  const runAssignmentAction = async (assignment, action) => {
    const key = `${action}-${assignment.id}`;
    setBusyAction(key);
    try {
      const endpoint = action === 'force-submit' ? 'force-submit' : action;
      const { data } = await api.post(`/api/exams/mock/scheduled/assignments/${assignment.id}/${endpoint}`);
      if (action === 'force-submit') {
        message.success(`Force-submitted ${data?.forcedAttempts ?? 0} active attempt(s) for ${assignment.user?.email || 'student'}`);
      } else {
        message.success(`Student assignment ${action === 'close' ? 'closed' : 'cancelled'}`);
      }
      await fetchDetail();
    } catch (err) {
      message.error(err?.response?.data?.error || `Failed to ${action} student assignment`);
    } finally {
      setBusyAction(null);
    }
  };

  const assignmentColumns = [
    {
      title: 'Student',
      key: 'student',
      render: (_, record) => (
        <div>
          <Text strong>{[record.user?.firstName, record.user?.lastName].filter(Boolean).join(' ') || record.user?.email || 'Student'}</Text>
          <div className="text-xs text-slate-500">{record.user?.email}</div>
        </div>
      ),
    },
    {
      title: 'Assignment Status',
      dataIndex: 'status',
      key: 'status',
      render: statusTag,
    },
    {
      title: 'Session 1',
      key: 'session1',
      render: (_, record) => attemptCell(record.session1Attempt),
    },
    {
      title: 'Session 2',
      key: 'session2',
      render: (_, record) => attemptCell(record.session2Attempt),
    },
    {
      title: 'Integrity',
      key: 'integrity',
      render: (_, record) => integrityCell(record.session2Attempt || record.session1Attempt),
    },
    {
      title: 'Availability',
      key: 'availability',
      render: (_, record) => (
        <div className="text-xs">
          {record.availableFrom ? <div>From: {formatDateTime(record.availableFrom)}</div> : <div>From: Anytime</div>}
          {record.availableUntil ? <div>Until: {formatDateTime(record.availableUntil)}</div> : <div>Until: No limit</div>}
        </div>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 290,
      render: (_, record) => {
        const terminal = isTerminalMockStatus(record.status);
        const hasActiveAttempt = (record.attempts || []).some(attempt => attempt.status === 'IN_PROGRESS');
        const canForceSubmit = !terminal && (hasActiveAttempt || ['SESSION1', 'BREAK', 'SESSION2'].includes(record.status));
        const studentLabel = [record.user?.firstName, record.user?.lastName].filter(Boolean).join(' ') || record.user?.email || 'this student';
        return (
          <Space size={4} wrap>
            {canForceSubmit && (
              <Popconfirm
                title="Force-submit active attempts?"
                description={`This will finalize active attempts for ${studentLabel}.`}
                okText="Force Submit"
                cancelText="Cancel"
                onConfirm={() => runAssignmentAction(record, 'force-submit')}
              >
                <Button size="small" type="link" icon={<ThunderboltOutlined />} loading={busyAction === `force-submit-${record.id}`}>
                  Force Submit
                </Button>
              </Popconfirm>
            )}
            {!terminal && (
              <Popconfirm
                title="Close this student assignment?"
                description={`Close the mock examination for ${studentLabel} only. Other students are unaffected.`}
                okText="Close"
                cancelText="Keep Open"
                onConfirm={() => runAssignmentAction(record, 'close')}
              >
                <Button size="small" type="link" icon={<StopOutlined />} loading={busyAction === `close-${record.id}`}>
                  Close
                </Button>
              </Popconfirm>
            )}
            {!terminal && (
              <Popconfirm
                title="Cancel this student assignment?"
                description={`Cancel the mock examination for ${studentLabel} and release their active-exam locks.`}
                okText="Cancel Assignment"
                okButtonProps={{ danger: true }}
                cancelText="Keep"
                onConfirm={() => runAssignmentAction(record, 'cancel')}
              >
                <Button size="small" type="link" danger icon={<CloseCircleOutlined />} loading={busyAction === `cancel-${record.id}`}>
                  Cancel
                </Button>
              </Popconfirm>
            )}
            {terminal && <Text type="secondary" className="text-xs">Terminal</Text>}
          </Space>
        );
      },
    },
  ];

  const questionRows = useMemo(() => {
    const rows = [];
    let nextNumber = 1;
    for (const session of [1, 2]) {
      const exam = session === 1 ? schedule?.session1Exam : schedule?.session2Exam;
      const numbered = numberQuestionEntries(exam?.examQuestions || [], nextNumber);
      nextNumber += numbered.length;
      for (const link of numbered) {
        rows.push({
          key: `${session}-${link.questionId}`,
          session,
          questionNumber: link.questionNumber,
          order: link.order,
          questionId: link.questionId,
          type: link.question?.type,
          difficulty: link.question?.difficulty,
          marks: link.question?.marks,
          stem: link.question?.stem
        });
      }
    }
    return rows;
  }, [schedule]);

  if (loading && !schedule) {
    return <div className="flex justify-center py-16"><Spin size="large" /></div>;
  }

  if (error && !schedule) {
    return (
      <div className="p-6 max-w-5xl mx-auto">
        <Alert type="error" showIcon message="Unable to load scheduled examination" description={error} />
        <Button className="mt-4" icon={<ArrowLeftOutlined />} onClick={() => navigate('/admin/mock-exams')}>Back to Scheduled Mock Exams</Button>
      </div>
    );
  }

  if (!schedule) return null;
  const terminal = ['CLOSED', 'CANCELLED', 'EXPIRED'].includes(schedule.lifecycleStatus);
  const terminalAssignments = (counts.completed || 0) + (counts.cancelled || 0) + (counts.expired || 0) + (counts.closed || 0);
  const affectedStudentCount = Math.max(0, (schedule.studentCount || 0) - terminalAssignments);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <Button type="link" icon={<ArrowLeftOutlined />} onClick={() => navigate('/admin/mock-exams')} style={{ paddingLeft: 0, color: '#102540' }}>
            Back to Scheduled Mock Exams
          </Button>
          <Title level={3} className="!mb-1" style={{ color: '#102540' }}>{schedule.title}</Title>
          <Space wrap>
            <Tag color="blue">{schedule.course?.name} · {schedule.course?.level?.replace('LEVEL', 'Level ')}</Tag>
            {statusTag(schedule.lifecycleStatus)}
            <Text type="secondary">Created {formatDateTime(schedule.createdAt)}</Text>
          </Space>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={fetchDetail} loading={loading}>Refresh</Button>
          {!terminal && (
            <Popconfirm
              title="Close master examination?"
              description={`This closes the master examination for ${affectedStudentCount} affected student assignment${affectedStudentCount === 1 ? '' : 's'} and finalizes active attempts. Continue?`}
              okText="Close Master"
              cancelText="Cancel"
              onConfirm={() => runMasterAction('close')}
            >
              <Button icon={<StopOutlined />} loading={busyAction === 'master-close'}>Close Master</Button>
            </Popconfirm>
          )}
          {!terminal && (
            <Popconfirm
              title="Cancel master examination?"
              description={`This cancels the master examination for ${affectedStudentCount} affected student assignment${affectedStudentCount === 1 ? '' : 's'}, releases active locks and cannot be undone. Continue?`}
              okText="Cancel Master"
              okButtonProps={{ danger: true }}
              cancelText="Keep"
              onConfirm={() => runMasterAction('cancel')}
            >
              <Button danger icon={<CloseCircleOutlined />} loading={busyAction === 'master-cancel'}>Cancel Master</Button>
            </Popconfirm>
          )}
        </Space>
      </div>

      <Row gutter={[12, 12]} className="mb-5">
        {[
          { label: 'Assigned Students', value: schedule.studentCount || 0, color: '#102540' },
          { label: 'Pending / Scheduled', value: (counts.pending || 0) + (counts.scheduled || 0), color: '#d4a72c' },
          { label: 'In Progress', value: counts.inProgress || 0, color: '#1d4ed8' },
          { label: 'Completed', value: counts.completed || 0, color: '#15803d' },
          { label: 'Closed / Cancelled / Expired', value: (counts.closed || 0) + (counts.cancelled || 0) + (counts.expired || 0), color: '#475569' }
        ].map(item => (
          <Col xs={12} md={8} lg={4} key={item.label} style={{ flex: '1 1 180px' }}>
            <Card size="small" style={{ borderTop: `3px solid ${item.color}`, borderRadius: 10 }}>
              <Text type="secondary" className="text-xs">{item.label}</Text>
              <div style={{ fontSize: 24, fontWeight: 700, color: item.color }}>{item.value}</div>
            </Card>
          </Col>
        ))}
      </Row>

      <Card className="modern-card mb-5" style={{ borderTop: '3px solid #102540' }}>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={12}>
            <Text strong style={{ color: '#102540' }}>Availability window</Text>
            <Paragraph className="!mb-0 text-sm">
              From <strong>{schedule.availableFrom ? formatDateTime(schedule.availableFrom) : 'Anytime'}</strong>
              {' · '}Until <strong>{schedule.availableUntil ? formatDateTime(schedule.availableUntil) : 'No limit'}</strong>
            </Paragraph>
            <Text type="secondary" className="text-xs">
              Scheduled by {schedule.scheduledBy?.email || 'Administrator'} · {schedule.session1Minutes} min Session 1 · {schedule.breakMinutes} min break · {schedule.session2Minutes} min Session 2
            </Text>
          </Col>
          <Col xs={24} md={12}>
            <Text strong style={{ color: '#102540' }}>Master examination structure</Text>
            <div className="mt-1">
              <Tag color="blue">Session 1: {schedule.session1Exam?.examQuestions?.length || 0} questions</Tag>
              <Tag color="gold">Session 2: {schedule.session2Exam?.examQuestions?.length || 0} questions</Tag>
            </div>
            <Text type="secondary" className="text-xs">
              Every student receives an independent cloned assignment/attempt lifecycle from this master.
            </Text>
          </Col>
        </Row>
      </Card>

      <Card
        className="modern-card mb-5"
        style={{ borderTop: '3px solid #d4a72c' }}
        title={<span style={{ color: '#102540' }}><SafetyCertificateOutlined /> Student Attempts &amp; Lifecycle</span>}
      >
        {schedule.assignments?.length ? (
          <Table
            rowKey="id"
            dataSource={schedule.assignments}
            columns={assignmentColumns}
            loading={loading}
            pagination={{ pageSize: 20, showSizeChanger: true }}
            scroll={{ x: 1150 }}
          />
        ) : (
          <Empty description="No student assignments" />
        )}
      </Card>

      <Card
        className="modern-card"
        style={{ borderTop: '3px solid #102540' }}
        title={<span style={{ color: '#102540' }}>Master Question Set ({questionRows.length})</span>}
      >
        {questionRows.length ? (
          <Table
            rowKey="key"
            size="small"
            dataSource={questionRows}
            pagination={{ pageSize: 12, showSizeChanger: true }}
            columns={[
              { title: 'No.', dataIndex: 'questionNumber', width: 65, render: n => <Tag color="blue">{n}</Tag> },
              { title: 'Session', dataIndex: 'session', width: 90, render: s => <Tag color={s === 1 ? 'blue' : 'gold'}>S{s}</Tag> },
              { title: 'Order', dataIndex: 'order', width: 70 },
              { title: 'Type', dataIndex: 'type', width: 160, render: v => <Tag>{v}</Tag> },
              { title: 'Difficulty', dataIndex: 'difficulty', width: 110 },
              { title: 'Points', dataIndex: 'marks', width: 80 },
              { title: 'Question', dataIndex: 'stem', render: v => <span>{stripText(v)}</span> }
            ]}
          />
        ) : (
          <Empty description="No questions linked to the master examination" />
        )}
      </Card>
    </div>
  );
}
