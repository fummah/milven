import React, { useEffect, useMemo, useState } from 'react';
import { Card, Space, Button, Typography, Empty, Row, Col, Tag, Spin, Modal } from 'antd';
import {
  ReadOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, CreditCardOutlined,
  BookOutlined, ShoppingCartOutlined, RiseOutlined, TrophyOutlined, FileTextOutlined, CalendarOutlined,
  PlayCircleOutlined, ArrowRightOutlined, LineChartOutlined, DashboardOutlined, AimOutlined,
  QuestionCircleOutlined, FunctionOutlined, ExperimentOutlined, SnippetsOutlined, StarOutlined,
  ExclamationCircleOutlined, ThunderboltOutlined, RightOutlined, InfoCircleOutlined, FilePptOutlined
} from '@ant-design/icons';
import { api } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import { MilvenPageHeader } from '../../components/ui/MilvenUI';
import { StatCard, Progress as MilvenProgress } from '../../components/ui/stat-card';
import { MilvenChart } from '../../components/ui/milven-chart';
import { Card as UiCard } from '../../components/ui/card';
import { Badge as UiBadge } from '../../components/ui/badge';
import { toast } from 'sonner';
import {
  Gauge, Target, Clock3, LineChart, BookOpen, CircleHelp, FlaskConical, FunctionSquare,
  StickyNote, Presentation, Sparkles, CalendarCheck2, CalendarDays, ArrowUpRight, ArrowRight, Layers3, PlayCircle, FileText, Trophy,
  ChevronRight, AlertTriangle, CheckCircle2, Info, TrendingUp
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LearningResourcesCard } from '../../components/student/LearningResourcesCard.jsx';
import {
  formatVolumePercent,
  getVolumeFillPercent,
  getVolumeTone,
  isVolumeAttempted,
  sortDashboardVolumes
} from '../../lib/volumePerformance.js';
import { formatExamDateValue, getExamCountdown, getExamDateRecommendation, readExamDate, writeExamDate } from '../../lib/examDate.js';
import { DatePicker } from '../../components/ui/date-picker';
import './student-dashboard.css';

/* ── helpers ─────────────────────────────────────────── */
function formatPrice(priceCents, interval) {
  if (!priceCents) return 'Free';
  const amount = (priceCents / 100).toFixed(2);
  const period = interval === 'MONTHLY' ? '/month' : interval === 'YEARLY' ? '/year' : '';
  return `$${amount}${period}`;
}
function formatInterval(interval) {
  if (!interval) return null;
  return { ONE_TIME: 'One-off', MONTHLY: 'Monthly', YEARLY: 'Yearly' }[interval] || interval;
}
function formatCountdown(ms) {
  if (ms <= 0) return null;
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0 || parts.length === 0) parts.push(`${m}m`);
  return parts.join(' ');
}
function formatExamDuration(minutes) {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h}h ${m} min` : `${h}h`;
  }
  return `${minutes} min`;
}

/* ── Dashboard colors ───────────────────────────────── */
const NAVY = '#0f172a';
const NAVY_LIGHT = '#1e3a5f';

/* ════════════════════════════════════════════════════════ */
export function StudentDashboard() {
  const [loading, setLoading] = useState(false);
  const [courses, setCourses] = useState([]);
  const [subs, setSubs] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [browseCourses, setBrowseCourses] = useState([]);
  const [subscribingId, setSubscribingId] = useState(null);
  const [examsByCourse, setExamsByCourse] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const [startingExamId, setStartingExamId] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [volumeTab, setVolumeTab] = useState('weakest');
  const [expandedVolumes, setExpandedVolumes] = useState(() => new Set());
  const [readinessModalOpen, setReadinessModalOpen] = useState(false);
  const [examDateModalOpen, setExamDateModalOpen] = useState(false);
  const [examDate, setExamDate] = useState(null);
  const [examDateDraft, setExamDateDraft] = useState('');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Current user from localStorage
  const currentUser = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('currentUser') || '{}'); } catch { return {}; }
  }, []);
  const userName = currentUser?.firstName || currentUser?.name?.split(' ')[0] || 'Student';
  const userLevel = currentUser?.level || 'LEVEL1';
  const levelLabel = userLevel === 'LEVEL1' ? 'CFA Level I' : userLevel === 'LEVEL2' ? 'CFA Level II' : userLevel === 'LEVEL3' ? 'CFA Level III' : userLevel;

  /* ── data loading ──────────────────────────────────── */
  const load = async () => {
    setLoading(true);
    try {
      const [c, s, p] = await Promise.all([
        api.get('/api/learning/me/courses'),
        api.get('/api/billing/subscriptions'),
        api.get('/api/billing/purchases').catch(() => ({ data: { purchases: [] } }))
      ]);
      setCourses(c.data.courses || []);
      setSubs((s.data.subscriptions || []).filter(x => x.status !== 'canceled'));
      setPurchases(p.data?.purchases || []);
    } catch {
      setCourses([]);
    } finally {
      setLoading(false);
    }
  };

  const loadAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const { data } = await api.get('/api/exams/analytics/me');
      setAnalytics(data);
    } catch {
      setAnalytics({ hasData: false });
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const hasSubscriptionOrPurchase = useMemo(() => {
    const hasSub = (subs || []).some(s => (s.status || '').toLowerCase() === 'active' || (s.status || '').toLowerCase() === 'past_due');
    const hasPurchase = (purchases || []).length > 0;
    return hasSub || hasPurchase;
  }, [subs, purchases]);

  useEffect(() => {
    if (loading || hasSubscriptionOrPurchase) { setBrowseCourses([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get('/api/learning/courses/browse');
        if (!cancelled) setBrowseCourses((data.courses || []).slice(0, 5));
      } catch { if (!cancelled) setBrowseCourses([]); }
    })();
    return () => { cancelled = true; };
  }, [loading, hasSubscriptionOrPurchase]);

  useEffect(() => { load(); loadAnalytics(); }, []);

  const enrolledCourseIds = useMemo(() => (courses || []).map(c => c.courseId).filter(Boolean), [courses]);

  useEffect(() => {
    (async () => {
      const obj = {};
      try {
        const { data } = await api.get('/api/exams/public');
        const allExams = data.exams || [];
        const examsByCourseMap = {};
        const studentExams = [];
        allExams.forEach(exam => {
          if (exam.createdById) { studentExams.push(exam); }
          else if (exam.courseId && enrolledCourseIds.includes(exam.courseId)) {
            if (!examsByCourseMap[exam.courseId]) examsByCourseMap[exam.courseId] = [];
            examsByCourseMap[exam.courseId].push(exam);
          }
        });
        enrolledCourseIds.forEach(cid => { obj[cid] = examsByCourseMap[cid] || []; });
        if (studentExams.length > 0) {
          try {
            const { data: attemptsData } = await api.get('/api/exams/attempts/me');
            const attempts = attemptsData?.attempts || [];
            const attemptsByExam = {};
            attempts.forEach(a => {
              if (studentExams.some(e => e.id === a.examId)) {
                if (!attemptsByExam[a.examId]) attemptsByExam[a.examId] = [];
                attemptsByExam[a.examId].push(a);
              }
            });
            studentExams.forEach(exam => {
              exam.attempts = attemptsByExam[exam.id] || [];
              exam.hasAttempts = (attemptsByExam[exam.id] || []).length > 0;
              exam.latestAttempt = (attemptsByExam[exam.id] || []).sort((a, b) =>
                new Date(b.startedAt || 0) - new Date(a.startedAt || 0)
              )[0];
            });
          } catch {}
          obj['_my_custom'] = studentExams;
        }
      } catch {}
      setExamsByCourse(obj);
    })();
  }, [enrolledCourseIds.join(',')]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  /* ── derived data ──────────────────────────────────── */
  const continueLearningCourses = useMemo(
    () => (courses || []).filter(c => c.enrollmentStatus !== 'COMPLETED'),
    [courses]
  );

  // Top course to resume
  const resumeCourse = useMemo(() => {
    if (!continueLearningCourses.length) return null;
    // Pick the one with most recent progress or first
    return [...continueLearningCourses].sort((a, b) => {
      const da = a.lastUpdated ? new Date(a.lastUpdated).getTime() : 0;
      const db = b.lastUpdated ? new Date(b.lastUpdated).getTime() : 0;
      return db - da;
    })[0];
  }, [continueLearningCourses]);

  const resourceCourseId = useMemo(() => {
    const matchingLevel = (courses || []).find(course => course.level === userLevel && (course.courseId || course.id));
    return matchingLevel?.courseId || matchingLevel?.id || resumeCourse?.courseId || courses?.[0]?.courseId || courses?.[0]?.id || null;
  }, [courses, userLevel, resumeCourse]);

  useEffect(() => {
    setExamDate(readExamDate(currentUser?.id));
  }, [currentUser?.id]);

  const totalAttempts = analytics?.completedExams ?? analytics?.totalAttempts ?? 0;
  const readinessAvailable = analytics?.readinessAvailable === true && analytics?.readinessScore != null;
  const accuracyAvailable = analytics?.questionAccuracy != null && Number.isFinite(Number(analytics.questionAccuracy));
  const mockAverageAvailable = analytics?.mockExamAverage != null && Number.isFinite(Number(analytics.mockExamAverage));
  const recommendations = analytics?.recommendations || [];
  const milestones = analytics?.milestones || null;
  const encouragement = milestones?.encouragement || null;
  const nextMilestone = useMemo(() => {
    if (!milestones?.items?.length) return null;
    if (milestones.status === 'achieved') return milestones.items.find(item => item.achieved) || milestones.items[0];
    const incomplete = milestones.items.filter(item => !item.achieved);
    return incomplete.sort((a, b) => {
      const aTarget = Number(a.target) || 1;
      const bTarget = Number(b.target) || 1;
      return (Number(b.current || 0) / bTarget) - (Number(a.current || 0) / aTarget);
    })[0] || milestones.items[0];
  }, [milestones]);
  const nextMilestoneProgress = nextMilestone && Number(nextMilestone.target) > 0
    ? Math.max(0, Math.min(100, Math.round((Number(nextMilestone.current || 0) / Number(nextMilestone.target)) * 100)))
    : 0;
  const recentScoreTrend = useMemo(() => analytics?.scoreTrend || [], [analytics]);
  const examCountdown = useMemo(() => getExamCountdown(examDate), [examDate]);
  const weakestAreaName = recommendations[0]?.moduleName || recommendations[0]?.volumeName || 'your weakest volume';
  const examCountdownAdvice = getExamDateRecommendation(examCountdown?.daysRemaining ?? null, weakestAreaName);

  const openExamDateModal = () => {
    setExamDateDraft(examDate || '');
    setExamDateModalOpen(true);
  };

  const saveExamDate = () => {
    const normalized = formatExamDateValue(examDateDraft || null);
    writeExamDate(currentUser?.id, normalized || null);
    setExamDate(normalized || null);
    setExamDateModalOpen(false);
  };

  // Upcoming mock exams
  const upcomingMockExam = useMemo(() => {
    const currentTime = new Date(now);
    let nearest = null;
    (courses || []).forEach(c => {
      if (!c.courseId) return;
      const courseExams = examsByCourse[c.courseId] || [];
      courseExams.forEach(exam => {
        if (!exam.type || exam.type === 'MOCK') {
          const start = exam.startAt ? new Date(exam.startAt) : null;
          if (start && start > currentTime) {
            if (!nearest || start < new Date(nearest.startAt)) nearest = { ...exam, courseName: c.name, courseLevel: c.level };
          }
        }
      });
    });
    return nearest;
  }, [courses, examsByCourse, now]);

  // Available exams count
  const examItems = useMemo(() => {
    const items = [];
    const currentTime = new Date(now);
    (courses || []).forEach(c => {
      if (!c.courseId) return;
      (examsByCourse[c.courseId] || []).forEach(exam => {
        const startDate = exam.startAt ? new Date(exam.startAt) : null;
        const endDate = exam.endAt ? new Date(exam.endAt) : null;
        const isPending = startDate && currentTime < startDate;
        const isReady = (!startDate || currentTime >= startDate) && (!endDate || currentTime <= endDate);
        if (isPending || isReady) items.push({ exam, course: c, examStatus: isPending ? 'pending' : 'ready' });
      });
    });
    return items;
  }, [courses, examsByCourse, now]);

  const nextExamEntry = useMemo(() => {
    if (upcomingMockExam) {
      return { ...upcomingMockExam, scheduleLabel: 'Upcoming mock exam' };
    }
    const ready = examItems.find(item => item.examStatus === 'ready') || examItems[0];
    if (!ready) return null;
    return {
      ...ready.exam,
      courseName: ready.course?.name,
      scheduleLabel: ready.examStatus === 'ready' ? 'Ready now' : 'Opening soon'
    };
  }, [upcomingMockExam, examItems]);

  // Volume performance sorted for the dashboard hierarchy
  const sortedVolumes = useMemo(() => {
    const volumes = Array.isArray(analytics?.volumePerformance) ? analytics.volumePerformance : [];
    return sortDashboardVolumes(volumes, volumeTab);
  }, [analytics?.volumePerformance, volumeTab]);

  const volumeGroups = useMemo(() => {
    if (analytics?.level !== 'LEVEL3') return [{ key: 'all', label: null, volumes: sortedVolumes }];
    const pathwayName = analytics?.level3?.pathway?.name;
    return [
      { key: 'core', label: 'Core', volumes: sortedVolumes.filter(volume => !volume.isPathway) },
      {
        key: 'pathway',
        label: pathwayName ? `Selected Pathway · ${pathwayName}` : 'Selected Pathway',
        volumes: sortedVolumes.filter(volume => volume.isPathway)
      }
    ].filter(group => group.volumes.length > 0);
  }, [sortedVolumes, analytics?.level, analytics?.level3?.pathway?.name]);

  const toggleVolume = (volumeId) => {
    setExpandedVolumes((previous) => {
      const next = new Set(previous);
      if (next.has(volumeId)) next.delete(volumeId);
      else next.add(volumeId);
      return next;
    });
  };

  const selectVolumeTab = (tab) => {
    setVolumeTab(tab);
    setExpandedVolumes(new Set());
  };

  const startExam = async (examId) => {
    if (!examId) return;
    setStartingExamId(examId);
    try {
      const { data } = await api.post(`/api/exams/${examId}/attempts`, {});
      const attemptId = data?.attempt?.id;
      if (attemptId) navigate(`/student/exams/take/${attemptId}`);
      else toast.error('Could not start exam');
    } catch (e) { toast.error(e?.response?.data?.error || 'Could not start exam'); }
    finally { setStartingExamId(null); }
  };

  const handleSubscribe = async (course) => {
    setSubscribingId(course.id);
    try {
      const res = await api.post(`/api/learning/courses/${course.id}/enroll`);
      if (res.data.enrolled) { toast.success(`Enrolled in ${course.name}`); load(); setBrowseCourses(prev => prev.filter(c => c.id !== course.id)); return; }
      if (res.data.requiresPayment && res.data.productId) {
        const checkout = await api.post('/api/billing/checkout-session', {
          productId: res.data.productId,
          successUrl: `${window.location.origin}/student?session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${window.location.origin}/student`
        });
        if (checkout.data?.url) { window.location.href = checkout.data.url; return; }
        toast.error('Unable to start checkout');
      }
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to subscribe'); }
    finally { setSubscribingId(null); }
  };

  // Stripe success callback
  const stripeSessionId = searchParams.get('session_id');
  useEffect(() => {
    if (!stripeSessionId) return;
    let cancelled = false;
    (async () => {
      try {
        await api.post('/api/billing/checkout-success', { session_id: stripeSessionId });
        if (!cancelled) { toast.success('Payment recorded. You are now enrolled.'); setSearchParams({}, { replace: true }); load(); }
      } catch (err) { if (!cancelled) toast.error(err.response?.data?.error || 'Failed to record payment'); setSearchParams({}, { replace: true }); }
    })();
    return () => { cancelled = true; };
  }, [stripeSessionId]);

  /* ═══════════════════════ RENDER ═══════════════════════ */
  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {loading ? (
        <Card style={{ borderRadius: 16, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin size="large" tip="Loading your dashboard…" />
        </Card>
      ) : !hasSubscriptionOrPurchase ? (
        /* ──────────── NOT SUBSCRIBED — browse courses ──────────── */
        <Space direction="vertical" size={24} style={{ width: '100%' }}>
          <div>
            <Typography.Title level={2} style={{ margin: 0, color: NAVY }}>Welcome, {userName}!</Typography.Title>
            <Typography.Text type="secondary">Subscribe to a course to unlock your personalised dashboard.</Typography.Text>
          </div>
          <Card style={{ borderRadius: 12 }}>
            <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 48, height: 48, borderRadius: 12, background: `linear-gradient(135deg, ${NAVY}, ${NAVY_LIGHT})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <BookOutlined style={{ fontSize: 24, color: '#fff' }} />
              </div>
              <div>
                <Typography.Title level={4} style={{ color: NAVY, margin: 0 }}>Get Started with Your Learning Journey</Typography.Title>
                <Typography.Text type="secondary">Subscribe to a course to unlock all learning materials and exams</Typography.Text>
              </div>
            </div>
            <Typography.Text strong style={{ display: 'block', marginBottom: 12, color: NAVY }}>Top courses to subscribe</Typography.Text>
            <Row gutter={[12, 12]}>
              {browseCourses.length === 0 && <Col span={24}><Empty description="No courses available to subscribe" /></Col>}
              {browseCourses.map((course) => (
                <Col xs={24} key={course.id}>
                  <Card size="small" style={{ borderRadius: 12, boxShadow: '0 2px 12px rgba(16,37,64,0.08)' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                      <div style={{ flex: '1 1 200px' }}>
                        <Space align="start" size={12}>
                          <div style={{ width: 48, height: 48, borderRadius: 10, background: `linear-gradient(135deg, ${NAVY}, ${NAVY_LIGHT})`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <BookOutlined style={{ fontSize: 24, color: '#fff' }} />
                          </div>
                          <div>
                            <Typography.Text strong style={{ fontSize: 16 }}>{course.name}</Typography.Text>
                            <div style={{ marginTop: 4 }}>
                              <Tag>{course.level}</Tag>
                              {course.isFree && <Tag color="green">Free</Tag>}
                              {course.product && <Tag color="blue">{formatPrice(course.product.priceCents, course.product.interval)}</Tag>}
                            </div>
                            {course.description && <Typography.Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 6 }}>{String(course.description).slice(0, 120)}{String(course.description).length > 120 ? '…' : ''}</Typography.Text>}
                          </div>
                        </Space>
                      </div>
                      <Button type="primary" icon={<ShoppingCartOutlined />} loading={subscribingId === course.id} onClick={() => handleSubscribe(course)} size="large"
                        style={{ background: `linear-gradient(135deg, ${NAVY}, ${NAVY_LIGHT})`, border: 'none' }}>
                        {course.isFree ? 'Enroll for free' : 'Subscribe'}
                      </Button>
                    </div>
                  </Card>
                </Col>
              ))}
            </Row>
            <div style={{ marginTop: 12, textAlign: 'center' }}>
              <Button type="link" onClick={() => navigate('/student/courses')}>View all courses</Button>
            </div>
          </Card>
        </Space>
      ) : (
        /* ──────────── SUBSCRIBED — full dashboard ──────────── */
        <Space direction="vertical" size={14} style={{ width: '100%' }}>
          <div className="student-dashboard-page">

            {/* Header */}
            <MilvenPageHeader
              eyebrow="Student dashboard"
              title={`Welcome back, ${userName}!`}
              subtitle="Stay consistent. Stay focused. Pass the CFA Exam."
              extra={<UiBadge variant="slate" dot={false} className="student-dashboard-level-badge h-7 px-3 text-[13px] font-semibold">{levelLabel}</UiBadge>}
            />

            {/* Primary actions, examination countdown and readiness explanation */}
            <div className="student-dashboard-action-bar">
              <div className="student-dashboard-exam-date">
                <span className="student-dashboard-exam-date-icon" aria-hidden="true"><CalendarDays className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <strong>{examCountdown ? `Examination date: ${examCountdown.dateLabel}` : 'Examination date not configured'}</strong>
                  <span>
                    {examCountdown
                      ? `${examCountdown.past ? 'Date passed' : examCountdown.today ? 'Today' : `${examCountdown.daysRemaining} day${examCountdown.daysRemaining === 1 ? '' : 's'} remaining`} · ${examCountdownAdvice}`
                      : 'Set your examination date for a countdown and preparation guidance.'}
                  </span>
                </div>
                <Button size="small" onClick={openExamDateModal} className="student-dashboard-date-button">
                  {examCountdown ? 'Update date' : 'Set exam date'}
                </Button>
              </div>
              <div className="student-dashboard-primary-actions">
                <Link
                  to={resumeCourse ? `/student/learning?courseId=${encodeURIComponent(resumeCourse.courseId || resumeCourse.id || '')}` : '/student/courses'}
                  className="student-dashboard-action-link is-primary"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  {resumeCourse ? 'Continue Learning' : 'Browse Courses'}
                </Link>
                <Link to="/student/exams?practice=1" className="student-dashboard-action-link">
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  Start Practice
                </Link>
                <button type="button" className="student-dashboard-action-help" onClick={() => setReadinessModalOpen(true)}>
                  <Info className="h-4 w-4" aria-hidden="true" />
                  How is this calculated?
                </button>
              </div>
            </div>

            {/* ROW 1: Four equal top statistics cards */}
            <div className="student-dashboard-stats grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Exam Readiness"
                value={readinessAvailable ? `${analytics.readinessScore}%` : 'Insufficient data'}
                hint={readinessAvailable
                  ? `Weighted performance indicator · ${analytics.readiness.sampleSize} answers`
                  : `Requires at least ${analytics?.readiness?.minimumSampleSize || 10} answered questions`}
                icon={<Gauge className="h-5 w-5" />}
                tone={!readinessAvailable ? 'navy' : analytics.readinessScore >= 70 ? 'green' : analytics.readinessScore >= 50 ? 'amber' : 'blue'}
                progress={readinessAvailable ? analytics.readinessScore : undefined}
                footer="View readiness report"
                to="/student/comparison"
              />
              <LearningResourcesCard courseId={resourceCourseId} />
              <StatCard
                label="Question Accuracy"
                value={accuracyAvailable ? `${Math.round(analytics.questionAccuracy)}%` : 'Insufficient data'}
                hint={`${Number(analytics?.totalQuestions || 0).toLocaleString('en-US')} questions attempted${accuracyAvailable ? '' : ' · minimum 10 answers'}`}
                icon={<Target className="h-5 w-5" />}
                tone={!accuracyAvailable ? 'navy' : analytics.questionAccuracy >= 70 ? 'green' : analytics.questionAccuracy >= 50 ? 'amber' : 'navy'}
                progress={accuracyAvailable ? analytics.questionAccuracy : undefined}
                footer="View accuracy analysis"
                to="/student/mistakes"
              />
              <StatCard
                label="Exams Completed"
                value={totalAttempts}
                hint={mockAverageAvailable
                  ? `Mock average ${Math.round(analytics.mockExamAverage)}% · eligible completed exams only`
                  : 'No eligible mock average yet · completed exams only'}
                icon={<LineChart className="h-5 w-5" />}
                tone={milestones?.status === 'needs_attention' ? 'amber' : 'navy'}
                progress={nextMilestoneProgress || undefined}
                footer="View exam history"
                to="/student/exams"
              />
            </div>

            {/* ROW 2: Three-column operational cards */}
            <div className="student-dashboard-sections">
              <UiCard className="student-dashboard-card">
                <div className="student-dashboard-card-head">
                  <h3 className="student-dashboard-card-title">Resume Learning</h3>
                  <span className="student-dashboard-card-icon is-navy" aria-hidden="true"><BookOpen className="h-5 w-5" /></span>
                </div>
                {resumeCourse ? (
                  <>
                    <p className="student-dashboard-resume-course">{resumeCourse.name}</p>
                    <p className="student-dashboard-card-copy">Open your Milven slides, notes, summaries and formula book for this course.</p>
                    <div className="student-dashboard-card-footer">
                      <Button
                        type="primary"
                        block
                        className="student-dashboard-primary-action"
                        icon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                        iconPosition="end"
                        onClick={() => navigate(`/student/learning?courseId=${encodeURIComponent(resumeCourse.courseId || resumeCourse.id || '')}`)}
                      >
                        Continue Learning
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="student-dashboard-card-copy">No courses in progress yet. Browse courses to unlock your learning resources.</p>
                    <div className="student-dashboard-card-footer">
                      <Button
                        type="primary"
                        block
                        className="student-dashboard-primary-action"
                        icon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                        iconPosition="end"
                        onClick={() => navigate('/student/courses')}
                      >
                        Browse Courses
                      </Button>
                    </div>
                  </>
                )}
              </UiCard>

              <UiCard className="student-dashboard-card">
                <div className="student-dashboard-card-head">
                  <h3 className="student-dashboard-card-title">Today's Practice</h3>
                  <span className="student-dashboard-card-icon is-blue" aria-hidden="true"><CircleHelp className="h-5 w-5" /></span>
                </div>
                <div className="student-dashboard-practice-list">
                  {recommendations.length > 0 ? recommendations.slice(0, 3).map((rec, index) => {
                    const primaryAction = rec.actions?.find(action => action.type === 'practice') || rec.actions?.[0];
                    const notesAction = rec.actions?.find(action => action.type === 'notes');
                    const RecIcon = index === 0 ? Target : index === 1 ? Layers3 : FileText;
                    return (
                      <div key={rec.id || index} className="student-dashboard-recommendation-row">
                        <span className="student-dashboard-practice-icon" aria-hidden="true"><RecIcon className="h-4 w-4" /></span>
                        <div className="student-dashboard-recommendation-copy">
                          <strong>{rec.title}</strong>
                          <span>{rec.description}</span>
                          {rec.availableQuestions > 0 && (
                            <small>{rec.availableQuestions} question{rec.availableQuestions === 1 ? '' : 's'} available{rec.questionType ? ` · ${rec.questionType.replaceAll('_', ' ').toLowerCase()}` : ''}</small>
                          )}
                        </div>
                        <div className="student-dashboard-recommendation-actions">
                          {primaryAction && (
                            <Link to={primaryAction.path} className="student-dashboard-recommendation-link">
                              {primaryAction.type === 'practice' ? 'Practice Now' : 'Open'}
                            </Link>
                          )}
                          {notesAction && notesAction.path !== primaryAction?.path && (
                            <Link to={notesAction.path} className="student-dashboard-recommendation-secondary-link">Notes</Link>
                          )}
                        </div>
                      </div>
                    );
                  }) : (
                    <p className="student-dashboard-card-copy">Your practice recommendations will appear after your course curriculum is available.</p>
                  )}
                </div>
                <div className="student-dashboard-card-footer">
                  <Link to="/student/exams?practice=1" className="student-dashboard-primary-link">
                    Open Practice Builder <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </UiCard>

              <div className="student-dashboard-stack">
                <UiCard className="student-dashboard-card">
                  <div className="student-dashboard-card-head">
                    <h3 className="student-dashboard-card-title">
                      {milestones?.status === 'achieved' ? 'Quality Milestone Achieved' : milestones?.status === 'needs_attention' ? 'Performance Focus' : 'Next Quality Milestone'}
                    </h3>
                    <span className="student-dashboard-card-icon is-gold" aria-hidden="true"><Trophy className="h-5 w-5" /></span>
                  </div>
                  <p className="student-dashboard-milestone-title">{milestones?.title || 'Complete an eligible examination'}</p>
                  <p className={`student-dashboard-milestone-status${milestones?.status === 'needs_attention' ? ' is-pending' : ''}`}>
                    {milestones?.message || 'Complete an eligible examination to begin tracking quality milestones.'}
                  </p>
                  {nextMilestone && Number(nextMilestone.target) > 0 && (
                    <MilvenProgress
                      value={nextMilestoneProgress}
                      barClassName={milestones?.status === 'achieved' ? 'from-[#16a34a] to-[#4ade80]' : milestones?.status === 'needs_attention' ? 'from-[#d97706] to-[#fbbf24]' : 'from-[#102540] to-[#1e3a5f]'}
                    />
                  )}
                  <p className="student-dashboard-milestone-hint" style={{ marginTop: 8 }}>
                    {encouragement?.message || 'Recommendations use your eligible examination results, not attempt volume alone.'}
                  </p>
                </UiCard>

                <UiCard className="student-dashboard-card">
                  <div className="student-dashboard-card-head">
                    <h3 className="student-dashboard-card-title">Exams &amp; Mock Schedule</h3>
                    <span className="student-dashboard-card-icon is-navy" aria-hidden="true"><CalendarCheck2 className="h-5 w-5" /></span>
                  </div>
                  {nextExamEntry ? (
                    <div className="student-dashboard-upcoming-item">
                      <span className="student-dashboard-upcoming-mark" aria-hidden="true"><CalendarCheck2 className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <strong>{nextExamEntry.name}</strong>
                        <span>{nextExamEntry.courseName || nextExamEntry.scheduleLabel}</span>
                        <span>
                          {nextExamEntry.startAt ? formatDateTime(nextExamEntry.startAt) : nextExamEntry.scheduleLabel || 'Ready now'}
                          {nextExamEntry.timeLimitMinutes ? ` · ${formatExamDuration(nextExamEntry.timeLimitMinutes)}` : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="student-dashboard-upcoming-empty">No upcoming mock or available exam is scheduled.</p>
                  )}
                  <div className="student-dashboard-card-footer">
                    <Link to={nextExamEntry ? '/student/exams' : '/student/mock-exams'} className="student-dashboard-card-link">
                      {nextExamEntry ? 'View available exams' : 'Start a Mock'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </UiCard>
              </div>
            </div>

            {/* ROW 3: Deeper performance and quick access */}
            <Row gutter={[12, 12]}>
              {/* Volume Performance */}
              <Col xs={24} lg={12} xl={8}>
                <UiCard className="student-dashboard-panel student-volume-panel h-full border-border bg-white shadow-milven">
                  <div className="p-5">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="student-volume-heading-icon" aria-hidden="true">
                          <Layers3 className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#102540]">Volume Performance</p>
                          <p className="text-[11px] text-muted-foreground">Based on your examination results</p>
                        </div>
                      </div>
                    </div>
                    {analytics?.level === 'LEVEL3' && analytics?.level3 && (
                      <div className="student-dashboard-l3-strip" aria-label="Level III examination performance">
                        <div>
                          <span>Item-set accuracy</span>
                          <strong>{formatVolumePercent(analytics.level3.itemSet)}</strong>
                        </div>
                        <div>
                          <span>Constructed response</span>
                          <strong>{formatVolumePercent(analytics.level3.constructedResponse)}</strong>
                          <small>
                            {analytics.level3.constructedResponse.earned || 0} / {analytics.level3.constructedResponse.total || 0} points
                            {(analytics.level3.constructedResponse.pendingCount || 0) > 0 ? ` · ${analytics.level3.constructedResponse.pendingCount} pending grading` : ''}
                          </small>
                        </div>
                      </div>
                    )}
                    <div className="student-volume-tabs mb-3" role="tablist" aria-label="Volume performance filter">
                      {['weakest', 'strongest'].map(tab => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={volumeTab === tab}
                          onClick={() => selectVolumeTab(tab)}
                          className={`student-volume-tab${volumeTab === tab ? ' is-active' : ''}`}
                        >
                          {tab === 'weakest' ? 'Weakest volumes' : 'Strongest volumes'}
                        </button>
                      ))}
                    </div>
                    {sortedVolumes.length > 0 ? (
                      volumeGroups.map(group => (
                        <div key={group.key} className="student-dashboard-volume-group">
                          {group.label && <p className="student-dashboard-volume-group-label">{group.label}</p>}
                          <div className="student-volume-list">
                        {group.volumes.map((volume, volumeIndex) => {
                          const volumeId = volume.id || `${volume.name}-${volumeIndex}`;
                          const chevronId = `dashboard-volume-${volumeId}`;
                          const expanded = expandedVolumes.has(volumeId);
                          const attempted = isVolumeAttempted(volume);
                          const tone = getVolumeTone(volume);
                          const modules = Array.isArray(volume.modules) ? volume.modules : [];
                          return (
                            <div key={volumeId} className={`student-volume-item${expanded ? ' is-expanded' : ''}`}>
                              <button
                                type="button"
                                className="student-volume-toggle"
                                onClick={() => toggleVolume(volumeId)}
                                aria-expanded={expanded}
                                aria-controls={chevronId}
                              >
                                <span className={`student-volume-chevron${expanded ? ' is-expanded' : ''}`} aria-hidden="true">
                                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                                </span>
                                <span className="student-volume-main">
                                  <span className="student-volume-row">
                                    <span className="student-volume-name" title={volume.name}>{volume.name}</span>
                                    {volume.isPathway && <span className="student-volume-pathway-tag">Pathway</span>}
                                    <span className={`student-volume-percent is-${tone}`} aria-label={attempted ? `${formatVolumePercent(volume)} performance` : 'Not attempted'}>
                                      {formatVolumePercent(volume)}
                                    </span>
                                  </span>
                                  <span className="student-volume-track" aria-hidden="true">
                                    <span className={`student-volume-fill is-${tone}`} style={{ width: `${getVolumeFillPercent(volume)}%` }} />
                                  </span>
                                </span>
                              </button>
                              <div id={chevronId} className={`student-volume-modules${expanded ? ' is-expanded' : ''}`} aria-hidden={!expanded}>
                                <div className="student-volume-modules-inner">
                                  <div className="student-volume-modules-list">
                                    {modules.length > 0 ? modules.map((module, moduleIndex) => {
                                      const moduleKey = module.id || `${volumeId}-module-${moduleIndex}`;
                                      const moduleAttempted = isVolumeAttempted(module);
                                      const moduleTone = getVolumeTone(module);
                                      return (
                                        <div key={moduleKey} className="student-volume-module-row">
                                          <div className="student-volume-module-head">
                                            <span className="student-volume-module-name" title={module.name}>{module.name}</span>
                                            <span className={`student-volume-module-percent is-${moduleTone}`} aria-label={moduleAttempted ? `${formatVolumePercent(module)} performance` : 'Not attempted'}>
                                              {formatVolumePercent(module)}
                                            </span>
                                          </div>
                                          <span className="student-volume-track student-volume-track--module" aria-hidden="true">
                                            <span className={`student-volume-fill is-${moduleTone}`} style={{ width: `${getVolumeFillPercent(module)}%` }} />
                                          </span>
                                        </div>
                                      );
                                    }) : (
                                      <p className="student-volume-modules-empty">No learning modules for this volume.</p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="flex h-40 flex-col items-center justify-center gap-2 text-center">
                        <Layers3 className="h-6 w-6 text-[#cbd5e1]" />
                        <p className="text-xs text-muted-foreground">Complete exams to see volume performance</p>
                      </div>
                    )}
                    <Link to="/student/comparison" className="student-volume-analysis-link">
                      View full performance analysis <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </UiCard>
              </Col>

              {/* Score Trend (ApexCharts) */}
              <Col xs={24} lg={12} xl={8}>
                <UiCard className="student-dashboard-panel h-full border-border bg-white shadow-milven">
                  <div className="p-5">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#102540]">Performance Trend</p>
                        <p className="text-[11px] text-muted-foreground">Completed eligible exams in chronological order against the 70% target</p>
                      </div>
                    </div>
                    {!analytics?.hasData || recentScoreTrend.length === 0 ? (
                      <div className="flex h-[200px] flex-col items-center justify-center gap-2 text-center">
                        <Sparkles className="h-6 w-6 text-[#cbd5e1]" />
                        <p className="text-xs text-muted-foreground">Complete an eligible exam to see your trend</p>
                      </div>
                    ) : (
                      <MilvenChart
                        type="line"
                        height={200}
                        loading={analyticsLoading}
                        ariaLabel="Exam score trend chart"
                        series={[
                          { name: 'Your score', data: recentScoreTrend.map(s => s.score) },
                          { name: 'Target', data: recentScoreTrend.map(() => analytics?.targetScore ?? 70) },
                          ...(analytics?.peerTrend?.some(item => item.score != null)
                            ? [{ name: 'Peer average', data: recentScoreTrend.map((_, index) => analytics.peerTrend[index]?.score ?? null) }]
                            : [])
                        ]}
                        options={{
                          colors: ['#1d4ed8', '#16a34a', '#94a3b8'],
                          stroke: { width: [2.5, 2, 2], curve: 'straight', dashArray: [0, 5, 4] },
                          fill: { type: ['solid', 'solid', 'solid'], opacity: [0, 0, 0] },
                          markers: { size: [4, 0, 0], strokeWidth: 2, hover: { size: 6 } },
                          xaxis: {
                            categories: recentScoreTrend.map(s => s.label || `Exam ${s.index}`),
                            labels: { style: { fontSize: '10px', colors: '#94a3b8' } },
                            axisBorder: { show: false },
                            axisTicks: { show: false }
                          },
                          yaxis: { min: 0, max: 100, labels: { formatter: value => `${Math.round(value)}%`, style: { fontSize: '10px', colors: '#94a3b8' } } },
                          grid: { borderColor: '#eef2f7', strokeDashArray: 4 },
                          legend: { position: 'bottom', horizontalAlign: 'left', markers: { size: 5 }, itemMargin: { horizontal: 10 } },
                          tooltip: {
                            x: { formatter: (_value, { dataPointIndex }) => {
                              const item = recentScoreTrend[dataPointIndex];
                              return item ? `${item.label} · ${formatDate(item.date)}` : '';
                            } },
                            y: { formatter: value => value == null ? 'Not available' : `${Math.round(value)}%` }
                          }
                        }}
                      />
                    )}
                    {analytics?.hasData && (
                      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-3">
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Completed</p>
                          <p className="text-base font-bold text-[#102540]">{totalAttempts}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Questions</p>
                          <p className="text-base font-bold text-[#102540]">{analytics.totalQuestions}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Exam Avg</p>
                          <p className="text-base font-bold text-[#102540]">{analytics.examAverage != null ? `${Math.round(analytics.examAverage)}%` : '—'}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </UiCard>
              </Col>

              {/* Quick Access */}
              <Col xs={24} lg={12} xl={8}>
                <UiCard className="student-dashboard-panel h-full border-border bg-white shadow-milven">
                  <div className="p-5">
                    <p className="mb-3 text-sm font-semibold text-[#102540]">Quick Access</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { icon: CircleHelp, label: 'Question Bank', path: '/student/exams', tone: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]' },
                        { icon: FlaskConical, label: 'Mock Exams', path: '/student/mock-exams', tone: 'border-[#ede9fe] bg-[#f5f3ff] text-[#7c3aed]' },
                        { icon: FunctionSquare, label: 'Formula Book', path: '/student/formula-book', tone: 'border-[#dbe3ee] bg-[#f4f7fb] text-[#102540]' },
                        { icon: BookOpen, label: 'My Courses', path: '/student/courses', tone: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]' },
                        { icon: FileText, label: 'Summary Sheets', path: '/student/summary-sheets', tone: 'border-[#cffafe] bg-[#ecfeff] text-[#0891b2]' },
                        { icon: StickyNote, label: 'Notes', path: '/student/module-notes', tone: 'border-[#dcfce7] bg-[#f0fdf4] text-[#16a34a]' },
                        { icon: Presentation, label: 'Milven Slides', path: '/student/slides', tone: 'border-[#fef3c7] bg-[#fffbeb] text-[#d97706]' }
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.path}
                            to={item.path}
                            className="student-dashboard-quick-link group"
                          >
                            <span className={`student-dashboard-quick-icon ${item.tone}`}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="student-dashboard-quick-label">{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </UiCard>
              </Col>
            </Row>
          </div>
        </Space>
      )}

      <Modal
        title="How is Exam Readiness calculated?"
        open={readinessModalOpen}
        onCancel={() => setReadinessModalOpen(false)}
        footer={<Button type="primary" onClick={() => setReadinessModalOpen(false)}>Close</Button>}
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Paragraph className="!mb-0">
            {analytics?.readiness?.formula || 'Exam readiness is a weighted performance indicator built from eligible mock examinations, question accuracy by points and your recent examination average. Components without enough data are excluded rather than treated as zero.'}
          </Typography.Paragraph>
          {analytics?.readiness?.components?.length > 0 ? (
            <div className="student-readiness-breakdown">
              {analytics.readiness.components.map(component => (
                <div key={component.key} className="student-readiness-component">
                  <span>{component.label}</span>
                  <strong>{Math.round(component.value)}%</strong>
                  <small>{component.normalizedWeight}% weight</small>
                </div>
              ))}
            </div>
          ) : (
            <Typography.Text type="secondary">
              Complete at least one eligible examination and answer at least {analytics?.readiness?.minimumSampleSize || 10} questions to calculate readiness.
            </Typography.Text>
          )}
          <Typography.Text type="secondary" className="block text-xs">
            {analytics?.readiness?.limitations || 'Exam readiness is an internal study indicator, not a pass probability or guarantee. It does not use curriculum completion or study hours.'}
          </Typography.Text>
        </Space>
      </Modal>

      <Modal
        title={examDate ? 'Update examination date' : 'Set examination date'}
        open={examDateModalOpen}
        onCancel={() => setExamDateModalOpen(false)}
        onOk={saveExamDate}
        okText="Save exam date"
        cancelText="Cancel"
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            Choose your scheduled CFA examination date. This is stored on this device and used only for your preparation countdown and guidance.
          </Typography.Text>
          <DatePicker
            aria-label="Examination date"
            value={examDateDraft || undefined}
            onChange={(date) => setExamDateDraft(date ? formatExamDateValue(date) : '')}
            placeholder="DD/MM/YYYY"
          />
        </Space>
      </Modal>
    </div>
  );
}
