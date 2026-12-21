import React, { useEffect, useRef, useState } from 'react';
import { Layout, Menu, Grid, Drawer, Button } from 'antd';
import {
	LayoutDashboard,
	LibraryBig,
	BookOpen,
	BookOpenText,
	NotebookText,
	FileText,
	Calculator,
	Presentation,
	ClipboardPenLine,
	ListChecks,
	ClipboardCheck,
	Files,
	CircleAlert,
	ListTodo,
	ChartNoAxesCombined,
	Wallet,
	UserRound,
	CreditCard,
	Receipt,
	Menu as MenuIcon,
	X
} from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import MilvenStudentSidebar, { SidebarGoldCurves } from '../../components/student/MilvenStudentSidebar.jsx';
import MilvenSidebarIdentityCard from '../../components/student/MilvenSidebarIdentityCard.jsx';
import MilvenNavigationItem from '../../components/student/MilvenNavigationItem.jsx';
import { useExamSecurity } from '../../contexts/ExamSecurityContext.jsx';

const { Content } = Layout;

const isLearningPreviewPath = (pathname) => pathname.startsWith('/student/learn/') || pathname === '/student/learning';
const isResourceExplorerPath = (pathname) => /^\/student\/(slides|module-notes|formula-book|summary-sheets)(\/|$)/.test(pathname);
const isExamResultPath = (pathname) => /^\/student\/(?:exams\/result|mock-exams\/[^/]+\/results)(\/|$)/.test(pathname);
const isCompactReviewPath = (pathname) => /^\/student\/(?:mistakes|revision)$/.test(pathname);
const isCompactLearningPath = (pathname) => isLearningPreviewPath(pathname) || isResourceExplorerPath(pathname) || isExamResultPath(pathname);

const icon = (Icon, size = 20) => <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;

// Sidebar icons: monochrome, inherit the menu colour.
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
	{
		key: 'student-home',
		path: '/student',
		title: 'Dashboard',
		icon: modernBadge(icon(LayoutDashboard)),
		label: <MilvenNavigationItem to="/student">Dashboard</MilvenNavigationItem>
	},
	{
		key: 'student-courses',
		path: '/student/courses',
		title: 'My Courses',
		icon: modernBadge(icon(LibraryBig)),
		label: <MilvenNavigationItem to="/student/courses">My Courses</MilvenNavigationItem>
	},
	{ type: 'divider', key: 'divider-learning', className: 'milven-nav-divider' },
	{
		key: 'learning',
		title: 'Learning',
		popupClassName: 'student-submenu-popup student-submenu-learning milven-student-popup',
		popupOffset: [10, 0],
		onTitleClick: () => onParentTitleClick?.('learning'),
		icon: modernBadge(icon(BookOpen)),
		label: 'Learning',
		children: [
			{
				key: 'student-learning',
				icon: subMenuBadge(icon(BookOpenText, 18)),
				label: <MilvenNavigationItem to="/student/learning">Learning Center</MilvenNavigationItem>
			},
			{
				key: 'student-module-notes',
				icon: subMenuBadge(icon(NotebookText, 18)),
				label: <Link to="/student/module-notes">Milven Notes</Link>
			},
			{
				key: 'student-summary-sheets',
				icon: subMenuBadge(icon(FileText, 18)),
				title: 'Milven Summary',
				label: <Link to="/student/summary-sheets">Milven Summary</Link>
			},
			{
				key: 'student-formula-book',
				icon: subMenuBadge(icon(Calculator, 18)),
				label: <MilvenNavigationItem to="/student/formula-book">Milven Formula Book</MilvenNavigationItem>
			},
			{
				key: 'student-slides',
				icon: subMenuBadge(icon(Presentation, 18)),
				label: <MilvenNavigationItem to="/student/slides">Milven Slides</MilvenNavigationItem>
			}
		]
	},
	{
		key: 'exams-group',
		title: 'Exams & Practice',
		popupClassName: 'student-submenu-popup student-submenu-exams milven-student-popup',
		popupOffset: [10, 0],
		onTitleClick: () => onParentTitleClick?.('exams-group'),
		icon: modernBadge(icon(ClipboardPenLine)),
		label: 'Exams & Practice',
		children: [
			{
				key: 'student-exams',
				icon: subMenuBadge(icon(ListChecks, 18)),
				label: <MilvenNavigationItem to="/student/exams">Practice Questions</MilvenNavigationItem>
			},
			{
				key: 'student-mock-exams',
				icon: subMenuBadge(icon(ClipboardCheck, 18)),
				label: <MilvenNavigationItem to="/student/mock-exams">Mock Exam</MilvenNavigationItem>
			},
			{
				key: 'student-milven-mocks',
				icon: subMenuBadge(icon(Files, 18)),
				label: <MilvenNavigationItem to="/student/milven-mocks">Milven Mock Exams</MilvenNavigationItem>
			},
			{
				key: 'student-mistakes',
				icon: subMenuBadge(icon(CircleAlert, 18)),
				label: <MilvenNavigationItem to="/student/mistakes">My Mistakes</MilvenNavigationItem>
			},
			{
				key: 'student-revision',
				icon: subMenuBadge(icon(ListTodo, 18)),
				label: <MilvenNavigationItem to="/student/revision">Revision List</MilvenNavigationItem>
			}
		]
	},
	{ type: 'divider', key: 'divider-performance', className: 'milven-nav-divider' },
	{
		key: 'student-comparison',
		path: '/student/comparison',
		title: 'Performance',
		icon: modernBadge(icon(ChartNoAxesCombined)),
		label: <MilvenNavigationItem to="/student/comparison">Performance</MilvenNavigationItem>
	},
	{ type: 'divider', key: 'divider-account', className: 'milven-nav-divider' },
	{
		key: 'account-group',
		title: 'Account & Billing',
		popupClassName: 'student-submenu-popup student-submenu-account milven-student-popup',
		popupOffset: [10, 0],
		onTitleClick: () => onParentTitleClick?.('account-group'),
		icon: modernBadge(icon(Wallet)),
		label: 'Account & Billing',
		children: [
			{
				key: 'student-account',
				icon: subMenuBadge(icon(UserRound, 18)),
				label: <MilvenNavigationItem to="/student/account">Profile</MilvenNavigationItem>
			},
			{
				key: 'student-billing',
				icon: subMenuBadge(icon(CreditCard, 18)),
				label: <MilvenNavigationItem to="/student/billing">Subscriptions</MilvenNavigationItem>
			},
			{
				key: 'student-invoices',
				icon: subMenuBadge(icon(Receipt, 18)),
				label: <MilvenNavigationItem to="/student/invoices">Invoices</MilvenNavigationItem>
			}
		]
	}
];

export default function StudentLayout() {
	const { secureExamActive } = useExamSecurity();
	const location = useLocation();
	const navigate = useNavigate();
	const isCompactLearningRoute = isCompactLearningPath(location.pathname);
	const isCompactReviewRoute = isCompactReviewPath(location.pathname);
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

	const siderWidth = secureExamActive ? 0 : (isMobile ? 0 : (collapsed ? 68 : 260));
	const HEADER_OFFSET = 64;
	const SIDER_TOP_GAP = 0;

	return (
		<Layout style={{ minHeight: '100vh' }}>
			{!isMobile && !secureExamActive && (
				<MilvenStudentSidebar
					collapsed={collapsed}
					width={260}
					collapsedWidth={68}
					onCollapse={handleSidebarCollapse}
					style={{
						position: 'fixed',
						left: 0,
						top: HEADER_OFFSET + SIDER_TOP_GAP,
						bottom: 0,
						height: `calc(100vh - ${HEADER_OFFSET + SIDER_TOP_GAP}px)`,
						overflow: 'auto',
						zIndex: 'var(--z-sidebar)'
					}}
				>
					<MilvenSidebarIdentityCard
						collapsed={collapsed}
						onToggleCollapse={() => handleSidebarCollapse(!collapsed)}
					/>
					{!collapsed && <div className="sider-section-label milven-sidebar-section-label">Study</div>}
					<Menu
						theme="dark"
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
						inlineIndent={18}
						style={{ borderRight: 0, background: 'transparent', paddingBottom: 16 }}
					/>
				</MilvenStudentSidebar>
			)}
			<Layout style={{ marginLeft: siderWidth, minHeight: '100vh', minWidth: 0, transition: 'margin-left 0.2s ease' }}>
				<Content className={`student-portal-content${location.pathname === '/student/courses' ? ' student-portal-content-courses' : ''}${isCompactReviewRoute ? ' student-portal-content-review' : ''}${isExamTakeRoute ? ' student-portal-content-exam' : ''}${secureExamActive ? ' student-portal-content-secure-exam' : ''}`} style={{ padding: secureExamActive ? 0 : (isMobile ? 12 : 18), minWidth: 0 }}>
					{isMobile && !isExamTakeRoute && !secureExamActive && (
						<div className="student-mobile-menu-bar" style={{ marginBottom: 10 }}>
							<Button
								onClick={() => setMobileOpen(true)}
								icon={<MenuIcon size={17} strokeWidth={1.75} />}
								className="milven-mobile-menu-trigger"
							>
								Menu
							</Button>
							<Drawer
								placement="left"
								open={mobileOpen}
								onClose={() => setMobileOpen(false)}
								width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.86 : 320)}
								className="modern-drawer milven-student-drawer milven-student-surface"
								rootClassName="milven-student-drawer-root"
								styles={{ header: { display: 'none' }, body: { padding: '12px 0 20px' } }}
							>
								<SidebarGoldCurves />
								<button
									type="button"
									className="milven-student-drawer-close"
									aria-label="Close navigation"
									onClick={() => setMobileOpen(false)}
								>
									<X size={18} strokeWidth={1.75} aria-hidden="true" />
								</button>
								<MilvenSidebarIdentityCard className="milven-identity-card--drawer" />
								<div className="milven-student-drawer-label">Candidate Menu</div>
								<Menu
									theme="dark"
									mode="inline"
									items={menuItems}
									selectedKeys={selected}
									openKeys={openKeys}
									onOpenChange={setOpenKeys}
									onClick={() => setMobileOpen(false)}
									inlineIndent={18}
									style={{ borderRight: 0, background: 'transparent' }}
								/>
							</Drawer>
						</div>
					)}
					<Outlet />
				</Content>
			</Layout>
		</Layout>
	);
}
