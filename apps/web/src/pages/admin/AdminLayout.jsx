import React, { useEffect, useState } from 'react';
import { Layout, Menu, Grid, Drawer, Button, Breadcrumb } from 'antd';
import {
  IconLayoutDashboard, IconUsers, IconUser, IconUserShield, IconBook, IconFolder, IconListDetails,
  IconHelpCircle, IconRobot, IconFiles, IconStairs, IconMathFunction, IconFileText, IconNotebook,
  IconPresentation, IconFolders, IconMap2, IconCalendarEvent, IconTool, IconClipboardCheck,
  IconChartBar, IconChartPie, IconCreditCard, IconPackage, IconShoppingCart, IconFileInvoice,
  IconRepeat, IconReceiptTax, IconSettings, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand,
  IconBuildingBank, IconMenu2
} from '@tabler/icons-react';
const I = (C) => <C size={18} stroke={1.75} />;
import { Link, Outlet, useLocation } from 'react-router-dom';

const { Sider, Content } = Layout;

// Sidebar icons: monochrome, inherit the menu colour (shadcn sidebar style).
const modernBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;
const subMenuBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;

const menuItems = [
  { key: 'dashboard', icon: modernBadge(I(IconLayoutDashboard)), label: <Link to="/admin">Dashboard</Link> },
  {
    key: 'users',
    icon: modernBadge(I(IconUsers)),
    label: 'Users',
    children: [
      { key: 'users-list', icon: subMenuBadge(I(IconUser)), label: <Link to="/admin/users">Users</Link> },
      { key: 'students', icon: subMenuBadge(I(IconUsers)), label: <Link to="/admin/students">Candidates</Link> },
      { key: 'roles', icon: subMenuBadge(I(IconUserShield)), label: <Link to="/admin/roles">Roles</Link> }
    ]
  },
  {
    key: 'courses',
    icon: modernBadge(I(IconBook)),
    label: 'Courses',
    children: [
      { key: 'courses-list', icon: subMenuBadge(I(IconBook)), label: <Link to="/admin/courses">Courses</Link> },
      { key: 'volumes', icon: subMenuBadge(I(IconFolder)), label: <Link to="/admin/volumes">Volumes</Link> },
      { key: 'topics', icon: subMenuBadge(I(IconListDetails)), label: <Link to="/admin/topics">Learning Modules</Link> },
      { key: 'questions', icon: subMenuBadge(I(IconHelpCircle)), label: <Link to="/admin/questions">Questions</Link> },
      { key: 'mcp-imports', icon: subMenuBadge(I(IconRobot)), label: <Link to="/admin/mcp-imports">MCP Imports</Link> },
      { key: 'materials', icon: subMenuBadge(I(IconFiles)), label: <Link to="/admin/materials">Learning Materials</Link> },
      { key: 'levels', icon: subMenuBadge(I(IconStairs)), label: <Link to="/admin/levels">Levels</Link> }
    ]
  },
  {
    key: 'learning',
    icon: modernBadge(I(IconNotebook)),
    label: 'Learning',
    children: [
      { key: 'formulas', icon: subMenuBadge(I(IconMathFunction)), label: <Link to="/admin/formulas">Milven Formula Book</Link> },
      { key: 'summary-sheets', icon: subMenuBadge(I(IconFileText)), label: <Link to="/admin/summary-sheets">Milven Summary Sheets</Link> },
      { key: 'module-notes', icon: subMenuBadge(I(IconNotebook)), label: <Link to="/admin/module-notes">Milven Module Notes</Link> },
      { key: 'milven-slides', icon: subMenuBadge(I(IconPresentation)), label: <Link to="/admin/slides">Milven Slides</Link> },
      { key: 'documents', icon: subMenuBadge(I(IconFolders)), label: <Link to="/admin/documents">Curriculum Docs</Link> },
      { key: 'pdf-mapping', icon: subMenuBadge(I(IconMap2)), label: <Link to="/admin/pdf-mapping">PDF Mapping</Link> }
    ]
  },
  {
    key: 'exams',
    icon: modernBadge(I(IconCalendarEvent)),
    label: 'Exams',
    children: [
      { key: 'exams-list', icon: subMenuBadge(I(IconFileText)), label: <Link to="/admin/exams">Exams</Link> },
      { key: 'exam-builder', icon: subMenuBadge(I(IconTool)), label: <Link to="/admin/exams/builder">Exam Builder</Link> },
      { key: 'mock-exams', icon: subMenuBadge(I(IconClipboardCheck)), label: <Link to="/admin/mock-exams">Mock Exams</Link> }
    ]
  },
  {
    key: 'reports',
    icon: modernBadge(I(IconChartBar)),
    label: 'Reports',
    children: [
      { key: 'reports-overview', icon: subMenuBadge(I(IconChartPie)), label: <Link to="/admin/reports">Overview</Link> }
    ]
  },
  {
    key: 'billing',
    icon: modernBadge(I(IconCreditCard)),
    label: 'Billing',
    children: [
      { key: 'products', icon: subMenuBadge(I(IconPackage)), label: <Link to="/admin/products">Products</Link> },
      { key: 'purchases', icon: subMenuBadge(I(IconShoppingCart)), label: <Link to="/admin/purchases">Purchases</Link> },
      { key: 'invoices', icon: subMenuBadge(I(IconFileInvoice)), label: <Link to="/admin/invoices">Invoices</Link> },
      { key: 'subscriptions', icon: subMenuBadge(I(IconRepeat)), label: <Link to="/admin/subscriptions">Subscriptions</Link> },
      { key: 'taxes', icon: subMenuBadge(I(IconReceiptTax)), label: <Link to="/admin/taxes">Taxes</Link> }
    ]
  },
  { key: 'settings', icon: modernBadge(I(IconSettings)), label: <Link to="/admin/settings">Settings</Link> }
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
            <span className="sider-brand-mark"><IconBuildingBank size={18} stroke={1.75} /></span>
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
                icon={<IconLayoutSidebarLeftCollapse size={18} stroke={1.75} />}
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
                icon={<IconLayoutSidebarLeftExpand size={18} stroke={1.75} />}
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
                icon={<IconMenu2 size={16} stroke={1.75} />}
              >
                Menu
              </Button>
              <Drawer
                title={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="sider-brand-mark"><IconBuildingBank size={18} stroke={1.75} /></span>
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

