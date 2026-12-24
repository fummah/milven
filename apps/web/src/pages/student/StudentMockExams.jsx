import { useEffect, useMemo, useState } from 'react';
import { Card, Typography, Button, Tag, Empty, Spin, Modal, Select, Input, message } from 'antd';
import {
  ExperimentOutlined,
  PlayCircleOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  PauseCircleOutlined,
  StopOutlined,
  PlusOutlined,
  SearchOutlined,
  CalendarOutlined
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import {
  getMockExamCardIdentity,
  isSingleSessionMock
} from '../../lib/mockExamResults';
import { CompactSessionTimeline } from '../../components/exam/CompactMockSummary.jsx';
import { MockExamScoreGrid } from '../../components/exam/MockExamScoreGrid.jsx';
import { ModalInlineError } from '../../components/ui/modal-inline-error.jsx';
import ActiveExamConflictModal from '../../components/exam/ActiveExamConflictModal.jsx';
import {
  extractActiveConflict,
  formatRemainingTime,
  getMockStatusLabel,
  isTerminalMockStatus
} from '../../lib/examLifecycle.js';
import { useNavigate } from 'react-router-dom';
import './mock-exams.css';

const STATUS_CONFIG = {
  SCHEDULED: { color: '#102540', bg: '#eef2f7', label: 'Scheduled', icon: <CalendarOutlined /> },
  PENDING: { color: '#3b82f6', bg: '#eff6ff', label: 'Ready to Start', icon: <PlayCircleOutlined /> },
  SESSION1: { color: '#f59e0b', bg: '#fffbeb', label: 'Session 1 In Progress', icon: <ClockCircleOutlined /> },
  BREAK: { color: '#8b5cf6', bg: '#f5f3ff', label: 'Break Time', icon: <PauseCircleOutlined /> },
  SESSION2: { color: '#f59e0b', bg: '#fffbeb', label: 'Session 2 In Progress', icon: <ClockCircleOutlined /> },
  COMPLETED: { color: '#10b981', bg: '#ecfdf5', label: 'Completed', icon: <CheckCircleOutlined /> },
  CANCELLED: { color: '#6b7280', bg: '#f9fafb', label: 'Cancelled', icon: <StopOutlined /> },
  EXPIRED: { color: '#b45309', bg: '#fff7ed', label: 'Expired', icon: <StopOutlined /> },
  CLOSED: { color: '#475569', bg: '#f1f5f9', label: 'Closed', icon: <StopOutlined /> },
  TERMINATED: { color: '#b91c1c', bg: '#fef2f2', label: 'Terminated', icon: <StopOutlined /> },
  FAILED: { color: '#b91c1c', bg: '#fef2f2', label: 'Failed', icon: <StopOutlined /> }
};

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'expired', label: 'Expired' }
];

function matchesStatusFilter(mock, filter) {
  if (filter === 'all') return true;
  if (filter === 'pending') return ['SCHEDULED', 'PENDING'].includes(mock.status);
  if (filter === 'in_progress') return ['SESSION1', 'BREAK', 'SESSION2', 'IN_PROGRESS'].includes(mock.status);
  if (filter === 'completed') return mock.status === 'COMPLETED';
  if (filter === 'cancelled') return mock.status === 'CANCELLED';
  if (filter === 'expired') return ['EXPIRED', 'CLOSED', 'TERMINATED', 'FAILED'].includes(mock.status);
  return true;
}

export default function StudentMockExams() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [mockExams, setMockExams] = useState([]);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [activeConflict, setActiveConflict] = useState(null);

  const formatEnrollmentStatus = (status) => {
    if (status === 'COMPLETED') return 'Completed';
    if (status === 'IN_PROGRESS') return 'In Progress';
    return status || 'Unknown';
  };

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [mocks, courses] = await Promise.all([
        api.get('/api/exams/mock/me'),
        api.get('/api/exams/mock/eligible-courses')
      ]);
      setMockExams(mocks.data.mockExams || []);
      setEligibleCourses(courses.data.courses || []);
    } catch {
      message.error('Failed to load mock exams');
    }
    setLoading(false);
  };

  const handleCreate = async () => {
    if (!selectedCourseId) {
      const errorMsg = 'Select a course to continue.';
      setCreateError(errorMsg);
      message.warning(errorMsg);
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      await api.post('/api/exams/mock/create', { courseId: selectedCourseId });
      message.success('Mock exam created!');
      setCreateModalOpen(false);
      setCreateError('');
      setSelectedCourseId(null);
      loadData();
    } catch (err) {
      const conflict = extractActiveConflict(err);
      if (conflict) {
        setCreateModalOpen(false);
        setActiveConflict(conflict);
        setCreateError('');
      } else if (err.response?.data?.mockExamId) {
        const errorMsg = 'You already have an active mock exam for this course. Please complete or cancel it first.';
        setCreateError(errorMsg);
        message.info(errorMsg);
      } else if (err.response?.data?.code === 'PATHWAY_REQUIRED') {
        setCreateError(err.response?.data?.error || 'Complete your pathway selection before creating this mock exam.');
        Modal.confirm({
          title: 'Pathway Selection Required',
          content: (
            <div>
              <p style={{ marginBottom: 8 }}>{err.response?.data?.error}</p>
              <p style={{ color: '#666', fontSize: 13 }}><strong>What to do:</strong> {err.response?.data?.advice}</p>
            </div>
          ),
          okText: 'Go to Profile',
          cancelText: 'Cancel',
          onOk: () => navigate('/student/profile'),
        });
      } else {
        const errorMsg = err.response?.data?.error || 'Failed to create mock exam';
        const advice = err.response?.data?.advice || 'Please try again. If the problem persists, contact your course administrator.';
        setCreateError(errorMsg);
        Modal.error({
          title: 'Could not create mock exam',
          content: (
            <div>
              <p style={{ marginBottom: 8 }}>{errorMsg}</p>
              <p style={{ color: '#666', fontSize: 13 }}><strong>What to do:</strong> {advice}</p>
            </div>
          ),
        });
      }
    }
    setCreating(false);
  };

  // Auto-select latest eligible course when opening create modal
  const openCreateModal = () => {
    setCreateError('');
    if (eligibleCourses.length > 0) {
      setSelectedCourseId(eligibleCourses[0].id);
    } else {
      setSelectedCourseId(null);
    }
    setCreateModalOpen(true);
  };

  const startSession = async (mockExamId, session) => {
    try {
      const { data } = await api.post(`/api/exams/mock/${mockExamId}/start-session`, { session });
      navigate(`/student/exam/${data.attempt.id}?mode=mock&mockExamId=${mockExamId}&session=${session}`);
    } catch (err) {
      const conflict = extractActiveConflict(err);
      if (conflict) {
        setActiveConflict(conflict);
      } else {
        message.error(err.response?.data?.error || 'Failed to start session');
        loadData();
      }
    }
  };

  const cancelMock = async (mockExamId) => {
    Modal.confirm({
      title: 'Cancel Mock Exam?',
      content: 'This will permanently cancel this mock exam and release any active examination lock. You can create a new one later.',
      okText: 'Cancel Exam',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.post(`/api/exams/mock/${mockExamId}/cancel`);
          message.success('Mock exam cancelled');
          loadData();
        } catch (err) {
          message.error(err?.response?.data?.error || 'Failed to cancel');
        }
      }
    });
  };

  const getSessionStep = (status, isSingleSession) => {
    if (isSingleSession) {
      if (status === 'PENDING') return 0;
      if (status === 'SESSION1') return 0;
      if (status === 'COMPLETED') return 1;
      return 0;
    }
    if (status === 'PENDING') return 0;
    if (status === 'SESSION1') return 0;
    if (status === 'BREAK') return 1;
    if (status === 'SESSION2') return 2;
    if (status === 'COMPLETED') return 3;
    return 0;
  };

  const filteredMockExams = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return mockExams
      .filter(mock => matchesStatusFilter(mock, statusFilter))
      .filter(mock => {
        if (!query) return true;
        const identity = getMockExamCardIdentity(mock);
        return [
          identity.title,
          identity.metaPrefix,
          mock?.course?.name,
          mock?.course?.level,
          STATUS_CONFIG[mock?.status]?.label,
          formatDate(mock?.createdAt)
        ].some(value => String(value || '').toLowerCase().includes(query));
      })
      .sort((a, b) => {
        const timeA = new Date(a?.createdAt || 0).getTime() || 0;
        const timeB = new Date(b?.createdAt || 0).getTime() || 0;
        return sortOrder === 'oldest' ? timeA - timeB : timeB - timeA;
      });
  }, [mockExams, searchQuery, sortOrder, statusFilter]);

  const hasActiveFilters = statusFilter !== 'all' || searchQuery.trim() !== '' || sortOrder !== 'newest';
  const clearFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
    setSortOrder('newest');
  };

  return (
    <div className="mock-exams-page">
      <div className="mock-exams-header">
        <div className="mock-exams-header-main">
          <span className="mock-exams-header-icon" aria-hidden="true">
            <ExperimentOutlined />
          </span>
          <div className="mock-exams-header-copy">
            <span className="mock-exams-eyebrow">Mock Examinations</span>
            <Typography.Title level={4} className="mock-exams-title">Mock Exams</Typography.Title>
            <Typography.Text className="mock-exams-description">
              Full-length CFA-style mock exams with timed sessions and breaks
            </Typography.Text>
          </div>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={openCreateModal}
          className="mock-exams-new-btn"
        >
          New Mock Exam
        </Button>
      </div>

      {!loading && mockExams.length > 0 && (
        <div className="mock-exams-toolbar" role="region" aria-label="Mock exam filters">
          <div className="mock-filter-tabs" role="tablist" aria-label="Filter mock exams by status">
            {FILTER_OPTIONS.map(option => {
              const active = statusFilter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(option.key)}
                  className={`mock-filter-tab${active ? ' is-active' : ''}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <Input
            className="mock-exams-search"
            prefix={<SearchOutlined />}
            placeholder="Search mock exams..."
            aria-label="Search mock exams"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            allowClear
          />
          <Select
            className="mock-exams-sort"
            value={sortOrder}
            onChange={setSortOrder}
            suffixIcon={<CalendarOutlined />}
            aria-label="Sort mock exams by date"
            options={[
              { value: 'newest', label: 'Newest first' },
              { value: 'oldest', label: 'Oldest first' }
            ]}
          />
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10"><Spin size="large" /></div>
      ) : mockExams.length === 0 ? (
        <Card className="mock-exam-empty-card text-center">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <div className="space-y-2">
                <Typography.Text className="text-slate-500 block text-base">No mock exams yet</Typography.Text>
                <Typography.Text className="text-slate-400 block text-sm">
                  Create a mock exam to practice under real CFA exam conditions
                </Typography.Text>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={openCreateModal}
                  className="mt-2"
                >
                  Create Your First Mock Exam
                </Button>
              </div>
            }
          />
        </Card>
      ) : filteredMockExams.length === 0 ? (
        <Card className="mock-exam-empty-card text-center">
          <Typography.Text className="text-slate-500 block text-sm">No mock exams match your filters.</Typography.Text>
          {hasActiveFilters && (
            <Button size="small" onClick={clearFilters} className="rounded-lg mt-3">
              Clear filters
            </Button>
          )}
        </Card>
      ) : (
        <AnimatePresence initial={false}>
          <div className="mock-exam-list">
            {filteredMockExams.map((mock, idx) => {
              const sc = STATUS_CONFIG[mock.status] || STATUS_CONFIG.PENDING;
              const lvl = mock.course?.level;
              const isVignetteExam = lvl === 'LEVEL2' || lvl === 'LEVEL3';
              const identity = getMockExamCardIdentity(mock);
              const countItemSets = (eqs) => {
                if (!eqs) return 0;
                const parentIds = new Set();
                const standaloneIds = [];
                for (const eq of eqs) {
                  const pid = eq.question?.parentId;
                  if (pid) parentIds.add(pid);
                  else standaloneIds.push(eq.questionId);
                }
                const trueStandalone = standaloneIds.filter(id => !parentIds.has(id)).length;
                return parentIds.size + trueStandalone;
              };
              const s1Count = isVignetteExam
                ? countItemSets(mock.session1Exam?.examQuestions)
                : (mock.session1Exam?.examQuestions?.length || 0);
              const s2Count = isVignetteExam
                ? countItemSets(mock.session2Exam?.examQuestions)
                : (mock.session2Exam?.examQuestions?.length || 0);
              const countLabel = lvl === 'LEVEL3' ? 'Case Studies' : (isVignetteExam ? 'Item Sets' : 'Qs');
              const isSingleSession = isSingleSessionMock(mock);
              const currentStep = getSessionStep(mock.status, isSingleSession);
              const metaDate = `${mock.isScheduled ? 'Scheduled' : 'Created'} ${formatDate(mock.createdAt)}`;

              return (
                <motion.div
                  key={mock.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx, 5) * 0.025 }}
                >
                  <Card
                    className={`mock-exam-card mock-exam-card--${String(mock.status || 'pending').toLowerCase()}`}
                    styles={{ body: { padding: 0 } }}
                  >
                    <div
                      className="mock-exam-card-header"
                      style={{
                        background: `linear-gradient(135deg, ${sc.color}0d 0%, #ffffff 58%)`,
                        borderBottomColor: `${sc.color}22`
                      }}
                    >
                      <div className="mock-exam-card-identity">
                        <span className="mock-exam-status-icon" style={{ color: sc.color }} aria-hidden="true">{sc.icon}</span>
                        <div className="mock-exam-card-title-wrap">
                          <Typography.Text strong className="mock-exam-card-title" title={identity.title}>
                            {identity.title}
                          </Typography.Text>
                          <Typography.Text className="mock-exam-card-meta">
                            {identity.metaPrefix ? `${identity.metaPrefix} · ` : ''}{metaDate}
                          </Typography.Text>
                        </div>
                      </div>
                      <div className="mock-exam-card-tags">
                        {mock.isScheduled && (
                          <Tag className="mock-exam-pill" style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd' }}>
                            Assigned
                          </Tag>
                        )}
                        <Tag className="mock-exam-pill" style={{ background: sc.bg, color: sc.color, border: `1px solid ${sc.color}40` }}>
                          {sc.label}
                        </Tag>
                      </div>
                    </div>

                    {mock.status === 'COMPLETED' && (
                      <div className="mock-exam-card-body">
                        <MockExamScoreGrid mock={mock} isSingleSession={isSingleSession} />
                      </div>
                    )}

                    {mock.status !== 'COMPLETED' && mock.status !== 'CANCELLED' && (
                      <div className="mock-exam-card-body">
                        {isTerminalMockStatus(mock.status) ? (
                          <div className="mock-exam-notice border border-slate-200 bg-slate-50 text-slate-600">
                            <strong>{sc.label}</strong>
                            {mock.statusReason ? ` · ${String(mock.statusReason).replaceAll('_', ' ').toLowerCase()}` : ''}
                            {mock.availableUntil ? ` · ${formatDateTime(mock.availableUntil)}` : ''}
                          </div>
                        ) : (
                        <>
                        <CompactSessionTimeline
                          steps={isSingleSession ? [
                            { title: 'Exam', description: `${s1Count} ${countLabel} · ${mock.session1Minutes} min` },
                            { title: 'Results' }
                          ] : [
                            { title: 'S1', description: `${s1Count} ${countLabel}` },
                            { title: 'Break', description: `${mock.breakMinutes} min` },
                            { title: 'S2', description: `${s2Count} ${countLabel}` },
                            { title: 'Results' }
                          ]}
                          current={currentStep}
                        />

                        {mock.isScheduled && (mock.availableFrom || mock.availableUntil) && (mock.status === 'PENDING' || mock.status === 'SCHEDULED') && (() => {
                          const now = new Date();
                          const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                          const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                          const notYet = from && now < from;
                          const expired = until && now > until;
                          if (notYet) return <div className="mock-exam-notice border border-amber-200 bg-amber-50 text-amber-700">Available from <strong>{formatDateTime(mock.availableFrom)}</strong></div>;
                          if (expired) return <div className="mock-exam-notice border border-red-200 bg-red-50 text-red-600">Expired on <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                          if (until) return <div className="mock-exam-notice border border-blue-200 bg-blue-50 text-blue-700">Available until <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                          return null;
                        })()}

                        {mock.remainingSec != null && ['BREAK', 'SESSION1', 'SESSION2'].includes(mock.status) && (
                          <div className="mock-exam-notice border border-blue-200 bg-blue-50 text-blue-700">
                            Remaining time: <strong>{formatRemainingTime(mock.remainingSec)}</strong>
                          </div>
                        )}

                        <div className="mock-exam-actions">
                          {(mock.status === 'PENDING' || mock.status === 'SCHEDULED') && (() => {
                            const now = new Date();
                            const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                            const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                            const locked = (from && now < from) || (until && now > until);
                            return (
                              <Button
                                type="primary"
                                icon={<PlayCircleOutlined />}
                                onClick={() => startSession(mock.id, 1)}
                                disabled={locked}
                              >
                                {isSingleSession ? 'Start Exam' : 'Start Session 1'}
                              </Button>
                            );
                          })()}
                          {mock.status === 'BREAK' && (
                            <Button
                              type="primary"
                              icon={<PlayCircleOutlined />}
                              onClick={() => startSession(mock.id, 2)}
                            >
                              Start Session 2
                            </Button>
                          )}
                          {(mock.status === 'SESSION1' || mock.status === 'SESSION2') && (() => {
                            const session = mock.status === 'SESSION1' ? 1 : 2;
                            const activeExam = session === 1 ? mock.session1Exam : mock.session2Exam;
                            const attemptId = activeExam?.attempts?.[0]?.id;
                            if (!attemptId) return null;
                            return (
                              <Button
                                type="primary"
                                icon={<PlayCircleOutlined />}
                                onClick={() => navigate(`/student/exam/${attemptId}?mode=mock&mockExamId=${mock.id}&session=${session}`)}
                              >
                                Continue Exam
                              </Button>
                            );
                          })()}
                          {!['COMPLETED', 'CANCELLED'].includes(mock.status) && !isTerminalMockStatus(mock.status) && (
                            <Button danger size="small" onClick={() => cancelMock(mock.id)} className="ml-auto">
                              Cancel
                            </Button>
                          )}
                        </div>
                        </>
                        )}
                      </div>
                    )}
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </AnimatePresence>
      )}

      {/* Create Mock Exam Modal */}
      <Modal
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
              <ExperimentOutlined className="text-white text-lg" />
            </div>
            <div>
              <Typography.Text className="text-slate-500 text-xs block">Create</Typography.Text>
              <Typography.Text className="font-semibold text-lg">Mock Exam</Typography.Text>
            </div>
          </div>
        }
        open={createModalOpen}
        onCancel={() => { setCreateModalOpen(false); setCreateError(''); }}
        footer={null}
        width={480}
        styles={{ body: { paddingTop: 16 } }}
      >
        <ModalInlineError message={createError} />
        <div className="space-y-6">
          {(() => {
            const selectedCourse = eligibleCourses.find(c => c.id === selectedCourseId);
            const conditions = selectedCourse?.examConditions;
            return conditions ? (
              <Card size="small" style={{ borderRadius: 12, background: '#f0f5ff', borderColor: '#d6e4ff' }}>
                <Typography.Text className="text-xs text-slate-600">
                  <strong>Exam Conditions:</strong> {conditions}
                </Typography.Text>
              </Card>
            ) : (
              <Card size="small" style={{ borderRadius: 12, background: '#f0f5ff', borderColor: '#d6e4ff' }}>
                <Typography.Text className="text-xs text-slate-600">
                  <strong>Exam Conditions:</strong> Questions are weighted by topic as configured by your course administrator. Simulates real CFA exam conditions.
                </Typography.Text>
              </Card>
            );
          })()}

          <div>
            <Typography.Text className="text-slate-600 block mb-2">Select Course</Typography.Text>
            {eligibleCourses.length === 0 ? (
              <Typography.Text type="secondary">No eligible courses. Courses must have mock exam weights configured by an administrator.</Typography.Text>
            ) : (
              <Select
                value={selectedCourseId}
                onChange={(value) => { setSelectedCourseId(value); if (createError) setCreateError(''); }}
                placeholder="Choose a course"
                style={{ width: '100%' }}
                size="large"
                options={eligibleCourses.map(c => ({
                  value: c.id,
                  label: `${c.name} (${c.level}) - ${formatEnrollmentStatus(c.enrollmentStatus)}`
                }))}
              />
            )}
          </div>

          <Button
            type="primary"
            block
            size="large"
            loading={creating}
            disabled={!selectedCourseId || eligibleCourses.length === 0}
            onClick={handleCreate}
          >
            Generate Mock Exam
          </Button>
        </div>
      </Modal>

      <ActiveExamConflictModal
        open={Boolean(activeConflict)}
        conflict={activeConflict}
        onClose={() => setActiveConflict(null)}
        onCancelled={() => { setActiveConflict(null); loadData(); }}
      />
    </div>
  );
}
