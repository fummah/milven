import { useEffect, useState } from 'react';
import { Card, Typography, Button, Space, Tag, Empty, Spin, Modal, Select, message, Progress } from 'antd';
import {
  ExperimentOutlined,
  PlayCircleOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  TrophyOutlined,
  PauseCircleOutlined,
  StopOutlined,
  PlusOutlined,
  RightOutlined
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { ChartColumnIncreasing } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import {
  canShowWholeExamResults,
  formatScoreValue,
  getWholeExamResultsPath,
  isSingleSessionMock,
  resolveMockExamScores
} from '../../lib/mockExamResults';
import { CompactSessionTimeline, CompactScoreStrip } from '../../components/exam/CompactMockSummary.jsx';
import { useNavigate } from 'react-router-dom';

const STATUS_CONFIG = {
  PENDING: { color: '#3b82f6', bg: '#eff6ff', label: 'Ready to Start', icon: <PlayCircleOutlined /> },
  SESSION1: { color: '#f59e0b', bg: '#fffbeb', label: 'Session 1 In Progress', icon: <ClockCircleOutlined /> },
  BREAK: { color: '#8b5cf6', bg: '#f5f3ff', label: 'Break Time', icon: <PauseCircleOutlined /> },
  SESSION2: { color: '#f59e0b', bg: '#fffbeb', label: 'Session 2 In Progress', icon: <ClockCircleOutlined /> },
  COMPLETED: { color: '#10b981', bg: '#ecfdf5', label: 'Completed', icon: <CheckCircleOutlined /> },
  CANCELLED: { color: '#6b7280', bg: '#f9fafb', label: 'Cancelled', icon: <StopOutlined /> }
};

export default function StudentMockExams() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [mockExams, setMockExams] = useState([]);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [creating, setCreating] = useState(false);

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
    if (!selectedCourseId) { message.warning('Select a course'); return; }
    setCreating(true);
    try {
      const { data } = await api.post('/api/exams/mock/create', { courseId: selectedCourseId });
      message.success('Mock exam created!');
      setCreateModalOpen(false);
      setSelectedCourseId(null);
      loadData();
    } catch (err) {
      if (err.response?.data?.mockExamId) {
        message.info('You already have an active mock exam for this course. Please complete or cancel it first.');
      } else if (err.response?.data?.code === 'PATHWAY_REQUIRED') {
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
      message.error(err.response?.data?.error || 'Failed to start session');
    }
  };

  const cancelMock = async (mockExamId) => {
    Modal.confirm({
      title: 'Cancel Mock Exam?',
      content: 'This will permanently cancel this mock exam. You can create a new one later.',
      okText: 'Cancel Exam',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.post(`/api/exams/mock/${mockExamId}/cancel`);
          message.success('Mock exam cancelled');
          loadData();
        } catch {
          message.error('Failed to cancel');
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

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-1 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center">
              <ExperimentOutlined className="text-white text-base" />
            </span>
            Mock Exams
          </Typography.Title>
          <Typography.Text className="text-sm text-slate-500">
            Full-length CFA-style mock exams with timed sessions and breaks
          </Typography.Text>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={openCreateModal}
          className="rounded-xl"
          style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}
        >
          New Mock Exam
        </Button>
      </div>

      {/* Mock Exams List */}
      {loading ? (
        <div className="flex justify-center py-16"><Spin size="large" /></div>
      ) : mockExams.length === 0 ? (
        <Card className="border border-slate-200 text-center py-10 shadow-sm" style={{ borderRadius: 12 }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <div className="space-y-3">
                <Typography.Text className="text-slate-500 block text-base">No mock exams yet</Typography.Text>
                <Typography.Text className="text-slate-400 block text-sm">
                  Create a mock exam to practice under real CFA exam conditions
                </Typography.Text>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={openCreateModal}
                  className="rounded-xl mt-4"
                  style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}
                >
                  Create Your First Mock Exam
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <AnimatePresence>
          <div className="grid grid-cols-1 gap-3">
            {mockExams.map((mock, idx) => {
              const sc = STATUS_CONFIG[mock.status] || STATUS_CONFIG.PENDING;
              const lvl = mock.course?.level;
              const isVignetteExam = lvl === 'LEVEL2' || lvl === 'LEVEL3';
              // For vignette/constructed exams, count distinct item sets (unique parentIds from children)
              // Also handles old mocks where parent questions are included as exam questions
              const countItemSets = (eqs) => {
                if (!eqs) return 0;
                const parentIds = new Set();
                const standaloneIds = [];
                for (const eq of eqs) {
                  const pid = eq.question?.parentId;
                  if (pid) {
                    parentIds.add(pid);
                  } else {
                    standaloneIds.push(eq.questionId);
                  }
                }
                // Exclude standalone questions that are parents of children in the same set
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
              const resolvedScores = resolveMockExamScores(mock);
              const currentStep = getSessionStep(mock.status, isSingleSession);

              return (
                <motion.div
                  key={mock.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                >
                  <Card
                    className="overflow-hidden rounded-xl border border-slate-200 shadow-sm"
                    styles={{ body: { padding: 0 } }}
                  >
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
                      style={{ background: `linear-gradient(135deg, ${sc.color}12, ${sc.color}06)`, borderBottomColor: `${sc.color}25` }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="text-base" style={{ color: sc.color }}>{sc.icon}</span>
                        <div className="min-w-0">
                          <Typography.Text strong className="block truncate text-sm">{mock.title || mock.course?.name || 'Mock Exam'}</Typography.Text>
                          <Typography.Text className="block text-[11px] text-slate-500">
                            {mock.course?.level} · {mock.isScheduled ? 'Scheduled' : 'Created'} {formatDate(mock.createdAt)}
                          </Typography.Text>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {mock.isScheduled && (
                          <Tag className="!m-0 rounded-full border-[#93c5fd] bg-[#eff6ff] px-2 py-0 text-[10px] font-semibold text-[#1d4ed8]">
                            Assigned
                          </Tag>
                        )}
                        <Tag className="!m-0 rounded-full px-2 py-0 text-[10px] font-semibold" style={{ background: sc.bg, color: sc.color, border: `1px solid ${sc.color}40` }}>
                          {sc.label}
                        </Tag>
                      </div>
                    </div>

                    {mock.status !== 'CANCELLED' && (
                      <div className="p-4">
                        {mock.status === 'COMPLETED' ? (
                          <>
                            <CompactScoreStrip
                              items={isSingleSession ? [
                                { label: 'Score', value: resolvedScores.session1Score != null ? `${formatScoreValue(resolvedScores.session1Score)}%` : '—', tone: 'text-emerald-600' },
                                { label: 'Overall', value: resolvedScores.totalScore != null ? `${formatScoreValue(resolvedScores.totalScore)}%` : '—', tone: 'text-amber-600' }
                              ] : [
                                { label: 'Session 1', value: resolvedScores.session1Score != null ? `${formatScoreValue(resolvedScores.session1Score)}%` : '—', tone: 'text-emerald-600' },
                                { label: 'Session 2', value: resolvedScores.session2Score != null ? `${formatScoreValue(resolvedScores.session2Score)}%` : '—', tone: 'text-blue-600' },
                                { label: 'Overall', value: resolvedScores.totalScore != null ? `${formatScoreValue(resolvedScores.totalScore)}%` : '—', tone: 'text-amber-600' }
                              ]}
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              {mock.session1Exam?.attempts?.[0]?.id && (
                                <Button size="small" icon={<RightOutlined />} onClick={() => navigate(`/student/exams/result/${mock.session1Exam.attempts[0].id}`)} className="rounded-lg">
                                  {isSingleSession ? 'View Results' : 'Session 1 Results'}
                                </Button>
                              )}
                              {!isSingleSession && mock.session2Exam?.attempts?.[0]?.id && (
                                <Button size="small" icon={<RightOutlined />} onClick={() => navigate(`/student/exams/result/${mock.session2Exam.attempts[0].id}`)} className="rounded-lg">
                                  Session 2 Results
                                </Button>
                              )}
                              {canShowWholeExamResults(mock) && (
                                <Button
                                  type="primary"
                                  size="small"
                                  icon={<ChartColumnIncreasing size={15} strokeWidth={2.2} aria-hidden="true" />}
                                  onClick={() => navigate(getWholeExamResultsPath(mock.id))}
                                  className="rounded-lg"
                                  style={{ background: '#102540', borderColor: '#102540', color: '#fff' }}
                                >
                                  Whole Exam Results
                                </Button>
                              )}
                            </div>
                          </>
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

                            {mock.isScheduled && (mock.availableFrom || mock.availableUntil) && mock.status === 'PENDING' && (() => {
                              const now = new Date();
                              const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                              const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                              const notYet = from && now < from;
                              const expired = until && now > until;
                              if (notYet) return <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">Available from <strong>{formatDateTime(mock.availableFrom)}</strong></div>;
                              if (expired) return <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">Expired on <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                              if (until) return <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">Available until <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                              return null;
                            })()}

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {mock.status === 'PENDING' && (() => {
                                const now = new Date();
                                const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                                const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                                const locked = (from && now < from) || (until && now > until);
                                return (
                                  <Button
                                    type="primary"
                                    icon={<PlayCircleOutlined />}
                                    onClick={() => startSession(mock.id, 1)}
                                    className="rounded-lg"
                                    style={{ background: locked ? '#94a3b8' : 'linear-gradient(135deg, #3b82f6, #2563eb)' }}
                                    disabled={locked}
                                  >
                                    {isSingleSession ? 'Start Exam' : 'Start Session 1'}
                                  </Button>
                                );
                              })()}
                              {mock.status === 'BREAK' && (
                                <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => startSession(mock.id, 2)} className="rounded-lg" style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}>
                                  Start Session 2
                                </Button>
                              )}
                              {(mock.status === 'SESSION1' || mock.status === 'SESSION2') && (() => {
                                const session = mock.status === 'SESSION1' ? 1 : 2;
                                const activeExam = session === 1 ? mock.session1Exam : mock.session2Exam;
                                const attemptId = activeExam?.attempts?.[0]?.id;
                                if (!attemptId) return null;
                                return (
                                  <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => navigate(`/student/exam/${attemptId}?mode=mock&mockExamId=${mock.id}&session=${session}`)} className="rounded-lg" style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)' }}>
                                    Continue Exam
                                  </Button>
                                );
                              })()}
                              {!['COMPLETED', 'CANCELLED'].includes(mock.status) && (
                                <Button danger size="small" onClick={() => cancelMock(mock.id)} className="ml-auto rounded-lg">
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
        onCancel={() => setCreateModalOpen(false)}
        footer={null}
        width={480}
        styles={{ body: { paddingTop: 16 } }}
      >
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
                onChange={setSelectedCourseId}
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
            className="rounded-xl"
            style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)', height: 48 }}
          >
            Generate Mock Exam
          </Button>
        </div>
      </Modal>

    </div>
  );
}
