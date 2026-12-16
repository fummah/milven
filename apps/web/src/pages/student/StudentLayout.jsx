import React, { useEffect, useRef, useState } from 'react';
import { Layout, Menu, Grid, Drawer, Button } from 'antd';
import { HomeOutlined, BookOutlined, ReadOutlined, DollarOutlined, FileTextOutlined, UserOutlined, MenuFoldOutlined, MenuUnfoldOutlined, ExclamationCircleOutlined, StarOutlined, TeamOutlined, ExperimentOutlined, FunctionOutlined, SolutionOutlined, SnippetsOutlined, BarChartOutlined, FilePptOutlined } from '@ant-design/icons';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';

const { Sider, Content } = Layout;

const isLearningPreviewPath = (pathname) => pathname.startsWith('/student/learn/') || pathname === '/student/learning';
const isResourceExplorerPath = (pathname) => /^\/student\/(slides|module-notes|formula-book|summary-sheets)(\/|$)/.test(pathname);
const isExamResultPath = (pathname) => /^\/student\/(?:exams\/result|mock-exams\/[^/]+\/results)(\/|$)/.test(pathname);
const isCompactLearningPath = (pathname) => isLearningPreviewPath(pathname) || isResourceExplorerPath(pathname) || isExamResultPath(pathname);

// Sidebar icons: monochrome, inherit the menu colour (shadcn sidebar style).
const modernBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;
const subMenuBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;

const childToParentKey = {
  'student-learning': 'learning', 'student-module-notes': 'learning',
  'student-summary-sheets': 'learning', 'student-formula-book': 'learning', 'student-slides': 'learning',
  'student-exams': 'exams-group', 'student-mock-exams': 'exams-group', 'student-milven-mocks': 'exams-group',
  'student-mistakes': 'exams-group', 'student-revision': 'exams-group',
  'student-billing': 'account-group', 'student-invoices': 'account-group', 'student-account': 'account-group'
};

const buildMenuItems = onParentTitleClick => [
  { key: 'student-home', path: '/student', title: 'Dashboard', icon: modernBadge(<HomeOutlined />, 'linear-gradient(135deg, #3b82f6, #1d4ed8)'), label: <Link to="/student">Dashboard</Link> },
  { key: 'student-courses', path: '/student/courses', title: 'My Courses', icon: modernBadge(<BookOutlined />, 'linear-gradient(135deg, #0ea5e9, #0284c7)'), label: <Link to="/student/courses">My Courses</Link> },
  {
    key: 'learning',
    title: 'Learning',
    popupClassName: 'student-submenu-popup student-submenu-learning',
    popupOffset: [10, 0],
    onTitleClick: () => onParentTitleClick?.('learning'),
    icon: modernBadge(<ReadOutlined />, 'linear-gradient(135deg, #8b5cf6, #7c3aed)'),
    label: 'Learning',
    children: [
      { key: 'student-learning', icon: subMenuBadge(<ReadOutlined />, '#8b5cf6'), label: <Link to="/student/learning">Learning Center</Link> },
      { key: 'student-module-notes', icon: subMenuBadge(<SnippetsOutlined />, '#8b5cf6'), label: <Link to="/student/module-notes">Milven Notes</Link> },
      { key: 'student-summary-sheets', icon: subMenuBadge(<FileTextOutlined />, '#8b5cf6'), title: 'Milven Summary', label: <Link to="/student/summary-sheets">Milven Summary</Link> },
      { key: 'student-formula-book', icon: subMenuBadge(<FunctionOutlined />, '#8b5cf6'), label: <Link to="/student/formula-book">Milven Formula Book</Link> },
      { key: 'student-slides', icon: subMenuBadge(<FilePptOutlined />, '#8b5cf6'), label: <Link to="/student/slides">Milven Slides</Link> }
    ]
  },
  {
    key: 'exams-group',
    title: 'Exams & Practice',
    popupClassName: 'student-submenu-popup student-submenu-exams',
    popupOffset: [10, 0],
    onTitleClick: () => onParentTitleClick?.('exams-group'),
    icon: modernBadge(<ReadOutlined />, 'linear-gradient(135deg, #f97316, #ea580c)'),
    label: 'Exams & Practice',
    children: [
      { key: 'student-exams', icon: subMenuBadge(<ReadOutlined />, '#f97316'), label: <Link to="/student/exams">Practice Questions</Link> },
      { key: 'student-mock-exams', icon: subMenuBadge(<ExperimentOutlined />, '#6366f1'), label: <Link to="/student/mock-exams">Mock Exam</Link> },
      { key: 'student-milven-mocks', icon: subMenuBadge(<SolutionOutlined />, '#102540'), label: <Link to="/student/milven-mocks">Milven Mock Exams</Link> },
      { key: 'student-mistakes', icon: subMenuBadge(<ExclamationCircleOutlined />, '#ef4444'), label: <Link to="/student/mistakes">My Mistakes</Link> },
      { key: 'student-revision', icon: subMenuBadge(<StarOutlined />, '#eab308'), label: <Link to="/student/revision">Revision List</Link> }
    ]
  },
  { key: 'student-comparison', path: '/student/comparison', title: 'Performance', icon: modernBadge(<BarChartOutlined />, 'linear-gradient(135deg, #0ea5e9, #0284c7)'), label: <Link to="/student/comparison">Performance</Link> },
  {
    key: 'account-group',
    title: 'Account & Billing',
    popupClassName: 'student-submenu-popup student-submenu-account',
    popupOffset: [10, 0],
    onTitleClick: () => onParentTitleClick?.('account-group'),
    icon: modernBadge(<UserOutlined />, 'linear-gradient(135deg, #64748b, #475569)'),
    label: 'Account & Billing',
    children: [
      { key: 'student-billing', icon: subMenuBadge(<DollarOutlined />, '#22c55e'), label: <Link to="/student/billing">Billing</Link> },
      { key: 'student-invoices', icon: subMenuBadge(<FileTextOutlined />, '#6366f1'), label: <Link to="/student/invoices">Invoices</Link> },
      { key: 'student-account', icon: subMenuBadge(<UserOutlined />, '#64748b'), label: <Link to="/student/account">Account</Link> }
    ]
  }
];
export default function StudentLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const isCompactLearningRoute = isCompactLearningPath(location.pathname);
  const isExamTakeRoute = /^\/student\/(?:exam|exams\/take)\//.test(location.pathname);
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  const manualOverridePath = useRef(null);

  // Keep the same compact behaviour as the Learning Center on the resource explorer pages.
  const [collapsed, setCollapsed] = useState(() => isCompactLearningRoute);
  const [collapsedOpenKeys, setCollapsedOpenKeys] = useState([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuItems = buildMenuItems(key => {
    if (isMobile || !collapsed) return;
    setCollapsedOpenKeys(previous => previous.includes(key) ? [] : [key]);
  });
  const directNavigationPaths = Object.fromEntries(
    menuItems.filter(item => !item.children?.length && item.path).map(item => [item.key, item.path])
  );

  const handleMenuNavigation = ({ key }) => {
    if (isMobile || !collapsed) return;
    const path = directNavigationPaths[key];
    if (!path) return;
    setCollapsedOpenKeys([]);
    navigate(path);
  };

  const handleCollapsedMenuKeyDown = event => {
    if (isMobile || !collapsed || (event.key !== ' ' && event.key !== 'Spacebar')) return;
    const title = event.target instanceof Element ? event.target.closest('.ant-menu-submenu-title') : null;
    if (!title) return;
    const menuId = title.getAttribute('data-menu-id') || '';
    const key = ['learning', 'exams-group', 'account-group'].find(item => menuId.includes(item));
    if (!key) return;
    event.preventDefault();
    setCollapsedOpenKeys(previous => previous.includes(key) ? [] : [key]);
  };

  const handleSidebarCollapse = (nextCollapsed) => {
    setCollapsed(nextCollapsed);
    manualOverridePath.current = isCompactLearningRoute ? location.pathname : null;
  };

  // Collapse on entering a compact learning route. A manual expand on the same
  // route is respected until the student navigates to a different page.
  useEffect(() => {
    if (isMobile) {
      setCollapsed(true);
      return;
    }
    if (isCompactLearningRoute) {
      if (manualOverridePath.current !== location.pathname) setCollapsed(true);
    } else {
      manualOverridePath.current = null;
      setCollapsed(false);
    }
  }, [isCompactLearningRoute, isMobile, location.pathname]);

  useEffect(() => {
    if (isMobile) setCollapsed(true);
    if (isMobile) setMobileOpen(false);
    setCollapsedOpenKeys([]);
  }, [isMobile, location.pathname]);

  useEffect(() => {
    if (!collapsed) setCollapsedOpenKeys([]);
  }, [collapsed]);

  useEffect(() => {
    if (!collapsed || collapsedOpenKeys.length === 0) return undefined;
    const closeOnEscape = event => {
      if (event.key === 'Escape') setCollapsedOpenKeys([]);
    };
    const closeOutside = event => {
      const target = event.target;
      if (target instanceof Element && (target.closest('.student-sider') || target.closest('.student-submenu-popup'))) return;
      setCollapsedOpenKeys([]);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside, true);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside, true);
    };
  }, [collapsed, collapsedOpenKeys.length]);

  const selected = (() => {
    const path = location.pathname.replace(/^\/student\/?/, '') || 'home';
    const segment = path.split('/')[0];
    return [`student-${segment}`];
  })();
  
  // Keep parent submenus open when a child is selected
  const [openKeys, setOpenKeys] = useState(() => {
    const sel = selected[0];
    const parent = childToParentKey[sel];
    return parent ? [parent] : [];
  });

  useEffect(() => {
    const sel = selected[0];
    const parent = childToParentKey[sel];
    if (parent && !openKeys.includes(parent)) {
      setOpenKeys(prev => [...prev, parent]);
    }
  }, [location.pathname]);
  
  const siderWidth = (isMobile ? 0 : (collapsed ? 72 : 256));
  const HEADER_OFFSET = 64;
  const SIDER_TOP_GAP = 0;
  
  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={handleSidebarCollapse}
          trigger={null}
          theme="light"
          width={256}
          collapsedWidth={72}
          style={{
            position: 'fixed',
            left: 0,
            top: HEADER_OFFSET + SIDER_TOP_GAP,
            bottom: 0,
            height: `calc(100vh - ${HEADER_OFFSET + SIDER_TOP_GAP}px)`,
            overflow: 'auto',
            zIndex: 999,
          }}
          className="student-sider"
        >
          {/* Sidebar header */}
          <div className="sider-brand">
            <span className="sider-brand-mark"><ReadOutlined /></span>
            {!collapsed && (
              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="sider-brand-title">Student Portal</span>
                <span className="sider-brand-sub">Milven Finance School</span>
              </div>
            )}
            {!collapsed && (
              <Button
                type="text"
                size="small"
                aria-label="Collapse sidebar"
                className="sider-collapse-btn"
                icon={<MenuFoldOutlined />}
                onClick={() => handleSidebarCollapse(true)}
              />
            )}
          </div>
          {collapsed && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
              <Button
                type="text"
                size="small"
                aria-label="Expand sidebar"
                className="sider-collapse-btn"
                icon={<MenuUnfoldOutlined />}
                onClick={() => handleSidebarCollapse(false)}
              />
            </div>
          )}
          <div className="sider-section-label" style={{ display: collapsed ? 'none' : 'block' }}>Study</div>

          <Menu 
            mode="inline" 
            items={menuItems} 
            selectedKeys={selected}
            openKeys={collapsed ? collapsedOpenKeys : openKeys}
            onOpenChange={keys => {
              if (collapsed) setCollapsedOpenKeys(keys);
              else setOpenKeys(keys);
            }}
            onKeyDown={handleCollapsedMenuKeyDown}
            onClick={handleMenuNavigation}
            style={{ borderRight: 0, background: 'transparent', paddingBottom: 16 }}
          />
        </Sider>
      )}
      <Layout style={{ marginLeft: siderWidth, minHeight: '100vh', minWidth: 0, transition: 'margin-left 0.2s ease' }}>
        <Content className={`student-portal-content${isExamTakeRoute ? ' student-portal-content-exam' : ''}`} style={{ padding: isMobile ? 12 : 18, minWidth: 0 }}>
          {isMobile && !isExamTakeRoute && (
            <div style={{ marginBottom: 8 }}>
              <Button 
                onClick={() => setMobileOpen(true)}
                icon={<MenuUnfoldOutlined />}
              >
                Menu
              </Button>
              <Drawer
                title={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="sider-brand-mark"><ReadOutlined /></span>
                    <span>Candidate Menu</span>
                  </div>
                }
                placement="left"
                open={mobileOpen}
                onClose={() => setMobileOpen(false)}
                width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.86 : 320)}
                className="modern-drawer"
              >
                <Menu mode="inline" items={menuItems} selectedKeys={selected} openKeys={openKeys} onOpenChange={setOpenKeys} onClick={() => setMobileOpen(false)} />
              </Drawer>
            </div>
          )}
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}

