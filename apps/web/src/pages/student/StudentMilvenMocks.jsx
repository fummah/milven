import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Typography, Tag, Button, Empty, message, Modal } from 'antd';
import { SolutionOutlined, PlayCircleOutlined, ClockCircleOutlined, CheckCircleOutlined, PauseCircleOutlined, StopOutlined } from '@ant-design/icons';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import { getAssignedByLabel } from '../../lib/examAssignment';
import { getMockExamCardIdentity } from '../../lib/mockExamResults';
import { motion, AnimatePresence } from 'framer-motion';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Button as UiButton } from '../../components/ui/button';
import { Card as UiCard } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { CompactSessionTimeline } from '../../components/exam/CompactMockSummary.jsx';
import { MockExamScoreGrid } from '../../components/exam/MockExamScoreGrid.jsx';
import ActiveExamConflictModal from '../../components/exam/ActiveExamConflictModal.jsx';
import {
  extractActiveConflict,
  formatRemainingTime,
  isTerminalMockStatus
} from '../../lib/examLifecycle.js';
import './mock-exams.css';

const STATUS_CONFIG = {
  SCHEDULED: { label: 'Scheduled', color: '#102540', bg: '#eef2f7', icon: <ClockCircleOutlined /> },
  PENDING: { label: 'Not Started', color: '#6366f1', bg: '#eef2ff', icon: <ClockCircleOutlined /> },
  SESSION1: { label: 'Session 1 In Progress', color: '#2563eb', bg: '#eff6ff', icon: <PlayCircleOutlined /> },
  BREAK: { label: 'On Break', color: '#f59e0b', bg: '#fffbeb', icon: <PauseCircleOutlined /> },
  SESSION2: { label: 'Session 2 In Progress', color: '#8b5cf6', bg: '#f5f3ff', icon: <PlayCircleOutlined /> },
  COMPLETED: { label: 'Completed', color: '#16a34a', bg: '#f0fdf4', icon: <CheckCircleOutlined /> },
  CANCELLED: { label: 'Cancelled', color: '#dc2626', bg: '#fef2f2', icon: <StopOutlined /> },
  EXPIRED: { label: 'Expired', color: '#b45309', bg: '#fff7ed', icon: <StopOutlined /> },
  CLOSED: { label: 'Closed', color: '#475569', bg: '#f1f5f9', icon: <StopOutlined /> },
  TERMINATED: { label: 'Terminated', color: '#b91c1c', bg: '#fef2f2', icon: <StopOutlined /> },
  FAILED: { label: 'Failed', color: '#b91c1c', bg: '#fef2f2', icon: <StopOutlined /> }
};

function requestScheduledMocks() {
  return api.get('/api/exams/mock/me/scheduled');
}

let initialScheduledMocksRequest = null;
function getInitialScheduledMocks() {
  if (!initialScheduledMocksRequest) {
    initialScheduledMocksRequest = requestScheduledMocks().finally(() => {
      initialScheduledMocksRequest = null;
    });
  }
  return initialScheduledMocksRequest;
}

export default function StudentMilvenMocks() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [mockExams, setMockExams] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [activeConflict, setActiveConflict] = useState(null);
  const mountedRef = useRef(true);
  const initialLoadStartedRef = useRef(false);

  const loadData = useCallback(async (retry = false) => {
    setLoading(true);
    setLoadError(null);

    try {
      const response = retry ? requestScheduledMocks() : getInitialScheduledMocks();
      const { data } = await response;
      if (!mountedRef.current) return;
      setMockExams(Array.isArray(data?.mockExams) ? data.mockExams : []);
    } catch (err) {
      if (!mountedRef.current) return;
      console.error('Failed to load Milven mock exams:', err);
      setLoadError(err?.response?.data?.error || err?.message || 'Failed to load Milven mock exams');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!initialLoadStartedRef.current) {
      initialLoadStartedRef.current = true;
      loadData();
    }
    return () => { mountedRef.current = false; };
  }, [loadData]);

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
        loadData(true);
      }
    }
  };

  const cancelMock = (mockExamId) => {
    Modal.confirm({
      title: 'Cancel assigned mock exam?',
      content: 'This will cancel only your assigned mock exam and release any active examination lock.',
      okText: 'Cancel Exam',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.post(`/api/exams/mock/${mockExamId}/cancel`);
          message.success('Mock exam cancelled');
          loadData(true);
        } catch (err) {
          message.error(err?.response?.data?.error || 'Failed to cancel mock exam');
        }
      }
    });
  };

  const getSessionStep = (status) => {
    if (status === 'SCHEDULED' || status === 'PENDING') return 0;
    if (status === 'SESSION1') return 0;
    if (status === 'BREAK') return 1;
    if (status === 'SESSION2') return 2;
    if (status === 'COMPLETED') return 3;
    return 0;
  };

  return (
    <div className="mock-exams-page">
      {/* Header */}
      <div className="mock-exams-header">
        <div className="mock-exams-header-main">
          <span className="mock-exams-header-icon" aria-hidden="true">
            <SolutionOutlined />
          </span>
          <div className="mock-exams-header-copy">
            <span className="mock-exams-eyebrow">Assigned Mock Examinations</span>
            <Typography.Title level={4} className="mock-exams-title">Milven Mock Exams</Typography.Title>
            <Typography.Text className="mock-exams-description">
              Mock exams assigned by your course administrator
            </Typography.Text>
          </div>
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive" className="border-red-200 bg-red-50 text-red-900">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load mock exams</AlertTitle>
          <AlertDescription>
            <p>We couldn't retrieve your assigned mock examinations. Please try again.</p>
            <UiButton
              variant="outline"
              size="sm"
              onClick={() => loadData(true)}
              disabled={loading}
              className="mt-3 border-red-300 bg-white text-red-800 hover:bg-red-100 hover:text-red-900"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Retrying...' : 'Retry'}
            </UiButton>
          </AlertDescription>
        </Alert>
      )}

      {/* Mock Exams List */}
      {loading && mockExams.length === 0 ? (
        <div className="grid grid-cols-1 gap-3" aria-busy="true" aria-label="Loading mock exams">
          {[0, 1].map((item) => (
            <UiCard key={item} className="overflow-hidden rounded-2xl border-slate-200 bg-white shadow-md">
              <div className="border-b border-slate-100 p-6">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-1/4" />
                  </div>
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
              </div>
              <div className="space-y-4 p-6">
                <Skeleton className="h-16 w-full rounded-xl" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  {[0, 1, 2, 3].map((step) => <Skeleton key={step} className="h-12 w-full rounded-lg" />)}
                </div>
                <Skeleton className="h-10 w-40 rounded-xl" />
              </div>
            </UiCard>
          ))}
        </div>
      ) : mockExams.length === 0 ? (
        loadError ? null : (
          <Card className="mock-exam-empty-card border border-slate-200 text-center shadow-sm" style={{ borderRadius: 10 }}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <div className="space-y-3">
                  <Typography.Text className="text-slate-500 block text-base">No Milven mock exams yet</Typography.Text>
                  <Typography.Text className="text-slate-400 block text-sm">
                    Your administrator will assign mock exams here when they are available.
                  </Typography.Text>
                </div>
              }
            />
          </Card>
        )
      ) : (
        <AnimatePresence>
          <div className="mock-exam-list">
            {mockExams.map((mock, idx) => {
              const sc = STATUS_CONFIG[mock.status] || STATUS_CONFIG.PENDING;
              const lvl = mock.course?.level;
              const isVignetteExam = lvl === 'LEVEL2' || lvl === 'LEVEL3';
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
              const currentStep = getSessionStep(mock.status);
              const identity = getMockExamCardIdentity(mock);
              const assignedBy = getAssignedByLabel(mock);
              const metaDate = `Assigned ${formatDate(mock.createdAt)}${assignedBy ? ` by ${assignedBy}` : ''}`;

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
                    {/* Header bar */}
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
                        <Tag className="mock-exam-pill" style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd' }}>
                          Milven Mock
                        </Tag>
                        <Tag className="mock-exam-pill" style={{ background: sc.bg, color: sc.color, border: `1px solid ${sc.color}40` }}>
                          {sc.label}
                        </Tag>
                      </div>
                    </div>

                    {/* Completed score columns */}
                    {mock.status === 'COMPLETED' && (
                      <div className="mock-exam-card-body">
                        <MockExamScoreGrid mock={mock} />
                      </div>
                    )}

                    {(mock.status !== 'COMPLETED' && isTerminalMockStatus(mock.status)) && (
                      <div className="mock-exam-card-body">
                        <div className="mock-exam-notice border border-slate-200 bg-slate-50 text-slate-600">
                          <strong>{sc.label}</strong>
                          {mock.statusReason ? ` · ${String(mock.statusReason).replaceAll('_', ' ').toLowerCase()}` : ''}
                          {mock.availableUntil ? ` · ${formatDateTime(mock.availableUntil)}` : ''}
                        </div>
                      </div>
                    )}

                    {/* Active body */}
                    {mock.status !== 'COMPLETED' && mock.status !== 'CANCELLED' && !isTerminalMockStatus(mock.status) && (
                      <div className="mock-exam-card-body">
                        <CompactSessionTimeline
                          steps={[
                            { title: 'S1', description: `${s1Count} ${countLabel} · ${mock.session1Minutes} min` },
                            { title: 'Break', description: `${mock.breakMinutes} min` },
                            { title: 'S2', description: `${s2Count} ${countLabel} · ${mock.session2Minutes} min` },
                            { title: 'Results' }
                          ]}
                          current={currentStep}
                        />

                        {(mock.availableFrom || mock.availableUntil) && (mock.status === 'PENDING' || mock.status === 'SCHEDULED') && (() => {
                          const now = new Date();
                          const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                          const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                          const notYet = from && now < from;
                          const expired = until && now > until;
                          if (notYet) return <div className="mock-exam-notice border border-amber-200 bg-amber-50 text-amber-700">Available from <strong>{formatDateTime(mock.availableFrom)}</strong></div>;
                          if (expired) return <div className="mock-exam-notice border border-red-200 bg-red-50 text-red-600">This exam expired on <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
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
                                Start Session 1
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
                          {!isTerminalMockStatus(mock.status) && (
                            <Button danger size="small" onClick={() => cancelMock(mock.id)} className="ml-auto">
                              Cancel
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </AnimatePresence>
      )}

      <ActiveExamConflictModal
        open={Boolean(activeConflict)}
        conflict={activeConflict}
        onClose={() => setActiveConflict(null)}
        onCancelled={() => { setActiveConflict(null); loadData(true); }}
      />
    </div>
  );
}
