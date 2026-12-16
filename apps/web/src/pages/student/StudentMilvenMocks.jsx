import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Typography, Tag, Button, Empty, message } from 'antd';
import { SolutionOutlined, PlayCircleOutlined, RightOutlined, TrophyOutlined, ClockCircleOutlined, CheckCircleOutlined, CloseCircleOutlined, PauseCircleOutlined, StopOutlined } from '@ant-design/icons';
import { AlertCircle, ChartColumnIncreasing, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import { getAssignedByLabel } from '../../lib/examAssignment';
import {
  canShowWholeExamResults,
  formatScoreValue,
  getWholeExamResultsPath,
  resolveMockExamScores
} from '../../lib/mockExamResults';
import { motion, AnimatePresence } from 'framer-motion';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Button as UiButton } from '../../components/ui/button';
import { Card as UiCard } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { CompactSessionTimeline, CompactScoreStrip } from '../../components/exam/CompactMockSummary.jsx';

const STATUS_CONFIG = {
  PENDING: { label: 'Not Started', color: '#6366f1', bg: '#eef2ff', icon: <ClockCircleOutlined /> },
  SESSION1: { label: 'Session 1 In Progress', color: '#2563eb', bg: '#eff6ff', icon: <PlayCircleOutlined /> },
  BREAK: { label: 'On Break', color: '#f59e0b', bg: '#fffbeb', icon: <PauseCircleOutlined /> },
  SESSION2: { label: 'Session 2 In Progress', color: '#8b5cf6', bg: '#f5f3ff', icon: <PlayCircleOutlined /> },
  COMPLETED: { label: 'Completed', color: '#16a34a', bg: '#f0fdf4', icon: <CheckCircleOutlined /> },
  CANCELLED: { label: 'Cancelled', color: '#dc2626', bg: '#fef2f2', icon: <StopOutlined /> },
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
      message.error(err.response?.data?.error || 'Failed to start session');
    }
  };

  const getSessionStep = (status) => {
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
            <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center">
              <SolutionOutlined className="text-white text-base" />
            </span>
            Milven Mock Exams
          </Typography.Title>
          <Typography.Text className="text-slate-500">
            Mock exams assigned by your course administrator
          </Typography.Text>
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
          <Card className="border border-slate-200 text-center py-10 shadow-sm" style={{ borderRadius: 12 }}>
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
          <div className="grid grid-cols-1 gap-3">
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
              const resolvedScores = resolveMockExamScores(mock);

              return (
                <motion.div
                  key={mock.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                >
                  <Card
                    className="overflow-hidden rounded-xl border border-slate-200 shadow-sm"
                    styles={{ body: { padding: 0 } }}
                  >
                    {/* Header bar */}
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
                      style={{ background: `linear-gradient(135deg, ${sc.color}12, ${sc.color}06)`, borderBottomColor: `${sc.color}25` }}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg" style={{ color: sc.color }}>{sc.icon}</span>
                        <div>
                          <Typography.Text strong className="text-sm block truncate">{mock.title || mock.course?.name || 'Milven Mock Exam'}</Typography.Text>
                          <Typography.Text className="text-xs text-slate-500">
                            {mock.course?.level} · Assigned {formatDate(mock.createdAt)}
                            {getAssignedByLabel(mock) ? ` by ${getAssignedByLabel(mock)}` : ''}
                          </Typography.Text>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Tag className="!m-0 rounded-full px-2 py-0 text-[10px] font-semibold" style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd' }}>
                          Milven Mock
                        </Tag>
                        <Tag className="!m-0 rounded-full px-2 py-0 text-[10px] font-semibold" style={{ background: sc.bg, color: sc.color, border: `1px solid ${sc.color}40` }}>
                          {sc.label}
                        </Tag>
                      </div>
                    </div>

                    {/* Body */}
                    <div className={mock.status === 'CANCELLED' ? 'hidden' : 'p-4'}>
                      {/* Session progress stepper */}
                      {!['COMPLETED', 'CANCELLED'].includes(mock.status) && (
                        <CompactSessionTimeline
                          steps={[
                            { title: 'S1', description: `${s1Count} ${countLabel} ? ${mock.session1Minutes} min` },
                            { title: 'Break', description: `${mock.breakMinutes} min` },
                            { title: 'S2', description: `${s2Count} ${countLabel} ? ${mock.session2Minutes} min` },
                            { title: 'Results' }
                          ]}
                          current={currentStep}
                        />
                      )}

                      {/* Scores (if completed) */}
                      {mock.status === 'COMPLETED' && (
                        <CompactScoreStrip
                          items={[
                            { label: 'Session 1', value: resolvedScores.session1Score != null ? `${formatScoreValue(resolvedScores.session1Score)}%` : '?', tone: 'text-emerald-600' },
                            { label: 'Session 2', value: resolvedScores.session2Score != null ? `${formatScoreValue(resolvedScores.session2Score)}%` : '?', tone: 'text-blue-600' },
                            { label: 'Overall', value: resolvedScores.totalScore != null ? `${formatScoreValue(resolvedScores.totalScore)}%` : '?', tone: 'text-amber-600' }
                          ]}
                        />
                      )}

                      {/* Availability window notice */}
                      {(mock.availableFrom || mock.availableUntil) && mock.status === 'PENDING' && (() => {
                        const now = new Date();
                        const from = mock.availableFrom ? new Date(mock.availableFrom) : null;
                        const until = mock.availableUntil ? new Date(mock.availableUntil) : null;
                        const notYet = from && now < from;
                        const expired = until && now > until;
                        if (notYet) return <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">Available from <strong>{formatDateTime(mock.availableFrom)}</strong></div>;
                        if (expired) return <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">This exam expired on <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                        if (until) return <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">Available until <strong>{formatDateTime(mock.availableUntil)}</strong></div>;
                        return null;
                      })()}

                      {/* Action buttons */}
                      <div className="flex flex-wrap items-center gap-2">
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
                              Start Session 1
                            </Button>
                          );
                        })()}
                        {mock.status === 'BREAK' && (
                          <Button
                            type="primary"
                            icon={<PlayCircleOutlined />}
                            onClick={() => startSession(mock.id, 2)}
                            className="rounded-lg"
                            style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}
                          >
                            Start Session 2
                          </Button>
                        )}
                        {mock.status === 'COMPLETED' && mock.session1Exam?.attempts?.[0]?.id && (
                          <Button
                            icon={<RightOutlined />}
                            onClick={() => navigate(`/student/exams/result/${mock.session1Exam.attempts[0].id}`)}
                            className="rounded-lg"
                          >
                            Session 1 Results
                          </Button>
                        )}
                        {mock.status === 'COMPLETED' && mock.session2Exam?.attempts?.[0]?.id && (
                          <Button
                            icon={<RightOutlined />}
                            onClick={() => navigate(`/student/exams/result/${mock.session2Exam.attempts[0].id}`)}
                            className="rounded-lg"
                          >
                            Session 2 Results
                          </Button>
                        )}
                        {canShowWholeExamResults(mock) && (
                          <Button
                            type="primary"
                            icon={<ChartColumnIncreasing size={15} strokeWidth={2.2} aria-hidden="true" />}
                            onClick={() => navigate(getWholeExamResultsPath(mock.id))}
                            className="rounded-lg"
                            style={{ background: '#102540', borderColor: '#102540', color: '#fff' }}
                          >
                            Whole Exam Results
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </AnimatePresence>
      )}
    </div>
  );
}
