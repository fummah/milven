import React, { useEffect, useState } from 'react';
import { Layout, Menu, Grid, Drawer, Button, Breadcrumb } from 'antd';
import {
  DashboardOutlined,
  UserOutlined,
  TeamOutlined,
  BookOutlined,
  DollarOutlined,
  FileTextOutlined,
  BarChartOutlined,
  PieChartOutlined,
  SettingOutlined,
  ScheduleOutlined,
  SolutionOutlined,
  ProfileOutlined,
  FolderOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  FunctionOutlined,
  ReadOutlined,
  RobotOutlined,
  FilePptOutlined
} from '@ant-design/icons';
import { Link, Outlet, useLocation } from 'react-router-dom';

const { Sider, Content } = Layout;

// Sidebar icons: monochrome, inherit the menu colour (shadcn sidebar style).
const modernBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;
const subMenuBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;

const menuItems = [
  { key: 'dashboard', icon: modernBadge(<DashboardOutlined />, 'linear-gradient(135deg, #3b82f6, #1d4ed8)'), label: <Link to="/admin">Dashboard</Link> },
  {
    key: 'users',
    icon: modernBadge(<UserOutlined />, 'linear-gradient(135deg, #06b6d4, #0891b2)'),
    label: 'Users',
    children: [
      { key: 'users-list', icon: subMenuBadge(<TeamOutlined />, '#06b6d4'), label: <Link to="/admin/users">Users</Link> },
      { key: 'students', icon: subMenuBadge(<TeamOutlined />, '#06b6d4'), label: <Link to="/admin/students">Candidates</Link> },
      { key: 'roles', icon: subMenuBadge(<SolutionOutlined />, '#06b6d4'), label: <Link to="/admin/roles">Roles</Link> }
    ]
  },
  {
    key: 'courses',
    icon: modernBadge(<BookOutlined />, 'linear-gradient(135deg, #8b5cf6, #7c3aed)'),
    label: 'Courses',
    children: [
      { key: 'courses-list', icon: subMenuBadge(<BookOutlined />, '#8b5cf6'), label: <Link to="/admin/courses">Courses</Link> },
      { key: 'volumes', icon: subMenuBadge(<FolderOutlined />, '#8b5cf6'), label: <Link to="/admin/volumes">Volumes</Link> },
      { key: 'topics', icon: subMenuBadge(<FileTextOutlined />, '#8b5cf6'), label: <Link to="/admin/topics">Learning Modules</Link> },
      { key: 'questions', icon: subMenuBadge(<FileTextOutlined />, '#8b5cf6'), label: <Link to="/admin/questions">Questions</Link> },
      { key: 'mcp-imports', icon: subMenuBadge(<RobotOutlined />, '#8b5cf6'), label: <Link to="/admin/mcp-imports">MCP Imports</Link> },
      { key: 'materials', icon: subMenuBadge(<FileTextOutlined />, '#8b5cf6'), label: <Link to="/admin/materials">Learning Materials</Link> },
      { key: 'levels', icon: subMenuBadge(<ProfileOutlined />, '#8b5cf6'), label: <Link to="/admin/levels">Levels</Link> }
    ]
  },
  {
    key: 'learning',
    icon: modernBadge(<ReadOutlined />, 'linear-gradient(135deg, #14b8a6, #0d9488)'),
    label: 'Learning',
    children: [
      { key: 'formulas', icon: subMenuBadge(<FunctionOutlined />, '#14b8a6'), label: <Link to="/admin/formulas">Milven Formula Book</Link> },
      { key: 'summary-sheets', icon: subMenuBadge(<FileTextOutlined />, '#14b8a6'), label: <Link to="/admin/summary-sheets">Milven Summary Sheets</Link> },
      { key: 'module-notes', icon: subMenuBadge(<BookOutlined />, '#14b8a6'), label: <Link to="/admin/module-notes">Milven Module Notes</Link> },
      { key: 'milven-slides', icon: subMenuBadge(<FilePptOutlined />, '#14b8a6'), label: <Link to="/admin/slides">Milven Slides</Link> },
      { key: 'documents', icon: subMenuBadge(<FolderOutlined />, '#14b8a6'), label: <Link to="/admin/documents">Curriculum Docs</Link> },
      { key: 'pdf-mapping', icon: subMenuBadge(<FileTextOutlined />, '#14b8a6'), label: <Link to="/admin/pdf-mapping">PDF Mapping</Link> }
    ]
  },
  {
    key: 'exams',
    icon: modernBadge(<ScheduleOutlined />, 'linear-gradient(135deg, #f97316, #ea580c)'),
    label: 'Exams',
    children: [
      { key: 'exams-list', icon: subMenuBadge(<FileTextOutlined />, '#f97316'), label: <Link to="/admin/exams">Exams</Link> },
      { key: 'exam-builder', icon: subMenuBadge(<ScheduleOutlined />, '#f97316'), label: <Link to="/admin/exams/builder">Exam Builder</Link> },
      { key: 'mock-exams', icon: subMenuBadge(<SolutionOutlined />, '#f97316'), label: <Link to="/admin/mock-exams">Mock Exams</Link> }
    ]
  },
  {
    key: 'reports',
    icon: modernBadge(<BarChartOutlined />, 'linear-gradient(135deg, #eab308, #ca8a04)'),
    label: 'Reports',
    children: [
      { key: 'reports-overview', icon: subMenuBadge(<PieChartOutlined />, '#eab308'), label: <Link to="/admin/reports">Overview</Link> }
    ]
  },
  {
    key: 'billing',
    icon: modernBadge(<DollarOutlined />, 'linear-gradient(135deg, #22c55e, #16a34a)'),
    label: 'Billing',
    children: [
      { key: 'products', icon: subMenuBadge(<DollarOutlined />, '#22c55e'), label: <Link to="/admin/products">Products</Link> },
      { key: 'purchases', icon: subMenuBadge(<DollarOutlined />, '#22c55e'), label: <Link to="/admin/purchases">Purchases</Link> },
      { key: 'invoices', icon: subMenuBadge(<FileTextOutlined />, '#22c55e'), label: <Link to="/admin/invoices">Invoices</Link> },
      { key: 'subscriptions', icon: subMenuBadge(<DollarOutlined />, '#22c55e'), label: <Link to="/admin/subscriptions">Subscriptions</Link> },
      { key: 'taxes', icon: subMenuBadge(<FileTextOutlined />, '#22c55e'), label: <Link to="/admin/taxes">Taxes</Link> }
    ]
  },
  { key: 'settings', icon: modernBadge(<SettingOutlined />, 'linear-gradient(135deg, #64748b, #475569)'), label: <Link to="/admin/settings">Settings</Link> }
];

const isPreviewPath = (pathname) => /^\/admin\/courses\/[^/]+\/preview$/.test(pathname);

// Parent key for each submenu item so we keep the parent open when a child is selected
const childToParentKey = {
  'users-list': 'users', students: 'users', roles: 'users',
  'courses-list': 'courses', volumes: 'courses', topics: 'courses', questions: 'courses', 'mcp-imports': 'courses', materials: 'courses', levels: 'courses',
  formulas: 'learning', 'summary-sheets': 'learning', 'module-notes': 'learning', 'milven-slides': 'learning', documents: 'learning', 'pdf-mapping': 'learning',
  'exams-list': 'exams', 'exam-builder': 'exams', 'mock-exams': 'exams',
  'reports-overview': 'reports',
  products: 'billing', purchases: 'billing', invoices: 'billing', subscriptions: 'billing', taxes: 'billing'
};

// Breadcrumb labels per selected menu key: [parentGroup, pageLabel].
const adminBreadcrumbs = {
  dashboard: ['Dashboard'],
  'users-list': ['Users', 'Users'], students: ['Users', 'Candidates'], roles: ['Users', 'Roles'],
  'courses-list': ['Courses', 'Courses'], volumes: ['Courses', 'Volumes'], topics: ['Courses', 'Learning Modules'],
  questions: ['Courses', 'Questions'], 'mcp-imports': ['Courses', 'MCP Imports'], materials: ['Courses', 'Learning Materials'], levels: ['Courses', 'Levels'],
  formulas: ['Learning', 'Milven Formula Book'], 'summary-sheets': ['Learning', 'Milven Summary Sheets'],
  'module-notes': ['Learning', 'Milven Module Notes'], 'milven-slides': ['Learning', 'Milven Slides'], documents: ['Learning', 'Curriculum Docs'],
  'pdf-mapping': ['Learning', 'PDF Mapping'],
  'exams-list': ['Exams', 'Exams'], 'exam-builder': ['Exams', 'Exam Builder'], 'mock-exams': ['Exams', 'Mock Exams'],
  'reports-overview': ['Reports', 'Overview'],
  products: ['Billing', 'Products'], purchases: ['Billing', 'Purchases'], invoices: ['Billing', 'Invoices'],
  subscriptions: ['Billing', 'Subscriptions'], taxes: ['Billing', 'Taxes'],
  settings: ['Settings']
};

export default function AdminLayout() {
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const isPreview = isPreviewPath(location.pathname);
  
  // Only collapse by default on preview pages
  const [collapsed, setCollapsed] = useState(isPreview);
  const [openKeys, setOpenKeys] = useState([]);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Auto-collapse/expand based on preview page
  useEffect(() => {
    if (isPreview) {
      setCollapsed(true);
    } else if (!isMobile) {
      setCollapsed(false);
    }
  }, [isPreview, isMobile]);

  // derive selected keys from path
  const selected = (() => {
    const path = location.pathname.replace(/^\/admin\/?/, '');
    if (!path) return ['dashboard'];

    // Map URL path segments to menu item keys
    const pathToKey = {
      'users': 'users-list',
      'students': 'students',
      'roles': 'roles',
      'courses': 'courses-list',
      'volumes': 'volumes',
      'topics': 'topics',
      'questions': 'questions',
      'mcp-imports': 'mcp-imports',
      'materials': 'materials',
      'documents': 'documents',
      'formulas': 'formulas',
      'summary-sheets': 'summary-sheets',
      'module-notes': 'module-notes',
      'slides': 'milven-slides',
      'levels': 'levels',
      'exams': 'exams-list',
      'exams/builder': 'exam-builder',
      'mock-exams': 'mock-exams',
      'reports': 'reports-overview',
      'products': 'products',
      'purchases': 'purchases',
      'invoices': 'invoices',
      'subscriptions': 'subscriptions',
      'taxes': 'taxes',
      'settings': 'settings',
    };

    // Try longest match first (e.g. 'exams/builder' before 'exams')
    const sortedPaths = Object.keys(pathToKey).sort((a, b) => b.length - a.length);
    for (const p of sortedPaths) {
      if (path === p || path.startsWith(p + '/')) {
        return [pathToKey[p]];
      }
    }
    return ['dashboard'];
  })();

  // Keep parent submenu open when navigating to a child (e.g. Users stays open when clicking Roles)
  useEffect(() => {
    const parentKey = selected[0] && childToParentKey[selected[0]];
    if (!collapsed && parentKey) {
      setOpenKeys(prev => (prev.includes(parentKey) ? prev : [...prev, parentKey]));
    }
  }, [selected, collapsed]);

  useEffect(() => {
    if (collapsed) setOpenKeys([]);
  }, [collapsed]);

  useEffect(() => {
    if (isMobile) setCollapsed(true);
    if (isMobile) setMobileOpen(false);
  }, [isMobile, location.pathname]);

  const siderWidth = (isMobile ? 0 : (collapsed ? 72 : 256));
  const HEADER_OFFSET = 64;
  const SIDER_TOP_GAP = 0;

  // Breadcrumb derived from the active menu key (e.g. Learning > Milven Formula Book).
  const breadcrumbItems = (() => {
    const raw = adminBreadcrumbs[selected[0]];
    if (!raw) return null;
    const labels = raw.filter((l, i) => i === 0 || l !== raw[i - 1]); // collapse duplicates
    return labels.map((title, i) => ({
      title
    }));
  })();
  
  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={(v) => {
            setCollapsed(v);
            if (v) setOpenKeys([]);
          }}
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
          className="admin-sider"
        >
          {/* Sidebar header */}
          <div className="sider-brand">
            <span className="sider-brand-mark"><DashboardOutlined /></span>
            {!collapsed && (
              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="sider-brand-title">Milven Admin</span>
                <span className="sider-brand-sub">Control panel</span>
              </div>
            )}
            {!collapsed && (
              <Button
                type="text"
                size="small"
                aria-label="Collapse sidebar"
                className="sider-collapse-btn"
                icon={<MenuFoldOutlined />}
                onClick={() => setCollapsed(true)}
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
                onClick={() => setCollapsed(false)}
              />
            </div>
          )}
          <div className="sider-section-label" style={{ display: collapsed ? 'none' : 'block' }}>Platform</div>

          <Menu
            mode="inline"
            inlineCollapsed={collapsed}
            triggerSubMenuAction="hover"
            items={menuItems}
            selectedKeys={selected}
            openKeys={collapsed ? undefined : openKeys}
            onOpenChange={(keys) => {
              if (!collapsed) setOpenKeys(keys);
            }}
            style={{ borderRight: 0, background: 'transparent', paddingBottom: 16 }}
          />
        </Sider>
      )}
      <Layout style={{ marginLeft: siderWidth, minHeight: '100vh', transition: 'margin-left 0.2s ease' }}>
        <Content className="milven-admin-ui" style={{ padding: isMobile ? 4 : '0 32px 32px', maxWidth: 1440, width: '100%', margin: '0 auto' }}>
          {isMobile && (
            <div style={{ marginBottom: 12 }}>
              <Button 
                onClick={() => setMobileOpen(true)}
                icon={<MenuUnfoldOutlined />}
              >
                Menu
              </Button>
              <Drawer
                title={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="sider-brand-mark"><DashboardOutlined /></span>
                    <span>Milven Admin</span>
                  </div>
                }
                placement="left"
                open={mobileOpen}
                onClose={() => setMobileOpen(false)}
                width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.86 : 320)}
                className="modern-drawer"
              >
                <Menu
                  mode="inline"
                  items={menuItems}
                  selectedKeys={selected}
                  defaultOpenKeys={selected[0] && childToParentKey[selected[0]] ? [childToParentKey[selected[0]]] : []}
                  onClick={() => setMobileOpen(false)}
                />
              </Drawer>
            </div>
          )}
          {!isPreview && breadcrumbItems && (
            <Breadcrumb style={{ marginBottom: 16 }} items={breadcrumbItems} />
          )}
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}

