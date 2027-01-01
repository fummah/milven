import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card, Empty, Modal, Progress, Spin, Tag, Typography } from 'antd';
import { Line } from 'react-chartjs-2';
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip as ChartTooltip
} from 'chart.js';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileText,
  Gauge,
  Info,
  Layers3,
  Presentation,
  StickyNote,
  Target,
  TrendingUp
} from 'lucide-react';
import { api } from '../../lib/api';
import { MilvenSlidesButton } from '../../components/MilvenSlidesButton.jsx';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import {
  formatVolumePercent,
  getVolumeFillPercent,
  getVolumePeerGap,
  getVolumeTone,
  hasActualVolumePerformance,
  sortDashboardVolumes
} from '../../lib/volumePerformance.js';
import './student-dashboard.css';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, ChartTooltip, Legend, Filler);

const NAVY = '#102540';
const TARGET_SCORE = 70;

function displayPercent(value) {
  return value == null || !Number.isFinite(Number(value)) ? 'Insufficient data' : `${Math.round(Number(value))}%`;
}

function displayNumber(value, suffix = '') {
  return value == null || !Number.isFinite(Number(value)) ? '—' : `${value}${suffix}`;
}

function buildActionPath(module, action, questionType = null) {
  const query = new URLSearchParams();
  if (module.courseId) query.set('courseId', module.courseId);
  if (module.volumeId) query.set('volumeId', module.volumeId);
  if (module.id) query.set('moduleId', module.id);
  if (action === 'practice') {
    query.set('practice', '1');
    if (questionType) query.set('questionType', questionType);
    const available = Number(module.availableQuestions);
    if (Number.isFinite(available) && available > 0) {
      query.set('questionCount', String(Math.min(20, Math.max(1, Math.floor(available)))));
    }
    return `/student/exams?${query.toString()}`;
  }
  if (action === 'notes') return `/student/module-notes?${query.toString()}`;
  if (action === 'slides') return `/student/slides?${query.toString()}`;
  if (action === 'summary') return `/student/summary-sheets?${query.toString()}`;
  return '/student/exams';
}

function ModuleActionLinks({ module, level }) {
  const questionType = level === 'LEVEL1' ? 'MCQ' : level === 'LEVEL2' ? 'VIGNETTE_MCQ' : null;
  const actions = [
    { key: 'practice', label: 'Practice questions from this learning module', Icon: Target },
    { key: 'notes', label: 'Review Milven Notes for this learning module', Icon: StickyNote },
    { key: 'slides', label: 'View Milven Slides for this learning module', Icon: Presentation },
    { key: 'summary', label: 'Open Summary Sheets for this learning module', Icon: FileText }
  ];
  return (
    <div className="student-compare-module-actions">
      {actions.map(({ key, label, Icon }) => (
        <Link
          key={key}
          to={buildActionPath(module, key, questionType)}
          className="student-compare-icon-link"
          aria-label={label}
          title={label}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ))}
      <MilvenSlidesButton
        question={{
          courseId: module.courseId,
          volumeId: module.volumeId,
          moduleId: module.id,
          topic: { name: module.name || module.title || '' }
        }}
        label="View Slides"
        size="small"
        className="student-compare-slides-button"
        style={{ height: 24, padding: '0 7px', fontSize: 11, background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}
      />
    </div>
  );
}

function SummaryCard({ label, value, hint, tone = 'navy', footer, progress }) {
  return (
    <Card className={`student-compare-summary-card student-compare-tone-${tone}`} styles={{ body: { padding: 16 } }}>
      <p className="student-compare-summary-label">{label}</p>
      <p className="student-compare-summary-value">{value}</p>
      {hint && <p className="student-compare-summary-hint">{hint}</p>}
      {typeof progress === 'number' && (
        <Progress
          percent={Math.max(0, Math.min(100, progress))}
          showInfo={false}
          strokeColor={tone === 'green' ? '#16a34a' : tone === 'amber' ? '#d97706' : tone === 'red' ? '#ef4444' : NAVY}
          trailColor="#eef2f7"
          size="small"
        />
      )}
      {footer && <div className="student-compare-summary-footer">{footer}</div>}
    </Card>
  );
}

function VolumePerformanceSection({ volumes, level, pathwayName }) {
  const [tab, setTab] = useState('weakest');
  const [expanded, setExpanded] = useState(() => new Set());

  const groupedVolumes = useMemo(() => {
    const sorted = sortDashboardVolumes(volumes, tab);
    if (level !== 'LEVEL3') return [{ key: 'all', label: null, volumes: sorted }];
    return [
      { key: 'core', label: 'Core', volumes: sorted.filter(volume => !volume.isPathway) },
      {
        key: 'pathway',
        label: pathwayName ? `Selected Pathway · ${pathwayName}` : 'Selected Pathway',
        volumes: sorted.filter(volume => volume.isPathway)
      }
    ].filter(group => group.volumes.length > 0);
  }, [volumes, tab, level, pathwayName]);

  const toggleVolume = (volumeId) => {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(volumeId)) next.delete(volumeId);
      else next.add(volumeId);
      return next;
    });
  };

  if (!volumes.length) {
    return (
      <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
        <Empty description="No subscribed volumes are available for your CFA level." />
      </Card>
    );
  }

  return (
    <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
      <div className="student-compare-section-head">
        <div>
          <Typography.Text strong className="student-compare-section-title">Volume Performance</Typography.Text>
          <p className="student-compare-section-copy">Expand a volume to review learning modules and peer gaps.</p>
        </div>
        <div className="student-volume-tabs" role="tablist" aria-label="Volume performance filter">
          {['weakest', 'strongest'].map(item => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={tab === item}
              onClick={() => { setTab(item); setExpanded(new Set()); }}
              className={`student-volume-tab${tab === item ? ' is-active' : ''}`}
            >
              {item === 'weakest' ? 'Weakest volumes' : 'Strongest volumes'}
            </button>
          ))}
        </div>
      </div>

      <div className="student-compare-volume-legend" aria-hidden="true">
        <span>Academic area</span>
        <span>Your performance</span>
        <span>Peer average</span>
        <span>Gap</span>
      </div>

      {groupedVolumes.map(group => (
        <div key={group.key} className="student-compare-volume-group">
          {group.label && <p className="student-compare-volume-group-label">{group.label}</p>}
          <div className="student-volume-list">
            {group.volumes.map((volume, volumeIndex) => {
              const volumeId = volume.id || `${volume.name}-${volumeIndex}`;
              const contentId = `comparison-volume-${volumeId}`;
              const isExpanded = expanded.has(volumeId);
              const tone = getVolumeTone(volume);
              const peerGap = getVolumePeerGap(volume);
              const modules = Array.isArray(volume.modules) ? volume.modules : [];
              return (
                <div key={volumeId} className={`student-volume-item${isExpanded ? ' is-expanded' : ''}`}>
                  <button
                    type="button"
                    className="student-compare-volume-toggle"
                    onClick={() => toggleVolume(volumeId)}
                    aria-expanded={isExpanded}
                    aria-controls={contentId}
                  >
                    <span className={`student-volume-chevron${isExpanded ? ' is-expanded' : ''}`} aria-hidden="true">
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </span>
                    <span className="student-compare-volume-main">
                      <span className="student-compare-volume-name-row">
                        <span className="student-volume-name" title={volume.name}>{volume.name}</span>
                        {volume.isPathway && <Tag color="gold" className="student-compare-pathway-tag">Pathway</Tag>}
                      </span>
                      <span className="student-volume-track" aria-hidden="true">
                        <span className={`student-volume-fill is-${tone}`} style={{ width: `${getVolumeFillPercent(volume)}%` }} />
                      </span>
                    </span>
                    <span className={`student-compare-cell student-volume-percent is-${tone}`}>{formatVolumePercent(volume)}</span>
                    <span className="student-compare-cell student-compare-peer-cell">
                      {volume.peerStatus === 'actual' && volume.peerPercent != null
                        ? `${volume.peerPercent}%`
                        : hasActualVolumePerformance(volume) ? 'Insufficient peer data' : '—'}
                    </span>
                    <span className={`student-compare-cell student-compare-gap ${peerGap == null ? 'is-muted' : peerGap >= 0 ? 'is-green' : 'is-red'}`}>
                      {peerGap == null ? '—' : `${peerGap >= 0 ? '+' : ''}${peerGap}%`}
                    </span>
                  </button>
                  <div id={contentId} className={`student-volume-modules${isExpanded ? ' is-expanded' : ''}`} aria-hidden={!isExpanded}>
                    <div className="student-volume-modules-inner">
                      <div className="student-compare-module-list">
                        {modules.length > 0 ? modules.map((module, moduleIndex) => {
                          const moduleKey = module.id || `${volumeId}-module-${moduleIndex}`;
                          const moduleTone = getVolumeTone(module);
                          const moduleGap = getVolumePeerGap(module);
                          return (
                            <div key={moduleKey} className="student-compare-module-row">
                              <div className="student-compare-module-main">
                                <span className="student-volume-module-name" title={module.name}>{module.name}</span>
                                <span className="student-volume-track student-volume-track--module" aria-hidden="true">
                                  <span className={`student-volume-fill is-${moduleTone}`} style={{ width: `${getVolumeFillPercent(module)}%` }} />
                                </span>
                              </div>
                              <span className={`student-compare-cell student-volume-module-percent is-${moduleTone}`}>{formatVolumePercent(module)}</span>
                              <span className="student-compare-cell student-compare-peer-cell">
                                {module.peerStatus === 'actual' && module.peerPercent != null
                                  ? `${module.peerPercent}%`
                                  : hasActualVolumePerformance(module) ? 'Insufficient peer data' : '—'}
                              </span>
                              <span className={`student-compare-cell student-compare-gap ${moduleGap == null ? 'is-muted' : moduleGap >= 0 ? 'is-green' : 'is-red'}`}>
                                {moduleGap == null ? '—' : `${moduleGap >= 0 ? '+' : ''}${moduleGap}%`}
                              </span>
                              <ModuleActionLinks module={{ ...module, volumeId: volume.id, courseId: module.courseId || volume.courseId }} level={level} />
                            </div>
                          );
                        }) : (
                          <p className="student-volume-modules-empty">No learning modules are linked to this volume.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </Card>
  );
}

export default function StudentComparison() {
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [readinessModalOpen, setReadinessModalOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAnalyticsLoading(true);
      try {
        const { data } = await api.get('/api/exams/analytics/me');
        if (!cancelled) setAnalytics(data);
      } catch {
        if (!cancelled) setAnalytics({ hasData: false });
      } finally {
        if (!cancelled) setAnalyticsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const levelLabel = analytics?.levelLabel || 'CFA Candidate';
  const readinessAvailable = analytics?.readinessAvailable === true && analytics?.readinessScore != null;
  const accuracyAvailable = analytics?.questionAccuracy != null && Number.isFinite(Number(analytics.questionAccuracy));
  const mockAvg = analytics?.mockExamAverage;
  const peer = analytics?.peerComparison;
  const peerAvailable = Boolean(peer && !peer.insufficientPeerData && peer.percentile != null);
  const trend = Array.isArray(analytics?.scoreTrend) ? analytics.scoreTrend : [];
  const peerTrend = Array.isArray(analytics?.peerTrend) ? analytics.peerTrend : [];
  const hasPeerTrend = peerTrend.some(item => item?.score != null);
  const volumes = Array.isArray(analytics?.volumePerformance) ? analytics.volumePerformance : [];
  const latestMilestone = analytics?.milestones;
  const recommendations = Array.isArray(analytics?.recommendations) ? analytics.recommendations : [];

  const priorityAreas = useMemo(() => {
    const modules = volumes.flatMap(volume => (volume.modules || []).map(module => ({
      ...module,
      volumeId: volume.id,
      volumeName: volume.name,
      courseId: module.courseId || volume.courseId
    })));
    return modules
      .filter(module => hasActualVolumePerformance(module))
      .map(module => {
        const gapToTarget = TARGET_SCORE - Number(module.percent);
        const peerGap = hasActualVolumePerformance(module) && module.peerPercent != null
          ? Number(module.percent) - Number(module.peerPercent)
          : null;
        return { ...module, gapToTarget, peerGap };
      })
      .filter(module => module.gapToTarget > 0 || (module.peerGap != null && module.peerGap < 0))
      .sort((a, b) => {
        const aGap = a.peerGap != null ? a.peerGap : -a.gapToTarget;
        const bGap = b.peerGap != null ? b.peerGap : -b.gapToTarget;
        return aGap - bGap;
      })
      .slice(0, 4);
  }, [volumes]);

  const peerTableRows = [
    { label: 'Question Accuracy', you: accuracyAvailable ? `${Math.round(analytics.questionAccuracy)}%` : 'Insufficient data', peer: peerAvailable ? displayPercent(peer?.level?.avgAccuracy) : 'Insufficient data', diff: accuracyAvailable && peerAvailable && peer?.level?.avgAccuracy != null ? Math.round(analytics.questionAccuracy - peer.level.avgAccuracy) : null },
    { label: 'Mock Exam Average', you: displayPercent(mockAvg), peer: peerAvailable ? displayPercent(peer?.level?.avgMockAverage) : 'Insufficient data', diff: mockAvg != null && peerAvailable && peer?.level?.avgMockAverage != null ? Math.round(mockAvg - peer.level.avgMockAverage) : null },
    { label: 'Completed Exams', you: analytics?.completedExams ?? 0, peer: peerAvailable ? displayNumber(peer?.level?.avgAttempts) : 'Insufficient data', diff: peerAvailable && peer?.level?.avgAttempts != null ? Math.round((analytics?.completedExams ?? 0) - peer.level.avgAttempts) : null },
    { label: 'Exam Readiness', you: readinessAvailable ? `${analytics.readinessScore}%` : 'Insufficient data', peer: 'Not applicable', diff: null }
  ];

  if (analyticsLoading && !analytics) {
    return (
      <div className="student-compare-loading">
        <Spin size="large" tip="Loading your performance data..." />
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="student-compare-page">
        <Card className="student-compare-card">
          <Empty description="Could not load performance data." />
          <Button type="primary" onClick={() => navigate('/student')}>Back to Dashboard</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="student-compare-page">
      <header className="student-compare-header">
        <div className="min-w-0">
          <Typography.Title level={3} className="student-compare-title">Performance &amp; Peer Comparison</Typography.Title>
          <p className="student-compare-subtitle">Understand your performance and focus on the next highest-value action.</p>
        </div>
        <div className="student-compare-header-meta">
          <span className="student-compare-level-badge">{levelLabel}</span>
          <span className="student-compare-updated">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Updated {analytics.generatedAt ? formatDateTime(analytics.generatedAt) : 'on each visit'}
          </span>
        </div>
      </header>

      {peerAvailable && (
        <div className="student-compare-standing-strip" role="status">
          <Gauge className="h-4 w-4" aria-hidden="true" />
          <span>
            Overall standing: <strong>{peer.percentileLabel}</strong> compared with {peer.eligiblePeerCount} eligible active {levelLabel} peers over the last {peer.windowDays} days.
          </span>
        </div>
      )}

      {!analytics.hasData && (
        <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
          <div className="student-compare-empty-state">
            <TrendingUp className="h-6 w-6 text-[#94a3b8]" aria-hidden="true" />
            <div>
              <Typography.Text strong>No eligible completed examinations yet</Typography.Text>
              <p>Complete a practice or mock examination with a valid attempt to unlock performance analytics.</p>
            </div>
            <Button type="primary" onClick={() => navigate('/student/exams?practice=1')}>Start Practice</Button>
          </div>
        </Card>
      )}

      <section className="student-compare-summary-grid" aria-label="Performance summary">
        <SummaryCard
          label="Exam Readiness"
          value={readinessAvailable ? `${analytics.readinessScore}%` : 'Insufficient data'}
          hint={readinessAvailable ? 'Weighted performance indicator, not a pass probability' : `Requires at least ${analytics.config?.minimumPerformanceAnswers || analytics.readiness?.minimumSampleSize || 10} answered questions`}
          tone={!readinessAvailable ? 'navy' : analytics.readinessScore >= 70 ? 'green' : analytics.readinessScore >= 50 ? 'amber' : 'red'}
          progress={readinessAvailable ? analytics.readinessScore : undefined}
          footer={<button type="button" className="student-compare-text-link" onClick={() => setReadinessModalOpen(true)}><Info className="h-3.5 w-3.5" aria-hidden="true" /> How is this calculated?</button>}
        />
        <SummaryCard
          label="Question Accuracy"
          value={accuracyAvailable ? `${Math.round(analytics.questionAccuracy)}%` : 'Insufficient data'}
          hint={`${analytics.totalQuestions || 0} questions attempted · points based`}
          tone={!accuracyAvailable ? 'navy' : analytics.questionAccuracy >= 70 ? 'green' : analytics.questionAccuracy >= 50 ? 'amber' : 'red'}
          progress={accuracyAvailable ? analytics.questionAccuracy : undefined}
          footer={<Link className="student-compare-text-link" to="/student/mistakes">View accuracy analysis</Link>}
        />
        <SummaryCard
          label="Mock Exam Average"
          value={displayPercent(mockAvg)}
          hint={mockAvg == null ? 'No eligible mock examination yet' : `${analytics.mockExamsCompleted || 0} eligible mock exam${analytics.mockExamsCompleted === 1 ? '' : 's'}`}
          tone={mockAvg == null ? 'navy' : mockAvg >= 70 ? 'green' : mockAvg >= 50 ? 'amber' : 'red'}
          progress={mockAvg ?? undefined}
          footer={<Link className="student-compare-text-link" to="/student/milven-mocks">View mock performance</Link>}
        />
        {peerAvailable && (
          <SummaryCard
            label="Overall Standing"
            value={peer.percentileLabel || `${Math.round(peer.percentile)}th percentile`}
            hint={`Compared with ${peer.eligiblePeerCount} eligible active ${levelLabel} peers`}
            tone="navy"
            footer={<span className="student-compare-muted-text">Last {peer.windowDays} days</span>}
          />
        )}
      </section>

      {!peerAvailable && (
        <div className="student-compare-peer-notice" role="status">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <span>Insufficient peer data for a reliable comparison.</span>
          <span className="student-compare-muted-text">Eligible active peers: {peer?.eligiblePeerCount ?? 0} (minimum {peer?.minimumPeerSample ?? 30}).</span>
        </div>
      )}

      {analytics.level3 && (
        <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
          <div className="student-compare-section-head">
            <div>
              <Typography.Text strong className="student-compare-section-title">Level III Examination Performance</Typography.Text>
              <p className="student-compare-section-copy">
                {analytics.level3.pathway?.configured
                  ? `Core and selected pathway: ${analytics.level3.pathway.name || 'Selected pathway'}`
                  : 'Constructed-response and item-set results are reported separately from objective accuracy.'}
              </p>
            </div>
            {!analytics.level3.pathway?.configured && (
              <Link to="/student/account" className="student-compare-text-link">Select your pathway</Link>
            )}
          </div>
          <div className="student-compare-l3-grid">
            <div className="student-compare-l3-card">
              <span>Item-set accuracy</span>
              <strong>{formatVolumePercent(analytics.level3.itemSet)}</strong>
              <small>{analytics.level3.itemSet.answerCount || 0} item-set answers</small>
            </div>
            <div className="student-compare-l3-card">
              <span>Constructed response performance</span>
              <strong>{formatVolumePercent(analytics.level3.constructedResponse)}</strong>
              <small>{analytics.level3.constructedResponse.earned || 0} / {analytics.level3.constructedResponse.total || 0} points · {analytics.level3.constructedResponse.pendingCount || 0} pending grading</small>
            </div>
            <div className="student-compare-l3-card">
              <span>Essay points earned</span>
              <strong>{analytics.level3.constructedResponse.earned || 0}</strong>
              <small>of {analytics.level3.constructedResponse.total || 0} graded points available</small>
            </div>
            <div className="student-compare-l3-card">
              <span>Overall examination performance</span>
              <strong>{displayPercent(analytics.level3.overall.averageScore)}</strong>
              <small>{analytics.level3.overall.completedExams} eligible completed exams</small>
            </div>
          </div>
          {(analytics.level3.constructedResponse.pendingCount || 0) > 0 && (
            <p className="student-compare-pending-note">
              {analytics.level3.constructedResponse.pendingCount} constructed response{analytics.level3.constructedResponse.pendingCount === 1 ? ' is' : 's are'} awaiting grading and excluded from essay performance rather than treated as zero.
            </p>
          )}
        </Card>
      )}

      <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
        <div className="student-compare-section-head">
          <div>
            <Typography.Text strong className="student-compare-section-title">Performance Trend</Typography.Text>
            <p className="student-compare-section-copy">
              Eligible completed exams in chronological order (Exam 1 onward) · target {analytics.targetScore ?? TARGET_SCORE}%
            </p>
          </div>
        </div>
        {trend.length === 0 ? (
          <div className="student-compare-chart-empty">
            <TrendingUp className="h-6 w-6 text-[#94a3b8]" aria-hidden="true" />
            <span>Complete eligible examinations to see your trend.</span>
          </div>
        ) : (
          <div className="student-compare-chart-wrap">
            <Line
              aria-label="Performance trend chart"
              data={{
                labels: trend.map(item => item.label || `Exam ${item.index}`),
                datasets: [
                  {
                    label: 'Your score',
                    data: trend.map(item => item.score),
                    borderColor: '#1d4ed8',
                    backgroundColor: '#1d4ed8',
                    pointBackgroundColor: '#1d4ed8',
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2,
                    pointRadius: 3.5,
                    tension: 0,
                    fill: false
                  },
                  {
                    label: `Target ${analytics.targetScore ?? TARGET_SCORE}%`,
                    data: trend.map(() => analytics.targetScore ?? TARGET_SCORE),
                    borderColor: '#16a34a',
                    borderDash: [6, 4],
                    pointRadius: 0,
                    tension: 0,
                    fill: false
                  },
                  ...(hasPeerTrend ? [{
                    label: 'Peer average',
                    data: trend.map((_, index) => peerTrend[index]?.score ?? null),
                    borderColor: '#94a3b8',
                    backgroundColor: '#94a3b8',
                    borderDash: [3, 3],
                    pointRadius: 2.5,
                    spanGaps: false,
                    tension: 0,
                    fill: false
                  }] : [])
                ]
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                  legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
                  tooltip: {
                    backgroundColor: 'rgba(15,23,42,0.92)',
                    cornerRadius: 8,
                    callbacks: {
                      title: (items) => {
                        const index = items?.[0]?.dataIndex;
                        const item = trend[index];
                        return item ? `${item.label} · ${formatDate(item.date)}` : '';
                      },
                      label: (context) => {
                        const value = context.parsed.y;
                        return `${context.dataset.label}: ${value == null ? 'Not available' : `${Math.round(value)}%`}`;
                      }
                    }
                  }
                },
                scales: {
                  y: { min: 0, max: 100, grid: { color: 'rgba(15,23,42,0.06)' }, ticks: { callback: value => `${value}%`, font: { size: 11 } } },
                  x: { grid: { display: false }, ticks: { font: { size: 11 }, maxRotation: 0, autoSkip: true } }
                }
              }}
            />
          </div>
        )}
      </Card>

      <VolumePerformanceSection
        volumes={volumes}
        level={analytics.level}
        pathwayName={analytics.level3?.pathway?.name}
      />

      <div className="student-compare-two-column">
        <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
          <div className="student-compare-section-head">
            <div>
              <Typography.Text strong className="student-compare-section-title">Peer Comparison</Typography.Text>
              <p className="student-compare-section-copy">
                {peer?.eligiblePeerCount > 0
                  ? `Compared with ${peer.eligiblePeerCount} eligible active ${levelLabel} peer${peer.eligiblePeerCount === 1 ? '' : 's'}.`
                  : 'No eligible active peers in the comparison window.'}
              </p>
            </div>
          </div>
          {!peerAvailable && (
            <div className="student-compare-peer-inline-notice">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>Insufficient peer data for a reliable comparison.</span>
            </div>
          )}
          <div className="student-compare-table" role="table" aria-label="Peer comparison metrics">
            <div className="student-compare-table-row student-compare-table-head" role="row">
              <span role="columnheader">Metric</span>
              <span role="columnheader">You</span>
              <span role="columnheader">Peer average</span>
              <span role="columnheader">Difference</span>
            </div>
            {peerTableRows.map(row => (
              <div key={row.label} className="student-compare-table-row" role="row">
                <span role="cell" className="student-compare-metric-name">{row.label}</span>
                <span role="cell" className="student-compare-table-value">{row.you}</span>
                <span role="cell" className="student-compare-table-peer">{row.peer ?? 'Insufficient data'}</span>
                <span role="cell" className={`student-compare-table-diff${row.diff == null ? ' is-muted' : row.diff >= 0 ? ' is-green' : ' is-red'}`}>
                  {row.diff == null ? '—' : `${row.diff >= 0 ? '+' : ''}${row.diff}${row.label === 'Completed Exams' ? '' : '%'}`}
                </span>
              </div>
            ))}
          </div>
          <p className="student-compare-footnote">
            {peer?.activePeerDefinition || 'Eligible active peers have at least one eligible completed examination in the comparison window.'}
          </p>
        </Card>

        <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
          <div className="student-compare-section-head">
            <div>
              <Typography.Text strong className="student-compare-section-title">Priority Improvement Areas</Typography.Text>
              <p className="student-compare-section-copy">Reliable samples with the largest gap to target or eligible peers.</p>
            </div>
          </div>
          {priorityAreas.length > 0 ? (
            <div className="student-compare-priority-list">
              {priorityAreas.map(area => (
                <div key={`${area.volumeId}:${area.id}`} className="student-compare-priority-item">
                  <div className="min-w-0">
                    <strong>{area.name}</strong>
                    <span>{area.volumeName}</span>
                    <small>
                      {formatVolumePercent(area)}
                      {area.peerGap != null ? ` · ${area.peerGap >= 0 ? '+' : ''}${area.peerGap}% vs peers` : ' · peer data insufficient'}
                      {area.answerCount ? ` · ${area.answerCount} answers` : ''}
                      {area.availableQuestions ? ` · ${area.availableQuestions} questions available` : ''}
                    </small>
                  </div>
                  <ModuleActionLinks module={area} level={analytics.level} />
                </div>
              ))}
            </div>
          ) : (
            <div className="student-compare-priority-empty">
              <CheckCircle2 className="h-5 w-5 text-[#16a34a]" aria-hidden="true" />
              <span>
                {volumes.some(volume => volume.modules?.some(module => hasActualVolumePerformance(module)))
                  ? 'No reliable priority gaps detected in modules with sufficient data.'
                  : 'Not enough data yet. Answer at least 10 questions in a learning module to unlock reliable priority areas.'}
              </span>
            </div>
          )}
        </Card>
      </div>

      <Card className="student-compare-card" styles={{ body: { padding: 20 } }}>
        <div className="student-compare-section-head">
          <div>
            <Typography.Text strong className="student-compare-section-title">Recommended Actions</Typography.Text>
            <p className="student-compare-section-copy">Actions use your weakest reliable learning modules and available questions.</p>
          </div>
          {latestMilestone?.title && (
            <span className="student-compare-milestone-chip">{latestMilestone.title}</span>
          )}
        </div>
        {recommendations.length > 0 ? (
          <div className="student-compare-recommendation-list">
            {recommendations.map((rec, index) => {
              const primaryAction = rec.actions?.find(action => action.type === 'practice') || rec.actions?.[0];
              const RecIcon = index === 0 ? Target : index === 1 ? BookOpen : Layers3;
              return (
                <div key={rec.id} className="student-compare-recommendation-item">
                  <span className="student-compare-recommendation-icon" aria-hidden="true"><RecIcon className="h-4 w-4" /></span>
                  <div className="student-compare-recommendation-copy">
                    <strong>{rec.title}</strong>
                    <span>{rec.description}</span>
                    {rec.availableQuestions > 0 && (
                      <small>{rec.availableQuestions} question{rec.availableQuestions === 1 ? '' : 's'} available{rec.questionType ? ` · ${rec.questionType.replaceAll('_', ' ').toLowerCase()}` : ''}</small>
                    )}
                  </div>
                  <div className="student-compare-recommendation-actions">
                    {primaryAction && (
                      <Link to={primaryAction.path} className="student-compare-primary-link">
                        {primaryAction.type === 'practice' ? 'Practice Now' : primaryAction.label}
                      </Link>
                    )}
                    {rec.actions?.filter(action => action.path !== primaryAction?.path).slice(0, 2).map(action => (
                      <Link key={action.type} to={action.path} className="student-compare-secondary-link">{action.label}</Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty description="Recommendations will appear when your subscribed course curriculum is available." />
        )}
      </Card>

      <Modal
        title="How is Exam Readiness calculated?"
        open={readinessModalOpen}
        onCancel={() => setReadinessModalOpen(false)}
        footer={<Button type="primary" onClick={() => setReadinessModalOpen(false)}>Close</Button>}
      >
        <div className="space-y-3">
          <Typography.Paragraph className="!mb-0">
            {analytics.readiness?.formula || 'Exam readiness is a weighted performance indicator using eligible mock examinations, question accuracy by points and recent examination results. Components without enough data are excluded and remaining weights renormalised.'}
          </Typography.Paragraph>
          {analytics.readiness?.components?.length > 0 && (
            <div className="student-readiness-breakdown">
              {analytics.readiness.components.map(component => (
                <div key={component.key} className="student-readiness-component">
                  <span>{component.label}</span>
                  <strong>{Math.round(component.value)}%</strong>
                  <small>{component.normalizedWeight}% weight</small>
                </div>
              ))}
            </div>
          )}
          {!readinessAvailable && (
            <Typography.Text type="secondary">
              Readiness requires at least one eligible completed examination and {analytics.readiness?.minimumSampleSize || 10} answered questions.
            </Typography.Text>
          )}
          <Typography.Text type="secondary" className="block text-xs">
            {analytics.readiness?.limitations || 'Readiness is an internal study indicator, not a pass probability or guarantee. Curriculum completion and study hours are not used.'}
          </Typography.Text>
        </div>
      </Modal>
    </div>
  );
}
