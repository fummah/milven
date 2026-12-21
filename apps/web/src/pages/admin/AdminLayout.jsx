import React, { useEffect, useState } from 'react';
import { Layout, Menu, Grid, Drawer, Button, Breadcrumb, Tooltip } from 'antd';
import {
  LayoutDashboard, Users, UserRound, ShieldCheck, BookOpen, Library, BookMarked, Database,
  FileInput, Files, Layers, BookOpenText, Calculator, FileText, NotebookPen, Presentation,
  FileStack, FolderTree, CalendarDays, ClipboardPenLine, ClipboardList, ChartNoAxesCombined,
  ChartPie, Wallet, Package, ShoppingCart, ReceiptText, CreditCard, Percent, Settings,
  Building2, PanelLeftClose, PanelLeftOpen, Menu as MenuIcon
} from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';

const { Sider, Content } = Layout;

const icon = (Icon, size = 20) => <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
const modernBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;
const subMenuBadge = (iconNode) => <span className="nav-icon">{iconNode}</span>;

const AdminSidebarContext = React.createContext({ collapsed: false });

function AdminParentIcon({ icon: Icon, label }) {
  const { collapsed } = React.useContext(AdminSidebarContext);
  const glyph = icon(Icon);
  return (
    <span className="nav-icon">
      {collapsed ? (
        <Tooltip title={label} placement="top" mouseEnterDelay={0.45}>
          {glyph}
        </Tooltip>
      ) : glyph}
    </span>
  );
}

const parentBadge = (Icon, label) => <AdminParentIcon icon={Icon} label={label} />;

const menuItems = [
  { key: 'dashboard', title: 'Dashboard', icon: modernBadge(icon(LayoutDashboard)), label: <Link to="/admin">Dashboard</Link> },
  {
    key: 'users',
    popupClassName: 'admin-submenu-popup admin-submenu-users milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(Users, 'Users'),
    label: 'Users',
    children: [
      { key: 'users-list', icon: subMenuBadge(icon(UserRound, 18)), label: <Link to="/admin/users">Users</Link> },
      { key: 'students', icon: subMenuBadge(icon(Users, 18)), label: <Link to="/admin/students">Candidates</Link> },
      { key: 'roles', icon: subMenuBadge(icon(ShieldCheck, 18)), label: <Link to="/admin/roles">Roles</Link> }
    ]
  },
  {
    key: 'courses',
    popupClassName: 'admin-submenu-popup admin-submenu-courses milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(BookOpen, 'Courses'),
    label: 'Courses',
    children: [
      { key: 'courses-list', icon: subMenuBadge(icon(BookOpen, 18)), label: <Link to="/admin/courses">Courses</Link> },
      { key: 'volumes', icon: subMenuBadge(icon(Library, 18)), label: <Link to="/admin/volumes">Volumes</Link> },
      { key: 'topics', icon: subMenuBadge(icon(BookMarked, 18)), label: <Link to="/admin/topics">Learning Modules</Link> },
      { key: 'questions', icon: subMenuBadge(icon(Database, 18)), label: <Link to="/admin/questions">Questions</Link> },
      { key: 'mcp-imports', icon: subMenuBadge(icon(FileInput, 18)), label: <Link to="/admin/mcp-imports">MCP Imports</Link> },
      { key: 'materials', icon: subMenuBadge(icon(Files, 18)), label: <Link to="/admin/materials">Learning Materials</Link> },
      { key: 'levels', icon: subMenuBadge(icon(Layers, 18)), label: <Link to="/admin/levels">Levels</Link> }
    ]
  },
  {
    key: 'learning',
    popupClassName: 'admin-submenu-popup admin-submenu-learning milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(BookOpenText, 'Learning'),
    label: 'Learning',
    children: [
      { key: 'formulas', icon: subMenuBadge(icon(Calculator, 18)), label: <Link to="/admin/formulas">Milven Formula Book</Link> },
      { key: 'summary-sheets', icon: subMenuBadge(icon(FileText, 18)), label: <Link to="/admin/summary-sheets">Milven Summary Sheets</Link> },
      { key: 'module-notes', icon: subMenuBadge(icon(NotebookPen, 18)), label: <Link to="/admin/module-notes">Milven Module Notes</Link> },
      { key: 'milven-slides', icon: subMenuBadge(icon(Presentation, 18)), label: <Link to="/admin/slides">Milven Slides</Link> },
      { key: 'documents', icon: subMenuBadge(icon(FileStack, 18)), label: <Link to="/admin/documents">Curriculum Docs</Link> },
      { key: 'pdf-mapping', icon: subMenuBadge(icon(FolderTree, 18)), label: <Link to="/admin/pdf-mapping">PDF Mapping</Link> }
    ]
  },
  {
    key: 'exams',
    popupClassName: 'admin-submenu-popup admin-submenu-exams milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(CalendarDays, 'Exams'),
    label: 'Exams',
    children: [
      { key: 'exams-list', icon: subMenuBadge(icon(FileText, 18)), label: <Link to="/admin/exams">Exams</Link> },
      { key: 'exam-builder', icon: subMenuBadge(icon(ClipboardPenLine, 18)), label: <Link to="/admin/exams/builder">Exam Builder</Link> },
      { key: 'mock-exams', icon: subMenuBadge(icon(ClipboardList, 18)), label: <Link to="/admin/mock-exams">Mock Exams</Link> }
    ]
  },
  {
    key: 'reports',
    popupClassName: 'admin-submenu-popup admin-submenu-reports milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(ChartNoAxesCombined, 'Reports'),
    label: 'Reports',
    children: [
      { key: 'reports-overview', icon: subMenuBadge(icon(ChartPie, 18)), label: <Link to="/admin/reports">Overview</Link> }
    ]
  },
  {
    key: 'billing',
    popupClassName: 'admin-submenu-popup admin-submenu-billing milven-admin-popup',
    popupOffset: [10, 0],
    icon: parentBadge(Wallet, 'Billing'),
    label: 'Billing',
    children: [
      { key: 'products', icon: subMenuBadge(icon(Package, 18)), label: <Link to="/admin/products">Products</Link> },
      { key: 'purchases', icon: subMenuBadge(icon(ShoppingCart, 18)), label: <Link to="/admin/purchases">Purchases</Link> },
      { key: 'invoices', icon: subMenuBadge(icon(ReceiptText, 18)), label: <Link to="/admin/invoices">Invoices</Link> },
      { key: 'subscriptions', icon: subMenuBadge(icon(CreditCard, 18)), label: <Link to="/admin/subscriptions">Subscriptions</Link> },
      { key: 'taxes', icon: subMenuBadge(icon(Percent, 18)), label: <Link to="/admin/taxes">Taxes</Link> }
    ]
  },
  { key: 'settings', title: 'Settings', icon: modernBadge(icon(Settings)), label: <Link to="/admin/settings">Settings</Link> }
];

const directNavigationPaths = {
  dashboard: '/admin',
  settings: '/admin/settings'
};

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
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const isPreview = isPreviewPath(location.pathname);
  
  // Only collapse by default on preview pages
  const [collapsed, setCollapsed] = useState(isPreview);
  const [openKeys, setOpenKeys] = useState([]);
  const [collapsedOpenKeys, setCollapsedOpenKeys] = useState([]);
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
    else setCollapsedOpenKeys([]);
  }, [collapsed]);

  useEffect(() => {
    if (isMobile) setCollapsed(true);
    if (isMobile) setMobileOpen(false);
    setCollapsedOpenKeys([]);
  }, [isMobile, location.pathname]);

  useEffect(() => {
    if (isMobile || !collapsed || collapsedOpenKeys.length === 0) return undefined;
    const closeOnEscape = event => {
      if (event.key === 'Escape') setCollapsedOpenKeys([]);
    };
    const closeOutside = event => {
      const target = event.target;
      if (target instanceof Element && (target.closest('.admin-sider') || target.closest('.admin-submenu-popup'))) return;
      setCollapsedOpenKeys([]);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside, true);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside, true);
    };
  }, [isMobile, collapsed, collapsedOpenKeys.length]);

  const handleMenuNavigation = ({ key }) => {
    if (isMobile || !collapsed) return;
    const path = directNavigationPaths[key];
    if (path) navigate(path);
    setCollapsedOpenKeys([]);
  };

  const handleCollapsedMenuKeyDown = event => {
    if (isMobile || !collapsed || (event.key !== ' ' && event.key !== 'Spacebar')) return;
    const title = event.target instanceof Element ? event.target.closest('.ant-menu-submenu-title') : null;
    if (!title) return;
    const menuId = title.getAttribute('data-menu-id') || '';
    const key = ['users', 'courses', 'learning', 'exams', 'reports', 'billing'].find(item => menuId.includes(item));
    if (!key) return;
    event.preventDefault();
    setCollapsedOpenKeys(previous => (previous.includes(key) ? [] : [key]));
  };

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
    <AdminSidebarContext.Provider value={{ collapsed: !isMobile && collapsed }}>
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
            theme="dark"
            width={256}
            collapsedWidth={72}
            style={{
              position: 'fixed',
              left: 0,
              top: HEADER_OFFSET + SIDER_TOP_GAP,
              bottom: 0,
              height: `calc(100vh - ${HEADER_OFFSET + SIDER_TOP_GAP}px)`,
              overflow: 'auto',
              zIndex: 'var(--z-sidebar)',
            }}
            className="admin-sider milven-admin-sider milven-admin-surface"
          >
            {/* Sidebar header */}
            <div className="sider-brand">
              <span className="sider-brand-mark"><Building2 size={18} strokeWidth={1.75} aria-hidden="true" /></span>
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
                  icon={<PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />}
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
                  icon={<PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => setCollapsed(false)}
                />
              </div>
            )}
            <div className="sider-section-label" style={{ display: collapsed ? 'none' : 'block' }}>Platform</div>

            <Menu
              mode="inline"
              theme="dark"
              inlineCollapsed={collapsed}
              triggerSubMenuAction="hover"
              items={menuItems}
              selectedKeys={selected}
              openKeys={collapsed ? collapsedOpenKeys : openKeys}
              onOpenChange={(keys) => {
                if (collapsed) setCollapsedOpenKeys(keys);
                else setOpenKeys(keys);
              }}
              onClick={handleMenuNavigation}
              onKeyDown={handleCollapsedMenuKeyDown}
              inlineIndent={18}
              style={{ borderRight: 0, background: 'transparent', paddingBottom: 16 }}
            />
          </Sider>
        )}
        <Layout style={{ marginLeft: siderWidth, minHeight: '100vh', transition: 'margin-left 0.2s ease' }}>
          <Content className="milven-admin-ui" style={{ padding: isMobile ? 4 : '0 32px 32px', maxWidth: 1440, width: '100%', margin: '0 auto' }}>
            {isMobile && (
              <div style={{ marginBottom: 12 }}>
                <Button
                  className="admin-mobile-menu-trigger"
                  onClick={() => setMobileOpen(true)}
                  icon={<MenuIcon size={16} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Menu
                </Button>
                <Drawer
                  title={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="sider-brand-mark"><Building2 size={18} strokeWidth={1.75} aria-hidden="true" /></span>
                      <span>Milven Admin</span>
                    </div>
                  }
                  placement="left"
                  open={mobileOpen}
                  onClose={() => setMobileOpen(false)}
                  width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.86 : 320)}
                  className="modern-drawer milven-admin-drawer milven-admin-surface"
                  rootClassName="milven-admin-drawer-root"
                >
                  <Menu
                    mode="inline"
                    theme="dark"
                    items={menuItems}
                    selectedKeys={selected}
                    defaultOpenKeys={selected[0] && childToParentKey[selected[0]] ? [childToParentKey[selected[0]]] : []}
                    onClick={() => setMobileOpen(false)}
                    inlineIndent={18}
                    style={{ borderRight: 0, background: 'transparent' }}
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
    </AdminSidebarContext.Provider>
  );
}
