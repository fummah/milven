import React, { useEffect, useMemo, useState } from 'react';
import { Card, Progress, Space, Button, Typography, Empty, Row, Col, Tag, Spin, Divider, Tooltip } from 'antd';
import {
  ReadOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, CreditCardOutlined,
  BookOutlined, ShoppingCartOutlined, RiseOutlined, TrophyOutlined, FileTextOutlined, CalendarOutlined,
  PlayCircleOutlined, ArrowRightOutlined, LineChartOutlined, DashboardOutlined, AimOutlined,
  QuestionCircleOutlined, FunctionOutlined, ExperimentOutlined, SnippetsOutlined, StarOutlined,
  ExclamationCircleOutlined, ThunderboltOutlined, RightOutlined, InfoCircleOutlined, FilePptOutlined
} from '@ant-design/icons';
import { api } from '../../lib/api';
import { MilvenPageHeader } from '../../components/ui/MilvenUI';
import { StatCard, Progress as MilvenProgress } from '../../components/ui/stat-card';
import { MilvenChart } from '../../components/ui/milven-chart';
import { Card as UiCard } from '../../components/ui/card';
import { Badge as UiBadge } from '../../components/ui/badge';
import { toast } from 'sonner';
import {
  Gauge, Target, Clock3, GraduationCap, BookOpen, CircleHelp, FlaskConical, FunctionSquare,
  StickyNote, Presentation, Sparkles, CalendarCheck2, ArrowUpRight, Layers3, PlayCircle, FileText
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';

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
const BLUE = '#1d4ed8';
const GREEN = '#16a34a';
const AMBER = '#d97706';
const GOLD = '#ca8a04';
const CYAN = '#0891b2';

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

  const kpis = useMemo(() => {
    const totalCourses = (courses || []).length;
    const avgProgress = totalCourses
      ? Math.round(courses.reduce((a, b) => a + (b.progressPercent || 0), 0) / totalCourses)
      : 0;
    const timeSpentSec = courses.reduce((a, b) => a + (b.timeSpentSec || 0), 0);
    const hrs = (timeSpentSec / 3600).toFixed(1);
    const activeSubs = (subs || []).filter(s => s.status === 'active').length;
    return { totalCourses, avgProgress, timeSpentSec: parseFloat(hrs), activeSubs };
  }, [courses, subs]);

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

  // Topic performance sorted
  const sortedTopics = useMemo(() => {
    if (!analytics?.topicPerformance?.length) return { weakest: [], strongest: [] };
    const sorted = [...analytics.topicPerformance].sort((a, b) => a.percent - b.percent);
    return {
      weakest: sorted.slice(0, 5),
      strongest: [...sorted].reverse().slice(0, 5)
    };
  }, [analytics]);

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

  const [topicTab, setTopicTab] = useState('weakest');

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
          <Card style={{ borderRadius: 16, background: 'linear-gradient(135deg, #f0f7ff 0%, #e6f4ff 100%)', border: '1px solid #91caff' }}>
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
            <Row gutter={[16, 16]}>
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
        <Space direction="vertical" size={20} style={{ width: '100%' }}>

          {/* ── Header ──────────────────────────────────────── */}
          <MilvenPageHeader
            eyebrow="STUDENT DASHBOARD"
            title={`Welcome back, ${userName}!`}
            subtitle="Stay consistent. Stay focused. Pass the CFA Exam."
            extra={<Tag color={NAVY} style={{ padding: '4px 16px', fontSize: 13, fontWeight: 600, borderRadius: 20 }}>{levelLabel}</Tag>}
          />

          {/* ═══════ ROW 1: KPI cards ═══════ */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StatCard
              label="Exam Readiness"
              value={`${analytics?.readinessScore || 0}%`}
              hint="Target 85%+ by exam day"
              icon={<Gauge className="h-5 w-5" />}
              tone={(analytics?.readinessScore || 0) >= 70 ? 'green' : (analytics?.readinessScore || 0) >= 50 ? 'amber' : 'blue'}
              progress={analytics?.readinessScore || 0}
              footer="View readiness report"
              onClick={() => navigate('/student/comparison')}
            />
            <StatCard
              label="Curriculum Progress"
              value={`${kpis.avgProgress}%`}
              hint={`${kpis.totalCourses} enrolled course${kpis.totalCourses === 1 ? '' : 's'}`}
              icon={<BookOpen className="h-5 w-5" />}
              tone="blue"
              progress={kpis.avgProgress}
              footer="View curriculum"
              onClick={() => navigate('/student/courses')}
            />
            <StatCard
              label="Question Accuracy"
              value={`${analytics?.avgScore || 0}%`}
              hint={`${analytics?.totalQuestions?.toLocaleString() || 0} questions attempted`}
              icon={<Target className="h-5 w-5" />}
              tone={(analytics?.avgScore || 0) >= 70 ? 'green' : (analytics?.avgScore || 0) >= 50 ? 'amber' : 'navy'}
              progress={analytics?.avgScore || 0}
              footer="Review weak topics"
              onClick={() => navigate('/student/mistakes')}
            />
            <StatCard
              label="Study Hours"
              value={kpis.timeSpentSec}
              suffix="hrs"
              hint={analytics?.improvement > 0 ? `↑ ${analytics.improvement}% improving` : 'Total time in courses'}
              icon={<Clock3 className="h-5 w-5" />}
              tone="cyan"
              footer="Study analytics"
              onClick={() => navigate('/student/comparison')}
            />
            <StatCard
              label="Exams Completed"
              value={analytics?.totalAttempts || 0}
              suffix="submitted"
              hint="Milestone target: 10 exams"
              icon={<GraduationCap className="h-5 w-5" />}
              tone="navy"
              progress={Math.min(100, ((analytics?.totalAttempts || 0) / 10) * 100)}
              footer="Continue learning"
              onClick={() => navigate('/student/courses')}
            />
          </div>

          {/* ═══════ ROW 2: Resume Learning / Target Practice / Milestone+Mock ═══════ */}
          <Row gutter={[16, 16]}>
            {/* Resume Learning */}
            <Col xs={24} md={8}>
              <Card style={{ borderRadius: 16, height: '100%', border: '1px solid #e5e7eb' }} styles={{ body: { padding: 20 } }}>
                <Typography.Text strong style={{ fontSize: 15, color: NAVY, display: 'block', marginBottom: 12 }}>Resume Learning</Typography.Text>
                {resumeCourse ? (
                  <>
                    <div style={{ background: `linear-gradient(135deg, ${NAVY}, ${NAVY_LIGHT})`, borderRadius: 12, padding: 16, marginBottom: 12, color: '#fff' }}>
                      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{resumeCourse.name}</div>
                      <Tag style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: 11 }}>{resumeCourse.level}</Tag>
                      <div style={{ marginTop: 8 }}>
                        <Progress percent={resumeCourse.progressPercent || 0} strokeColor="#60a5fa" trailColor="rgba(255,255,255,0.15)" size="small"
                          format={(p) => <span style={{ color: '#fff', fontSize: 11 }}>{p}%</span>} />
                      </div>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>{resumeCourse.progressPercent || 0}% Complete</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button type="primary" onClick={() => navigate(`/student/learn/${resumeCourse.courseId}?back=${encodeURIComponent('/student')}`)}
                        style={{ background: NAVY, border: 'none', borderRadius: 8, fontWeight: 600, flex: '1 1 140px' }}>
                        Continue Lesson
                      </Button>
                      <Button onClick={() => navigate('/student/courses')} style={{ borderRadius: 8, flex: '1 1 auto' }}>
                        View All Lessons →
                      </Button>
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '24px 0' }}>
                    <Empty description="No courses in progress" />
                    <Button type="primary" onClick={() => navigate('/student/courses')} style={{ marginTop: 12, background: NAVY, border: 'none', borderRadius: 8 }}>
                      Browse Courses
                    </Button>
                  </div>
                )}
              </Card>
            </Col>

            {/* Today's Target Practice */}
            <Col xs={24} md={8}>
              <Card style={{ borderRadius: 16, height: '100%', border: '1px solid #e5e7eb' }} styles={{ body: { padding: 20 } }}>
                <div style={{ marginBottom: 4 }}>
                  <Typography.Text strong style={{ fontSize: 15, color: NAVY }}>Today's Target Practice</Typography.Text>
                  <div style={{ fontSize: 12, color: '#9ca3af' }}>Recommended based on your performance</div>
                </div>
                <Space direction="vertical" size={12} style={{ width: '100%', marginTop: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <QuestionCircleOutlined style={{ fontSize: 16, color: NAVY }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 20, fontWeight: 700, color: NAVY }}>30</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Practice Questions</div>
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>Mixed Topics</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <FileTextOutlined style={{ fontSize: 16, color: NAVY }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 20, fontWeight: 700, color: NAVY }}>2</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Vignette Sets</div>
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{sortedTopics.weakest?.[0]?.topic || 'Various'}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <SnippetsOutlined style={{ fontSize: 16, color: NAVY }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 20, fontWeight: 700, color: NAVY }}>1</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>Essay Practice</div>
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{sortedTopics.weakest?.[1]?.topic || 'Ethics'}</div>
                  </div>
                </Space>
                <Button type="primary" onClick={() => navigate('/student/exams')}
                  style={{ marginTop: 16, background: NAVY, border: 'none', borderRadius: 8, fontWeight: 600, width: '100%' }}>
                  Start Practice
                </Button>
              </Card>
            </Col>

            {/* Right column: Next Milestone + Upcoming Mock */}
            <Col xs={24} md={8}>
              <Space direction="vertical" size={16} style={{ width: '100%' }}>
                {/* Next Milestone */}
                <Card style={{
                  borderRadius: 16, border: 'none',
                  background: `linear-gradient(135deg, ${GOLD}, #b45309)`, color: '#fff'
                }} styles={{ body: { padding: 20 } }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <TrophyOutlined style={{ fontSize: 18, color: '#fff' }} />
                    <Typography.Text strong style={{ color: '#fff', fontSize: 14 }}>Next Milestone</Typography.Text>
                  </div>
                  <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.9)', marginBottom: 4 }}>
                    Complete {analytics?.totalAttempts ? Math.max(0, 10 - analytics.totalAttempts) : 10} more exams
                  </div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginBottom: 8 }}>
                    You're making great progress!
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Progress
                      percent={Math.min(100, ((analytics?.totalAttempts || 0) / 10) * 100)}
                      strokeColor="#fff" trailColor="rgba(255,255,255,0.25)" size="small"
                      format={() => null} style={{ flex: 1, marginRight: 12 }}
                    />
                    <span style={{ fontSize: 12, color: '#fff', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {analytics?.totalAttempts || 0} / 10
                    </span>
                  </div>
                </Card>

                {/* Upcoming Mock Exam */}
                <Card style={{ borderRadius: 16, border: '1px solid #e5e7eb' }} styles={{ body: { padding: 20 } }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <CalendarOutlined style={{ fontSize: 16, color: NAVY }} />
                    <Typography.Text strong style={{ fontSize: 14, color: NAVY }}>Upcoming Mock Exam</Typography.Text>
                  </div>
                  {upcomingMockExam ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 52, height: 60, borderRadius: 10, background: '#f3f4f6', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: BLUE, textTransform: 'uppercase' }}>
                          {new Date(upcomingMockExam.startAt).toLocaleDateString('en', { month: 'short' })}
                        </div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: NAVY }}>
                          {new Date(upcomingMockExam.startAt).getDate()}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13, color: NAVY }}>{upcomingMockExam.name}</div>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>{upcomingMockExam.courseName}</div>
                        <div style={{ fontSize: 11, color: '#9ca3af' }}>
                          {new Date(upcomingMockExam.startAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
                          {upcomingMockExam.timeLimitMinutes && ` · ${formatExamDuration(upcomingMockExam.timeLimitMinutes)}`}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#9ca3af' }}>No upcoming mock exams scheduled</div>
                  )}
                  <a onClick={() => navigate('/student/milven-mocks')} style={{ fontSize: 12, color: BLUE, cursor: 'pointer', display: 'block', marginTop: 8 }}>
                    Go to Mock Exams →
                  </a>
                </Card>
              </Space>
            </Col>
          </Row>

          {/* ═══════ ROW 3: Topic Performance / Performance Trends / Quick Access ═══════ */}
          <Row gutter={[16, 16]}>
            {/* Topic Performance */}
            <Col xs={24} md={8}>
              <UiCard className="h-full border-border bg-white shadow-milven">
                <div className="p-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#102540]">Topic Performance</p>
                      <p className="text-[11px] text-muted-foreground">Based on your exam answers by topic</p>
                    </div>
                    <UiBadge variant="outline" className="border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]">
                      {topicTab === 'weakest' ? 'Focus' : 'Strength'}
                    </UiBadge>
                  </div>
                  <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-[#f8fafc] p-1">
                    {['weakest', 'strongest'].map(tab => (
                      <button key={tab} onClick={() => setTopicTab(tab)}
                        className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-all ${topicTab === tab ? 'bg-white text-[#102540] shadow-sm' : 'text-[#94a3b8] hover:text-[#475569]'}`}>
                        {tab === 'weakest' ? 'Weakest topics' : 'Strongest topics'}
                      </button>
                    ))}
                  </div>
                  {analytics?.hasData && (topicTab === 'weakest' ? sortedTopics.weakest : sortedTopics.strongest).length > 0 ? (
                    <div className="space-y-3">
                      {(topicTab === 'weakest' ? sortedTopics.weakest : sortedTopics.strongest).map((item, idx) => {
                        const tone = item.percent >= 70 ? 'green' : item.percent >= 50 ? 'amber' : 'red';
                        const barColor = tone === 'green' ? 'from-[#16a34a] to-[#4ade80]' : tone === 'amber' ? 'from-[#d97706] to-[#fbbf24]' : 'from-[#ef4444] to-[#f87171]';
                        return (
                          <div key={idx} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate text-xs text-[#475569]" title={item.topic}>{item.topic}</span>
                              <span className={`text-xs font-semibold ${tone === 'green' ? 'text-[#16a34a]' : tone === 'amber' ? 'text-[#d97706]' : 'text-[#ef4444]'}`}>{item.percent}%</span>
                            </div>
                            <MilvenProgress value={item.percent} barClassName={barColor} />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex h-40 flex-col items-center justify-center gap-2 text-center">
                      <Layers3 className="h-6 w-6 text-[#cbd5e1]" />
                      <p className="text-xs text-muted-foreground">Complete exams to see topic performance</p>
                    </div>
                  )}
                  <button type="button" onClick={() => navigate('/student/comparison')} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:underline">
                    View full topic analysis <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </UiCard>
            </Col>

            {/* Performance Trends (ApexCharts) */}
            <Col xs={24} md={8}>
              <UiCard className="h-full border-border bg-white shadow-milven">
                <div className="p-5">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#102540]">Performance Trends</p>
                      <p className="text-[11px] text-muted-foreground">Weekly score against the 70% target</p>
                    </div>
                    {analytics?.improvement !== undefined && analytics.improvement !== 0 && (
                      <UiBadge className={analytics.improvement > 0 ? 'bg-[#f0fdf4] text-[#16a34a]' : 'bg-[#fffbeb] text-[#d97706]'}>
                        {analytics.improvement > 0 ? '+' : ''}{analytics.improvement}%
                      </UiBadge>
                    )}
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
                      ariaLabel="Performance trend chart"
                      series={[
                        {
                          name: 'Score',
                          data: analytics.weeklyProgress?.length > 0
                            ? analytics.weeklyProgress.map(w => w.avgScore)
                            : analytics.scoreTrend?.slice(-8).map(s => s.score) || []
                        },
                        {
                          name: 'Target',
                          data: Array(analytics.weeklyProgress?.length || analytics.scoreTrend?.slice(-8).length || 1).fill(70)
                        }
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
                          categories: analytics.weeklyProgress?.length > 0
                            ? analytics.weeklyProgress.map(w => w.week)
                            : analytics.scoreTrend?.slice(-8).map((_, i) => `Exam ${i + 1}`) || [],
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
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Attempts</p>
                        <p className="text-base font-bold text-[#102540]">{analytics.totalAttempts}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Questions</p>
                        <p className="text-base font-bold text-[#102540]">{analytics.totalQuestions}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Avg score</p>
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
                <UiCard className="border-border bg-white shadow-milven">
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

                <UiCard className="flex-1 border-border bg-white shadow-milven">
                  <div className="p-5">
                    <p className="mb-3 text-sm font-semibold text-[#102540]">Quick Access</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { icon: CircleHelp, label: 'Question Bank', path: '/student/exams', tone: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]' },
                        { icon: FlaskConical, label: 'Mock Exams', path: '/student/mock-exams', tone: 'border-[#ede9fe] bg-[#f5f3ff] text-[#7c3aed]' },
                        { icon: FunctionSquare, label: 'Formula Book', path: '/student/formula-book', tone: 'border-[#dbe3ee] bg-[#f4f7fb] text-[#102540]' },
                        { icon: BookOpen, label: 'Curriculum', path: '/student/courses', tone: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]' },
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

        </Space>
      )}
    </div>
  );
}
