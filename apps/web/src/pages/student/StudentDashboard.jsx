import React, { useEffect, useMemo, useState } from 'react';
import { Card, Space, Button, Typography, Empty, Row, Col, Tag, Spin } from 'antd';
import {
  ReadOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, CreditCardOutlined,
  BookOutlined, ShoppingCartOutlined, RiseOutlined, TrophyOutlined, FileTextOutlined, CalendarOutlined,
  PlayCircleOutlined, ArrowRightOutlined, LineChartOutlined, DashboardOutlined, AimOutlined,
  QuestionCircleOutlined, FunctionOutlined, ExperimentOutlined, SnippetsOutlined, StarOutlined,
  ExclamationCircleOutlined, ThunderboltOutlined, RightOutlined, InfoCircleOutlined, FilePptOutlined
} from '@ant-design/icons';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/dateFormat';
import { MilvenPageHeader } from '../../components/ui/MilvenUI';
import { StatCard, Progress as MilvenProgress } from '../../components/ui/stat-card';
import { MilvenChart } from '../../components/ui/milven-chart';
import { Card as UiCard } from '../../components/ui/card';
import { Badge as UiBadge } from '../../components/ui/badge';
import { toast } from 'sonner';
import {
  Gauge, Target, Clock3, LineChart, BookOpen, CircleHelp, FlaskConical, FunctionSquare,
  StickyNote, Presentation, Sparkles, CalendarCheck2, ArrowUpRight, ArrowRight, Layers3, PlayCircle, FileText, Trophy,
  ChevronRight
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LearningResourcesCard } from '../../components/student/LearningResourcesCard.jsx';
import {
  formatVolumePercent,
  getVolumeFillPercent,
  getVolumeTone,
  isVolumeAttempted,
  sortDashboardVolumes
} from '../../lib/volumePerformance.js';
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

  // Targeted practice counts are derived from the student's actual accuracy and level.
  const practicePlan = useMemo(() => {
    const accuracy = Math.max(0, Math.min(100, Number(analytics?.avgScore) || 0));
    if (!analytics?.hasData) {
      return { practiceQuestions: 0, vignetteSets: 0, essayPractice: 0 };
    }
    const practiceQuestions = Math.max(10, Math.min(60, Math.round(((100 - accuracy) * 0.4) / 5) * 5));
    const vignetteSets = userLevel === 'LEVEL1' ? 0 : Math.max(1, Math.min(4, Math.round((100 - accuracy) / 40)));
    const essayPractice = userLevel === 'LEVEL3' ? Math.min(3, Math.max(1, Math.round((100 - accuracy) / 70))) : 0;
    return { practiceQuestions, vignetteSets, essayPractice };
  }, [analytics?.avgScore, analytics?.hasData, userLevel]);

  const EXAM_MILESTONE_TARGET = 10;
  const totalAttempts = analytics?.totalAttempts || 0;
  const milestoneAchieved = totalAttempts >= EXAM_MILESTONE_TARGET;
  const milestoneExceeded = totalAttempts > EXAM_MILESTONE_TARGET;
  const milestoneDifference = Math.abs(totalAttempts - EXAM_MILESTONE_TARGET);
  const milestoneProgress = Math.min(100, (totalAttempts / EXAM_MILESTONE_TARGET) * 100);
  const recentScoreTrend = useMemo(() => (analytics?.scoreTrend || []).slice(-8), [analytics]);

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

  // Volume performance sorted for the dashboard hierarchy
  const sortedVolumes = useMemo(() => {
    const volumes = Array.isArray(analytics?.volumePerformance) ? analytics.volumePerformance : [];
    return sortDashboardVolumes(volumes, volumeTab);
  }, [analytics?.volumePerformance, volumeTab]);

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
              extra={<UiBadge variant="slate" dot={false} className="h-7 px-3 text-[13px] font-semibold">{levelLabel}</UiBadge>}
            />

            {/* ROW 1: Four equal top statistics cards */}
            <div className="student-dashboard-stats grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Exam Readiness"
                value={`${analytics?.readinessScore || 0}%`}
                hint="Target readiness 85%"
                icon={<Gauge className="h-5 w-5" />}
                tone={(analytics?.readinessScore || 0) >= 70 ? 'green' : (analytics?.readinessScore || 0) >= 50 ? 'amber' : 'blue'}
                progress={analytics?.readinessScore || 0}
                footer="View readiness report"
                onClick={() => navigate('/student/comparison')}
              />
              <LearningResourcesCard courseId={resourceCourseId} />
              <StatCard
                label="Question Accuracy"
                value={`${analytics?.avgScore || 0}%`}
                hint={`${Number(analytics?.totalQuestions || 0).toLocaleString('en-US')} questions attempted`}
                icon={<Target className="h-5 w-5" />}
                tone={(analytics?.avgScore || 0) >= 70 ? 'green' : (analytics?.avgScore || 0) >= 50 ? 'amber' : 'navy'}
                progress={analytics?.avgScore || 0}
                footer="Review weak topics"
                onClick={() => navigate('/student/mistakes')}
              />
              <StatCard
                label="Exams Completed"
                value={totalAttempts}
                hint="Milestone target: 10 exams"
                icon={<LineChart className="h-5 w-5" />}
                tone={milestoneAchieved ? 'green' : 'navy'}
                progress={milestoneProgress}
                footer="View exam history"
                onClick={() => navigate('/student/exams')}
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
                  <div className="student-dashboard-practice-row">
                    <span className="student-dashboard-practice-label">
                      <span className="student-dashboard-practice-icon" aria-hidden="true"><CircleHelp className="h-4 w-4" /></span>
                      Practice questions
                    </span>
                    <span className="student-dashboard-practice-value">{practicePlan.practiceQuestions}</span>
                  </div>
                  <div className="student-dashboard-practice-row">
                    <span className="student-dashboard-practice-label">
                      <span className="student-dashboard-practice-icon" aria-hidden="true"><Layers3 className="h-4 w-4" /></span>
                      Vignette sets
                    </span>
                    <span className="student-dashboard-practice-value">{practicePlan.vignetteSets}</span>
                  </div>
                  <div className="student-dashboard-practice-row">
                    <span className="student-dashboard-practice-label">
                      <span className="student-dashboard-practice-icon" aria-hidden="true"><FileText className="h-4 w-4" /></span>
                      Essay practice
                    </span>
                    <span className="student-dashboard-practice-value">{practicePlan.essayPractice}</span>
                  </div>
                </div>
                <div className="student-dashboard-card-footer">
                  <Button
                    type="primary"
                    block
                    className="student-dashboard-primary-action"
                    icon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                    iconPosition="end"
                    onClick={() => navigate('/student/exams')}
                  >
                    Start Practice
                  </Button>
                </div>
              </UiCard>

              <div className="student-dashboard-stack">
                <UiCard className="student-dashboard-card">
                  <div className="student-dashboard-card-head">
                    <h3 className="student-dashboard-card-title">{milestoneAchieved ? 'Milestone Achieved' : 'Next Milestone'}</h3>
                    <span className="student-dashboard-card-icon is-gold" aria-hidden="true"><Trophy className="h-5 w-5" /></span>
                  </div>
                  <p className="student-dashboard-milestone">{totalAttempts}<span>exams</span></p>
                  <p className={`student-dashboard-milestone-status${milestoneAchieved ? '' : ' is-pending'}`}>
                    {milestoneExceeded ? 'Target exceeded' : milestoneAchieved ? 'Target achieved' : 'Target in progress'}
                  </p>
                  <MilvenProgress
                    value={milestoneProgress}
                    barClassName={milestoneAchieved ? 'from-[#16a34a] to-[#4ade80]' : 'from-[#d97706] to-[#fbbf24]'}
                  />
                  <p className="student-dashboard-milestone-hint" style={{ marginTop: 8 }}>
                    {milestoneExceeded
                      ? `${milestoneDifference} exam${milestoneDifference === 1 ? '' : 's'} above your target`
                      : milestoneAchieved
                        ? 'Milestone target reached'
                        : `${milestoneDifference} more exam${milestoneDifference === 1 ? '' : 's'} to reach your milestone`}
                  </p>
                </UiCard>

                <UiCard className="student-dashboard-card">
                  <div className="student-dashboard-card-head">
                    <h3 className="student-dashboard-card-title">Upcoming Mock Exam</h3>
                    <span className="student-dashboard-card-icon is-navy" aria-hidden="true"><CalendarCheck2 className="h-5 w-5" /></span>
                  </div>
                  {upcomingMockExam ? (
                    <div className="student-dashboard-upcoming-item">
                      <span className="student-dashboard-upcoming-mark" aria-hidden="true"><CalendarCheck2 className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <strong>{upcomingMockExam.name}</strong>
                        <span>{upcomingMockExam.courseName}</span>
                        <span>
                          {formatDateTime(upcomingMockExam.startAt)}
                          {upcomingMockExam.timeLimitMinutes ? ` · ${formatExamDuration(upcomingMockExam.timeLimitMinutes)}` : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="student-dashboard-upcoming-empty">No upcoming mock exams scheduled.</p>
                  )}
                  <div className="student-dashboard-card-footer">
                    <button type="button" className="student-dashboard-card-link" onClick={() => navigate('/student/milven-mocks')}>
                      Explore Mock Exams <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </UiCard>
              </div>
            </div>

            {/* ROW 3: Deeper performance and quick access */}
            <Row gutter={[12, 12]}>
              {/* Volume Performance */}
              <Col xs={24} md={8}>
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
                      <div className="student-volume-list">
                        {sortedVolumes.map((volume, volumeIndex) => {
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
                    ) : (
                      <div className="flex h-40 flex-col items-center justify-center gap-2 text-center">
                        <Layers3 className="h-6 w-6 text-[#cbd5e1]" />
                        <p className="text-xs text-muted-foreground">Complete exams to see volume performance</p>
                      </div>
                    )}
                    <button type="button" onClick={() => navigate('/student/comparison')} className="student-volume-analysis-link">
                      View full performance analysis <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </UiCard>
              </Col>

              {/* Score Trend (ApexCharts) */}
              <Col xs={24} md={8}>
                <UiCard className="student-dashboard-panel h-full border-border bg-white shadow-milven">
                  <div className="p-5">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#102540]">Score Trend</p>
                        <p className="text-[11px] text-muted-foreground">Exam score trend against the 70% target</p>
                      </div>
                    </div>
                    {!analytics?.hasData ? (
                      <div className="flex h-[200px] flex-col items-center justify-center gap-2 text-center">
                        <Sparkles className="h-6 w-6 text-[#cbd5e1]" />
                        <p className="text-xs text-muted-foreground">Complete exams to see trends</p>
                      </div>
                    ) : (
                      <MilvenChart
                        type="area"
                        height={200}
                        loading={analyticsLoading}
                        ariaLabel="Exam score trend chart"
                        series={[
                          { name: 'Score', data: recentScoreTrend.map(s => s.score) },
                          { name: 'Target', data: Array(Math.max(1, recentScoreTrend.length)).fill(70) }
                        ]}
                        options={{
                          colors: ['#1d4ed8', '#16a34a'],
                          stroke: { width: [2.5, 2], curve: 'smooth', dashArray: [0, 5] },
                          fill: {
                            type: ['gradient', 'solid'],
                            gradient: { shadeIntensity: 1, opacityFrom: 0.3, opacityTo: 0.02, stops: [0, 100] },
                            opacity: [0.35, 0]
                          },
                          markers: { size: 3.5, strokeWidth: 2, hover: { size: 6 } },
                          xaxis: {
                            categories: recentScoreTrend.map((_, i) => `Exam ${i + 1}`),
                            labels: { style: { fontSize: '10px', colors: '#94a3b8' } },
                            axisBorder: { show: false },
                            axisTicks: { show: false }
                          },
                          yaxis: { min: 0, max: 100, labels: { formatter: value => `${Math.round(value)}%`, style: { fontSize: '10px', colors: '#94a3b8' } } },
                          grid: { borderColor: '#eef2f7', strokeDashArray: 4 },
                          legend: { position: 'bottom', horizontalAlign: 'left', markers: { size: 5 }, itemMargin: { horizontal: 10 } },
                          tooltip: { y: { formatter: value => `${value}%` } }
                        }}
                      />
                    )}
                    {analytics?.hasData && (
                      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-3">
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Attempts</p>
                          <p className="text-base font-bold text-[#102540]">{analytics.totalAttempts}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Questions</p>
                          <p className="text-base font-bold text-[#102540]">{analytics.totalQuestions}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-muted-foreground">Avg score</p>
                          <p className={`text-base font-bold ${analytics.avgScore >= 70 ? 'text-[#16a34a]' : analytics.avgScore >= 50 ? 'text-[#d97706]' : 'text-[#ef4444]'}`}>{analytics.avgScore}%</p>
                        </div>
                      </div>
                    )}
                  </div>
                </UiCard>
              </Col>

              {/* Available Exams + Quick Access */}
              <Col xs={24} md={8}>
                <div className="flex h-full flex-col gap-4">
                  <UiCard className="student-dashboard-panel border-border bg-white shadow-milven">
                    <div className="p-5">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#102540]">Available Exams</p>
                          <p className="text-[11px] text-muted-foreground">Ready now or opening soon</p>
                        </div>
                        <button type="button" onClick={() => navigate('/student/exams')} className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:underline">
                          View all <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {examItems.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                          <CalendarCheck2 className="h-6 w-6 text-[#cbd5e1]" />
                          <p className="text-xs text-muted-foreground">No exams available right now</p>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {examItems.slice(0, 3).map((item, idx) => (
                            <div key={idx} className="flex items-center gap-3 rounded-lg px-1.5 py-2 transition-colors hover:bg-[#f8fbff]">
                              <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${item.examStatus === 'ready' ? 'bg-[#eff6ff] text-[#1d4ed8]' : 'bg-[#fffbeb] text-[#d97706]'}`}>
                                {item.examStatus === 'ready' ? <PlayCircle className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-[#334155]">{item.exam.name}</p>
                                <p className="truncate text-[11px] text-muted-foreground">{item.course?.name}</p>
                              </div>
                              <span className={`flex-none rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.examStatus === 'ready' ? 'bg-[#eff6ff] text-[#1d4ed8]' : 'bg-[#fffbeb] text-[#d97706]'}`}>
                                {item.examStatus === 'ready' ? 'Ready' : 'Pending'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </UiCard>

                  <UiCard className="student-dashboard-panel flex-1 border-border bg-white shadow-milven">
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
                            <button
                              key={item.path}
                              type="button"
                              onClick={() => navigate(item.path)}
                              className="group flex items-center gap-2 rounded-xl border border-border bg-white px-2.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-[#c7d7ea] hover:shadow-sm"
                            >
                              <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-lg border ${item.tone}`}>
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="text-[11px] font-semibold leading-tight text-[#475569] group-hover:text-[#102540]">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </UiCard>
                </div>
              </Col>
            </Row>
          </div>
        </Space>
      )}
    </div>
  );
}
