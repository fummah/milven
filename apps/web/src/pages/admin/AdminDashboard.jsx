import React, { useEffect, useState } from 'react';
import { Row, Col, Typography } from 'antd';
import { IconUsers, IconUserCheck, IconBook, IconCreditCard, IconCalendarEvent, IconArrowRight, IconHelpCircle, IconChartBar, IconCurrencyDollar } from '@tabler/icons-react';
import { Line, Doughnut } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Legend, Filler } from 'chart.js';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { MilvenChartCard, MilvenMetricCard, MilvenPageHeader, MilvenSectionHeader } from '../../components/ui/MilvenUI.jsx';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Legend, Filler);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
}

const QuickActionCard = ({ to, icon, title, subtitle }) => (
  <Link to={to} className="quick-action-card group">
    <span className="quick-action-icon">{icon}</span>
    <span className="quick-action-copy">
      <span className="quick-action-title">{title}</span>
      <span className="quick-action-sub">{subtitle}</span>
    </span>
    <IconArrowRight size={16} stroke={1.75} className="quick-action-arrow" />
  </Link>
);

export function AdminDashboard() {
  const [counts, setCounts] = useState({ users: 0, students: 0, courses: 0, subscriptions: 0 });
  const [signupsMonthly, setSignupsMonthly] = useState({ labels: [], data: [] });
  const [subscriptionStatus, setSubscriptionStatus] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [overviewRes, signupsRes, statusRes] = await Promise.all([
          api.get('/api/reports/overview'),
          api.get('/api/reports/signups-monthly', { params: { months: 12 } }),
          api.get('/api/reports/subscriptions/status')
        ]);
        const ov = overviewRes.data;
        setCounts({
          users: ov.users ?? 0,
          students: ov.students ?? 0,
          courses: ov.courses ?? 0,
          subscriptions: ov.totalSubscriptions ?? ov.activeSubs ?? 0
        });
        const sm = signupsRes.data;
        setSignupsMonthly({
          labels: (sm.labels ?? []).map(formatMonthLabel),
          data: sm.data ?? []
        });
        setSubscriptionStatus(statusRes.data?.counts ?? {});
      } catch {
        setCounts({ users: 0, students: 0, courses: 0, subscriptions: 0 });
        setSignupsMonthly({ labels: [], data: [] });
        setSubscriptionStatus({});
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const lineData = {
    labels: signupsMonthly.labels,
    datasets: [
      {
        label: 'User signups',
        data: signupsMonthly.data,
        borderColor: '#3b82f6',
        backgroundColor: (context) => {
          const ctx = context.chart.ctx;
          const gradient = ctx.createLinearGradient(0, 0, 0, 300);
          gradient.addColorStop(0, 'rgba(59, 130, 246, 0.3)');
          gradient.addColorStop(1, 'rgba(59, 130, 246, 0)');
          return gradient;
        },
        tension: 0.4,
        fill: true,
        pointBackgroundColor: '#3b82f6',
        pointBorderColor: '#fff',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6
      }
    ]
  };

  const statusOrder = ['ACTIVE', 'PAST_DUE', 'CANCELED', 'INCOMPLETE'];
  const statusLabels = { ACTIVE: 'Active', PAST_DUE: 'Past due', CANCELED: 'Canceled', INCOMPLETE: 'Incomplete' };
  const statusColors = { ACTIVE: '#22c55e', PAST_DUE: '#f97316', CANCELED: '#ef4444', INCOMPLETE: '#94a3b8' };
  const pieLabels = statusOrder.map(s => statusLabels[s] || s);
  const pieValues = statusOrder.map(s => subscriptionStatus[s] ?? 0);
  const doughnutData = {
    labels: pieLabels,
    datasets: [
      {
        data: pieValues,
        backgroundColor: statusOrder.map(s => statusColors[s] || '#94a3b8'),
        borderWidth: 0,
        hoverOffset: 4
      }
    ]
  };

  return (
    <div className="max-w-screen-2xl mx-auto">
      <MilvenPageHeader
        title="Dashboard"
        subtitle="Welcome back! Here's what's happening with your platform."
      />

      {/* Quick Actions */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} md={8}>
          <QuickActionCard 
            to="/admin/users"
            icon={<IconUsers size={18} stroke={1.75} />}
            title="Manage Users"
            subtitle="View and manage all users"
            gradient="linear-gradient(135deg, #102540 0%, #1e3a5f 100%)"
          />
        </Col>
        <Col xs={24} md={8}>
          <QuickActionCard 
            to="/admin/exams"
            icon={<IconCalendarEvent size={18} stroke={1.75} />}
            title="Exams"
            subtitle="Create and manage exams"
            gradient="linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)"
          />
        </Col>
        <Col xs={24} md={8}>
          <QuickActionCard 
            to="/admin/questions"
            icon={<IconHelpCircle size={18} stroke={1.75} />}
            title="Question bank"
            subtitle="Create and manage question bank"
            gradient="linear-gradient(135deg, #0891b2 0%, #0e7490 100%)"
          />
        </Col>
      </Row>

      <MilvenSectionHeader title="Platform overview" />

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <MilvenMetricCard
            title="Total Users"
            value={counts.users}
            icon={<IconUsers size={16} stroke={1.75} />}
            iconBg="linear-gradient(135deg, #dbeafe, #bfdbfe)"
            loading={loading}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <MilvenMetricCard
            title="Candidates"
            value={counts.students}
            icon={<IconUserCheck size={16} stroke={1.75} />}
            iconBg="linear-gradient(135deg, #ede9fe, #ddd6fe)"
            loading={loading}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <MilvenMetricCard
            title="Courses"
            value={counts.courses}
            icon={<IconBook size={16} stroke={1.75} />}
            iconBg="linear-gradient(135deg, #dcfce7, #bbf7d0)"
            loading={loading}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <MilvenMetricCard
            title="Subscriptions"
            value={counts.subscriptions}
            icon={<IconCreditCard size={16} stroke={1.75} />}
            iconBg="linear-gradient(135deg, #fef3c7, #fde68a)"
            loading={loading}
          />
        </Col>
      </Row>

      <MilvenSectionHeader title="Platform analytics" />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <MilvenChartCard
            className="modern-card"
            heading={
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="icon-badge-sm icon-badge-blue">
                  <IconChartBar size={15} stroke={1.75} />
                </div>
                <span>User Signups</span>
              </div>
            }
            title={signupsMonthly.data.reduce((total, value) => total + (Number(value) || 0), 0)}
            desc="New signups in the last 12 months"
            size="small"
            loading={loading}
          >
            <div style={{ height: 320, padding: '0 8px 12px' }}>
              <Line
                data={lineData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { 
                    legend: { display: false }
                  },
                  scales: {
                    x: { 
                      grid: { display: false },
                      ticks: { color: '#64748b', font: { size: 12 } }
                    },
                    y: { 
                      beginAtZero: true, 
                      ticks: { stepSize: 1, color: '#64748b', font: { size: 12 } },
                      grid: { color: '#f1f5f9' }
                    }
                  }
                }}
              />
            </div>
          </MilvenChartCard>
        </Col>
        <Col xs={24} lg={8}>
          <MilvenChartCard
            className="modern-card"
            heading={
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="icon-badge-sm icon-badge-green">
                  <IconCurrencyDollar size={15} stroke={1.75} />
                </div>
                <span>Subscription Status</span>
              </div>
            }
            title={counts.subscriptions}
            desc="Subscriptions tracked"
            size="small"
            loading={loading}
          >
            <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 12px 12px' }}>
              <Doughnut
                data={doughnutData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '65%',
                  plugins: { 
                    legend: { 
                      position: 'bottom',
                      labels: {
                        padding: 16,
                        usePointStyle: true,
                        pointStyle: 'circle',
                        font: { size: 12 }
                      }
                    }
                  }
                }}
              />
            </div>
          </MilvenChartCard>
        </Col>
      </Row>
    </div>
  );
}

