import { Layout, Menu, Button, Typography, Grid, Dropdown, Space, Tag, Row, Col, Card, Modal, Drawer, Tooltip } from 'antd';
import { Routes, Route, Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { DownOutlined, UserOutlined, PlayCircleFilled, BookOutlined, SolutionOutlined, DollarCircleOutlined, FacebookFilled, TwitterSquareFilled, LinkedinFilled, YoutubeFilled, LoginOutlined, UserAddOutlined, CrownOutlined, AndroidOutlined, AppleOutlined } from '@ant-design/icons';
import { Menu as MenuIcon, Smartphone, UserRound } from 'lucide-react';
import { motion } from 'framer-motion';
import React, { Suspense, useEffect, useState } from 'react';

import { Button as ShadcnButton } from '@/components/ui/button';
import { LoginPage } from './pages/Login.jsx';
import { RegisterPage } from './pages/Register.jsx';
import { VerifyEmailPage } from './pages/VerifyEmail.jsx';
import { ForgotPasswordPage } from './pages/ForgotPassword.jsx';
import { ResetPasswordPage } from './pages/ResetPassword.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { ExamBuilder } from './pages/ExamBuilder.jsx';
import { AdminExamBuilder } from './pages/admin/AdminExamBuilder.jsx';
import { ExamTake } from './pages/ExamTake.jsx';
import { ExamResult } from './pages/ExamResult.jsx';
import { Videos } from './pages/Videos.jsx';
import { Faq } from './pages/Faq.jsx';
import { Account } from './pages/Account.jsx';
import { AdminTopics } from './pages/admin/AdminTopics.jsx';
import { AdminMcpImports } from './pages/admin/AdminMcpImports.jsx';
import { AdminQuestionEdit } from './pages/admin/AdminQuestionEdit.jsx';
import { AdminRevision } from './pages/admin/AdminRevision.jsx';
import { AdminVideos } from './pages/admin/AdminVideos.jsx';
import { AdminLoginPage } from './pages/admin/AdminLogin.jsx';
import { AdminDashboard } from './pages/admin/AdminDashboard.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import { AdminUsers } from './pages/admin/AdminUsers.jsx';
import { AdminStudents } from './pages/admin/AdminStudents.jsx';
import { AdminCourseView } from './pages/admin/AdminCourseView.jsx';
import { AdminCoursePreview } from './pages/admin/AdminCoursePreview';
import { AdminProducts } from './pages/admin/AdminProducts.jsx';
import { AdminInvoices } from './pages/admin/AdminInvoices.jsx';
import { AdminPurchases } from './pages/admin/AdminPurchases.jsx';
import { AdminSubscriptions } from './pages/admin/AdminSubscriptions.jsx';
import { AdminReports } from './pages/admin/AdminReports.jsx';
import { AdminTaxes } from './pages/admin/AdminTaxes.jsx';
import { AdminCourses } from './pages/admin/AdminCourses.jsx';
import StudentLayout from './pages/student/StudentLayout.jsx';
import { StudentInvoices } from './pages/student/StudentInvoices.jsx';
import { StudentCourses } from './pages/student/StudentCourses.jsx';
import { StudentBilling } from './pages/student/StudentBilling.jsx';
import StudentMistakes from './pages/student/StudentMistakes.jsx';
import StudentRevision from './pages/student/StudentRevision.jsx';
import StudentComparison from './pages/student/StudentComparison.jsx';
import StudentMockExams from './pages/student/StudentMockExams.jsx';
import StudentMilvenMocks from './pages/student/StudentMilvenMocks.jsx';
import { WholeExamResult } from './pages/student/WholeExamResult.jsx';
import { Placeholder } from './pages/admin/Placeholder.jsx';
import { AdminRoles } from './pages/admin/AdminRoles.jsx';
import { AdminLevels } from './pages/admin/AdminLevels.jsx';
import { AdminSettings } from './pages/admin/AdminSettings.jsx';
import { AdminStudentView } from './pages/admin/AdminStudentView.jsx';
import { AdminTopicPreview } from './pages/admin/AdminTopicPreview.jsx';
import { AdminMaterials } from './pages/admin/AdminMaterials.jsx';
import { AdminExamEditor } from './pages/admin/AdminExamEditor.jsx';
import { AdminExams } from './pages/admin/AdminExams.jsx';
import { AdminVolumes } from './pages/admin/AdminVolumes.jsx';
import { AdminFormulas } from './pages/admin/AdminFormulas.jsx';
import { AdminSummarySheets } from './pages/admin/AdminSummarySheets.jsx';
import { AdminModuleNotes } from './pages/admin/AdminModuleNotes.jsx';
import AdminDocuments from './pages/admin/AdminDocuments.jsx';
import AdminMockExams from './pages/admin/AdminMockExams.jsx';
import AdminPdfMapping from './pages/admin/AdminPdfMapping.jsx';
import { AdminSlides } from './pages/admin/AdminSlides.jsx';
import StudentLearning from './pages/student/StudentLearning.jsx';
import { Home } from './pages/Home.jsx';
import { CoursesPage } from './pages/Courses.jsx';
import { Careers } from './pages/Careers.jsx';
import CareerGuidePage from './pages/CareerGuidePage.jsx';
import { CourseDetail } from './pages/CourseDetail.jsx';
import { AboutCfa } from './pages/AboutCfa.jsx';
import { FormulaBook } from './pages/FormulaBook.jsx';
import StudentFormulaBook from './pages/student/StudentFormulaBook.jsx';
import { StudentSummarySheets } from './pages/student/StudentSummarySheets.jsx';
import { StudentModuleNotes } from './pages/student/StudentModuleNotes.jsx';
import StudentSlides from './pages/student/StudentSlides.jsx';
import SlideViewerPage from './pages/student/SlideViewerPage.jsx';
import SummarySheetPdfViewer from './pages/student/SummarySheetPdfViewer.jsx';
import FormulaBookPdfViewer from './pages/student/FormulaBookPdfViewer.jsx';
import ModuleNotePdfViewer from './pages/student/ModuleNotePdfViewer.jsx';
import { useSettings } from './contexts/SettingsContext.jsx';
import { api } from './lib/api.js';

// Route-level code splitting for the heaviest, most interactive screens.
const AdminQuestions = React.lazy(() => import('./pages/admin/AdminQuestions.jsx').then(module => ({ default: module.AdminQuestions })));
const StudentDashboard = React.lazy(() => import('./pages/student/StudentDashboard.jsx').then(module => ({ default: module.StudentDashboard })));
const StudentExams = React.lazy(() => import('./pages/student/StudentExams.jsx').then(module => ({ default: module.StudentExams })));

function RouteFallback() {
	return (
		<div className="flex min-h-[55vh] items-center justify-center" role="status" aria-label="Loading page">
			<div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#dbe3ee] border-t-[#102540]" />
		</div>
	);
}

const { Header, Content, Footer } = Layout;
const { useBreakpoint } = Grid;

// Scroll state lives here so only the header re-renders on scroll, not the whole App (prevents content/form reset when scrolling to top)
const TOP_BAR_HEIGHT = 32;

function PublicHeader({ logoUrl, brandName, exploreMenu, exploreDropdownContent, jobsMenu, accountMenuItems, screens, user, courseInProgress, location, navigate, cfaCourses, hasTopBar }) {
	const [scrolled, setScrolled] = useState(false);
	const [mobileAppModalOpen, setMobileAppModalOpen] = useState(false);
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	useEffect(() => {
		let prev = window.scrollY > 8;
		const onScroll = () => {
			const next = window.scrollY > 8;
			if (next !== prev) {
				prev = next;
				setScrolled(next);
			}
		};
		onScroll();
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	}, []);
	const HEADER_HEIGHT = 64;
	const headerTop = hasTopBar ? TOP_BAR_HEIGHT : 0;
	const spacerHeight = HEADER_HEIGHT + headerTop;
	const mobileMenuItems = [
		user
			? { key: 'my-home', label: <Link to={user.role === 'ADMIN' ? '/admin' : '/student'}>My Home</Link> }
			: { key: 'home', label: <Link to="/">My Home</Link> },
		...(cfaCourses.length > 0 ? [{
			key: 'cfa',
			label: 'CFA',
			children: cfaCourses.map(course => ({
				key: `cfa-${course.id}`,
				label: <Link to={`/course/${course.id}`}>{course.name}</Link>
			}))
		}] : []),
		{
			key: 'explore',
			label: 'Explore Courses',
			children: [
				{ key: 'explore-courses', label: <Link to="/courses">All Courses</Link> },
				{ key: 'explore-about-cfa', label: <Link to="/about-cfa">About CFA</Link> },
				{ key: 'explore-formula-book', label: <Link to="/formula-book">Formula Book</Link> },
				{ key: 'explore-faq', label: <Link to="/faq">FAQ</Link> },
				{ key: 'explore-careers', label: <Link to="/careers">Careers</Link> }
			]
		},
		{ key: 'certificates', label: <Link to={user ? (user.role === 'ADMIN' ? '/admin' : '/student') : '/login'}>Claim Your Certificates</Link> },
		{ key: 'find-jobs', label: <Link to="/careers">Find Jobs &amp; Careers</Link> },
		{ key: 'get-mobile-app', label: 'Get Mobile App' },
		...(user ? [] : [
			{ type: 'divider' },
			{ key: 'login', label: <Link to="/login">Login</Link> },
			{ key: 'register', label: <Link to="/register">Register</Link> }
		])
	];
	const handleMobileMenuClick = ({ key }) => {
		setMobileNavOpen(false);
		if (key === 'get-mobile-app') setMobileAppModalOpen(true);
	};
	return (
		<>
		<Header
			style={{
				display: 'flex',
				alignItems: 'center',
				position: 'fixed',
				top: headerTop,
				left: 0,
				right: 0,
				zIndex: 1000,
				width: '100%'
			}}
			className={`milven-global-header bg-white ${scrolled ? 'shadow-[0_6px_20px_rgba(16,37,64,0.10)]' : ''} border-b border-border transition-all duration-300`}
		>
			<Link to="/" className="milven-header-logo font-heading" aria-label={`${brandName} home`}>
				<motion.img
					src={logoUrl}
					alt={brandName}
					width={128}
					height={28}
					className="milven-header-logo-image"
					initial={{ opacity: 0, y: -6 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.4, ease: 'easeOut' }}
				/>
			</Link>
			<div className="site-desktop-nav hidden md:flex items-center gap-6 text-gray-700" style={{ flex: 1 }}>
				{user ? (
					<Link
					to={user.role === 'ADMIN' ? '/admin' : '/student'}
					className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full"
					>
					My Home
					</Link>
				) : (
					<Link to="/" className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full">Home</Link>
				)}
				{cfaCourses.length > 0 && (
					<Dropdown
						trigger={['hover', 'click']}
						menu={{
							items: cfaCourses.map(course => ({
								key: course.id,
								label: (
									<Link to={`/course/${course.id}`} style={{ color: '#102540' }}>
										{course.name}
									</Link>
								)
							}))
						}}
					>
						<a className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full">
							<Space size={4}>
								CFA
								<DownOutlined />
							</Space>
						</a>
					</Dropdown>
				)}
				<Dropdown
					trigger={['hover', 'click']}
					dropdownRender={() => exploreDropdownContent}
				>
					<a className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full">
						<Space size={4}>
							Explore Courses
							<DownOutlined />
						</Space>
					</a>
				</Dropdown>
				<Link to={user ? (user.role === 'ADMIN' ? '/admin' : '/student') : '/login'} className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full">Claim Your Certificates</Link>
				<Dropdown menu={jobsMenu} trigger={['hover']}>
					<a className="relative transition-colors duration-200 hover:text-gray-900 after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-[#102540] after:transition-all after:duration-300 hover:after:w-full">
						<Space size={4}>
							Find Jobs & Careers
							<DownOutlined />
						</Space>
					</a>
				</Dropdown>
			</div>
			<div className="milven-header-actions">
				<Button
					className="site-mobile-menu-button milven-menu-button"
					type="text"
					aria-label="Open navigation menu"
					icon={<MenuIcon size={22} strokeWidth={2.2} />}
					onClick={() => setMobileNavOpen(true)}
				/>
				<Drawer
					title={<img src={logoUrl} alt={brandName} className="milven-drawer-logo" />}
					placement="left"
					open={mobileNavOpen}
					onClose={() => setMobileNavOpen(false)}
					width={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * 0.86 : 320)}
					className="milven-mobile-nav-drawer"
				>
					<Menu
						mode="inline"
						items={mobileMenuItems}
						onClick={handleMobileMenuClick}
					/>
					{user?.role === 'STUDENT' && courseInProgress && !location.pathname.startsWith('/admin') && (
						<div style={{ marginTop: 16 }}>
							<Button block type="primary" icon={<PlayCircleFilled />} onClick={() => { setMobileNavOpen(false); navigate(`/student/learn/${courseInProgress.courseId}`); }}>
								Continue Learning
							</Button>
						</div>
					)}
				</Drawer>
				<div className="milven-header-divider hidden md:block" />
				<Tooltip title="Get Mobile App" placement="bottom">
					<motion.div
						animate={{ scale: [1, 1.02, 1] }}
						transition={{ repeat: Infinity, duration: 2.5, ease: 'easeInOut' }}
						whileHover={{ scale: 1.06, y: -2 }}
						whileTap={{ scale: 0.97 }}
						style={{ display: 'inline-flex' }}
					>
						<Button
							size="middle"
							aria-label="Get Mobile App"
							icon={<Smartphone size={18} />}
							onClick={() => setMobileAppModalOpen(true)}
							className="milven-app-button flex items-center gap-2 rounded-lg font-medium border-0 text-white transition-all font-heading"
							style={{
								borderRadius: 8,
								background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 30%, #6366f1 65%, #8b5cf6 100%)',
								color: '#fff',
								boxShadow: '0 4px 14px rgba(16, 37, 64, 0.35), 0 0 0 0 rgba(99, 102, 241, 0.4)'
							}}
							onMouseEnter={(e) => {
								e.currentTarget.style.boxShadow = '0 8px 24px rgba(16, 37, 64, 0.45), 0 0 20px 4px rgba(99, 102, 241, 0.25)';
							}}
							onMouseLeave={(e) => {
								e.currentTarget.style.boxShadow = '0 4px 14px rgba(16, 37, 64, 0.35), 0 0 0 0 rgba(99, 102, 241, 0.4)';
							}}
						>
							<span className="milven-app-label">Get Mobile App</span>
						</Button>
					</motion.div>
				</Tooltip>
				<Modal
					title={<span style={{ fontSize: 18, fontWeight: 600, color: '#102540' }}>Get Mobile App</span>}
					open={mobileAppModalOpen}
					onCancel={() => setMobileAppModalOpen(false)}
					footer={null}
					centered
					width={400}
					styles={{ body: { padding: '24px 0' } }}
				>
					<Space direction="vertical" size={16} style={{ width: '100%' }}>
						<a
							href="#"
							target="_blank"
							rel="noopener noreferrer"
							onClick={(e) => { e.preventDefault(); window.open('#', '_blank'); }}
							className="flex items-center gap-4 p-4 rounded-xl border border-gray-100 hover:border-[#3ddc84] hover:bg-[#f0fdf4] transition-all no-underline text-gray-800"
							style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, borderRadius: 12, border: '1px solid #e5e7eb' }}
						>
							<div style={{ width: 48, height: 48, borderRadius: 12, background: 'linear-gradient(135deg, #3ddc84 0%, #2ecc71 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
								<AndroidOutlined style={{ fontSize: 28, color: '#fff' }} />
							</div>
							<div>
								<div style={{ fontWeight: 600, fontSize: 16, color: '#102540' }}>Android</div>
								<div style={{ fontSize: 13, color: '#6b7280' }}>Download on Google Play</div>
							</div>
						</a>
						<a
							href="#"
							target="_blank"
							rel="noopener noreferrer"
							onClick={(e) => { e.preventDefault(); window.open('#', '_blank'); }}
							className="flex items-center gap-4 p-4 rounded-xl border border-gray-100 hover:border-[#555] hover:bg-gray-50 transition-all no-underline text-gray-800"
							style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, borderRadius: 12, border: '1px solid #e5e7eb' }}
						>
							<div style={{ width: 48, height: 48, borderRadius: 12, background: 'linear-gradient(135deg, #555 0%, #374151 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
								<AppleOutlined style={{ fontSize: 28, color: '#fff' }} />
							</div>
							<div>
								<div style={{ fontWeight: 600, fontSize: 16, color: '#102540' }}>iOS</div>
								<div style={{ fontSize: 13, color: '#6b7280' }}>Download on the App Store</div>
							</div>
						</a>
					</Space>
				</Modal>
				<Dropdown
					overlayClassName="milven-account-dropdown"
					menu={{ items: accountMenuItems }}
					trigger={['hover', 'click']}
					placement="bottomRight"
				>
					<button type="button" className="milven-account-button" aria-label="Account menu" title="Account">
						<UserRound size={20} />
						<span className="milven-account-label">Account</span>
						<DownOutlined className="milven-account-chevron" />
					</button>
				</Dropdown>
				{screens.md && user?.role === 'STUDENT' && courseInProgress && !location.pathname.startsWith('/admin') && (
					<motion.div className="milven-continue-learning" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.98 }}>
						<Button
							size="large"
							icon={<PlayCircleFilled />}
							style={{ borderColor: '#00a85a', color: '#00a85a' }}
							onClick={() => navigate(`/student/learn/${courseInProgress.courseId}`)}
						>
							Continue Learning
						</Button>
					</motion.div>
				)}
			</div>
		</Header>
		<div style={{ height: spacerHeight, flexShrink: 0 }} aria-hidden />
		</>
	);
}

export default function App() {
	const [user, setUser] = useState(null);
	const [authLoading, setAuthLoading] = useState(false);
	const [courseInProgress, setCourseInProgress] = useState(null);
	const [cfaCourses, setCfaCourses] = useState([]);
	const screens = useBreakpoint();
	const navigate = useNavigate();
	const location = useLocation();
	const isLoggedIn = !!localStorage.getItem('token');
	const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
	const { settings } = useSettings();
	const brandName = settings['brand.name'] || 'MILVEN FINANCE SCHOOL';
	const configuredLogoUrl = settings['brand.logoUrl'];
	const logoUrl = !configuredLogoUrl || configuredLogoUrl === '/logo.png' ? '/brand/logo.png' : configuredLogoUrl;
	const logoDarkUrl = settings['brand.logoUrlDark'] || (configuredLogoUrl && configuredLogoUrl !== '/logo.png' ? configuredLogoUrl : '/brand/logo-dark.png');

	// Load current user when token exists
	useEffect(() => {
		async function fetchMe() {
			const token = localStorage.getItem('token');
			if (!token) {
				setUser(null);
				return;
			}
			// Optimistically hydrate from cached user (set during login) to avoid guard flicker
			try {
				const cached = localStorage.getItem('currentUser');
				if (cached) {
					const parsed = JSON.parse(cached);
					if (parsed && parsed.id && parsed.email) setUser(parsed);
				}
			} catch {}
			setAuthLoading(true);
			try {
				const res = await fetch(`${API_URL}/api/users/me`, {
					headers: { Authorization: `Bearer ${token}` }
				});
				if (res.status === 404) {
					// Endpoint not available yet; keep cached user
					setAuthLoading(false);
					return;
				}
				if (res.status === 401 || res.status === 403) {
					// Invalid/expired token – clear and reset
					localStorage.removeItem('token');
					localStorage.removeItem('currentUser');
					setUser(null);
					return;
				}
				if (res.ok) {
					const data = await res.json();
					if (!data?.user) {
						// Token invalid or user missing; clear and broadcast
						localStorage.removeItem('token');
						localStorage.removeItem('currentUser');
						setUser(null);
						try { window.dispatchEvent(new Event('auth:changed')); } catch {}
					} else {
						try { localStorage.setItem('currentUser', JSON.stringify(data.user)); } catch {}
						setUser(data.user);
					}
				} else {
					// Non-ok (non-404/401/403) – keep cached user
				}
			} catch {
				// Network/API failure: treat as logged out to avoid stuck loading
				try { localStorage.removeItem('token'); } catch {}
				try { localStorage.removeItem('currentUser'); } catch {}
				setUser(null);
				try { window.dispatchEvent(new Event('auth:changed')); } catch {}
			} finally {
				setAuthLoading(false);
			}
		}
		fetchMe();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isLoggedIn]);

	// React to explicit auth change events (login/logout) and storage changes (other tabs)
	useEffect(() => {
		const handleAuthChanged = () => {
			// Re-run the /me fetch by toggling authLoading or simply calling the same logic
			const token = localStorage.getItem('token');
			if (!token) {
				setUser(null);
				return;
			}
			setAuthLoading(true);
			fetch(`${API_URL}/api/users/me`, {
				headers: { Authorization: `Bearer ${token}` }
			})
				.then(async (r) => {
					if (r.status === 404) return { user: JSON.parse(localStorage.getItem('currentUser') || 'null') };
					if (r.ok) return r.json();
					return { user: null };
				})
				.then((data) => {
					if (!data?.user) {
						try { localStorage.removeItem('token'); } catch {}
						setUser(null);
					} else {
						setUser(data.user);
					}
				})
				.catch(() => {
					try { localStorage.removeItem('token'); } catch {}
					setUser(null);
				})
				.finally(() => setAuthLoading(false));
		};
		window.addEventListener('auth:changed', handleAuthChanged);
		window.addEventListener('storage', handleAuthChanged);
		return () => {
			window.removeEventListener('auth:changed', handleAuthChanged);
			window.removeEventListener('storage', handleAuthChanged);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Fetch CFA courses for dropdown (fetch on mount and when user changes)
	useEffect(() => {
		api.get('/api/learning/courses/public')
			.then((res) => {
				const courses = res.data?.courses || [];
				// Filter courses that start with "CFA" (case-insensitive)
				const cfa = courses.filter(c => {
					if (!c.name) return false;
					const nameUpper = c.name.toUpperCase().trim();
					return nameUpper.startsWith('CFA');
				});
				console.log('CFA courses found:', cfa.length, cfa.map(c => c.name));
				setCfaCourses(cfa);
			})
			.catch((e) => {
				console.error('Failed to fetch CFA courses:', e);
				setCfaCourses([]);
			});
	}, []); // Fetch on mount

	// Fetch course in progress for students (only when logged in as student); hide header button when no course in progress
	useEffect(() => {
		if (!user || user.role !== 'STUDENT') {
			setCourseInProgress(null);
			return;
		}
		api.get('/api/learning/me/courses')
			.then((res) => {
				const courses = res.data?.courses || [];
				// First course not yet completed (same as Continue Learning on dashboard: exclude enrollmentStatus === 'COMPLETED')
				const next = courses.find((c) => c.enrollmentStatus !== 'COMPLETED');
				setCourseInProgress(next ? { courseId: next.courseId } : null);
			})
			.catch(() => setCourseInProgress(null));
	}, [user]);

	const logout = () => {
		localStorage.removeItem('token');
		localStorage.removeItem('currentUser');
		setUser(null);
		// inform any listeners
		window.dispatchEvent(new Event('auth:changed'));
		navigate('/');
	};

	const exploreMenu = {
		items: [
			{ key: 'courses', label: <Link to="/courses">Courses</Link> },
			{ key: 'about-cfa', label: <Link to="/about-cfa">About CFA</Link> },
			{ key: 'faq', label: <Link to="/faq">FAQ</Link> },
			{ key: 'careers', label: <Link to="/careers">Careers</Link> }
		]
	};

	const exploreDropdownContent = (
		<Card size="small" style={{ minWidth: 280 }} className="shadow-lg">
			<Typography.Text strong style={{ color: '#102540' }}>Explore</Typography.Text>
			<div style={{ marginTop: 8 }}>
				<Link to="/courses" style={{ display: 'block', padding: '6px 0', color: '#102540' }}>Courses</Link>
				<Link to="/about-cfa" style={{ display: 'block', padding: '6px 0', color: '#102540' }}>About CFA Program</Link>
				<Link to="/formula-book" style={{ display: 'block', padding: '6px 0', color: '#102540' }}>Formula Book</Link>
				<Link to="/faq" style={{ display: 'block', padding: '6px 0', color: '#102540' }}>FAQ</Link>
				<Link to="/careers" style={{ display: 'block', padding: '6px 0', color: '#102540' }}>Careers</Link>
			</div>
		</Card>
	);

	const jobsMenu = {
		items: [
			{ key: 'careers', label: <Link to="/careers">Careers</Link> }
		]
	};

	const accountMenuItems = user
		? [
				{
					key: 'me',
					label: (
						<Link to="/account">
							<div className="flex items-center gap-2 py-1">
								<UserOutlined className="text-[#102540]" />
								<div>
									<div className="font-medium">My Profile</div>
									<div className="text-xs text-gray-500">{user?.email}</div>
								</div>
							</div>
						</Link>
					)
				},
				user?.role === 'ADMIN'
					? {
							key: 'admin',
							label: (
								<Link to="/admin">
									<div className="flex items-center gap-2 py-1">
										<CrownOutlined className="text-[#102540]" />
										<div>
											<div className="font-medium">Admin Dashboard</div>
											<div className="text-xs text-gray-500">Manage content & users</div>
										</div>
									</div>
								</Link>
							)
					  }
					: null,
				{ type: 'divider' },
				{
					key: 'logout',
					label: (
						<button onClick={logout} className="w-full text-left">
							<div className="flex items-center gap-2 py-1">
								<LoginOutlined rotate={180} className="text-[#102540]" />
								<div className="font-medium">Logout</div>
							</div>
						</button>
					)
				}
		  ].filter(Boolean)
		: authLoading
		? [
				{
					key: 'loading',
					label: (
						<div className="flex items-center gap-2 py-1">
							<UserOutlined className="text-[#102540]" />
							<div>
								<div className="font-medium">Loading account…</div>
								<div className="text-xs text-gray-500">Please wait</div>
							</div>
						</div>
					),
					disabled: true
				}
		  ]
		: [
				{
					key: 'login',
					label: (
						<Link to="/login">
							<div className="flex items-center gap-2 py-1">
								<LoginOutlined className="text-[#102540]" />
								<div>
									<div className="font-medium">Login</div>
									<div className="text-xs text-gray-500">Sign in as Student</div>
								</div>
							</div>
						</Link>
					)
				},
				{
					key: 'admin-login',
					label: (
						<Link to="/admin/login">
							<div className="flex items-center gap-2 py-1">
								<CrownOutlined className="text-[#102540]" />
								<div>
									<div className="font-medium">Admin Login</div>
									<div className="text-xs text-gray-500">Sign in to Admin</div>
								</div>
							</div>
						</Link>
					)
				},
				{ type: 'divider' },
				{
					key: 'register',
					label: (
						<Link to="/register">
							<div className="flex items-center gap-2 py-1">
								<UserAddOutlined className="text-[#102540]" />
								<div>
									<div className="font-medium">Register</div>
									<div className="text-xs text-gray-500">Create a new account</div>
								</div>
							</div>
						</Link>
					)
				}
		  ];

	// Route guards are memoized so location changes do not create new component
	// identities and remount the active viewer on every page/slide navigation.
	const { RequireAuth, RequireAdmin, RequireStudent } = React.useMemo(() => {
		function RequireAuth({ children }) {
			const token = localStorage.getItem('token');
			if (!token) return <Navigate to="/" replace />;
			if (authLoading || !user) return <div />;
			return children;
		}

		function RequireAdmin({ children }) {
			const token = localStorage.getItem('token');
			if (!token) return <Navigate to="/" replace />;
			if (authLoading || !user) return <div />;
			if (user.role !== 'ADMIN') return <Navigate to="/" replace />;
			return children;
		}

		function RequireStudent({ children }) {
			const token = localStorage.getItem('token');
			if (!token) return <Navigate to="/" replace />;
			if (authLoading || !user) return <div />;
			if (user.role !== 'STUDENT') return <Navigate to="/" replace />;
			return children;
		}

		return { RequireAuth, RequireAdmin, RequireStudent };
	}, [authLoading, user]);
	const isSlideViewer = /^\/learning\/slides\/[^/]+/.test(location.pathname);
	const isSummaryViewer = /^\/learning\/summary-sheets\/[^/]+/.test(location.pathname);
	const isFormulaViewer = /^\/learning\/formula-books\/[^/]+/.test(location.pathname);
	const isModuleNotesPdfViewer = /^\/learning\/module-notes-pdf\/[^/]+/.test(location.pathname);
	const isFullScreenViewer = isSlideViewer || isSummaryViewer || isFormulaViewer || isModuleNotesPdfViewer;
	const isExamTakePage = /^\/student\/(?:exam|exams\/take)\//.test(location.pathname);
	const isMockExamsPage = /^\/student\/(?:mock-exams|milven-mocks)\/?$/.test(location.pathname);
	const isPublicPage = !isFullScreenViewer && !location.pathname.startsWith('/admin') && !location.pathname.startsWith('/student') && location.pathname !== '/account';
	const marketingPaths = new Set(['/', '/courses', '/about-cfa', '/faq', '/careers', '/formula-book', '/videos']);
	const isMarketingPage = isPublicPage && (marketingPaths.has(location.pathname) || location.pathname.startsWith('/course/'));

	return (
		<Layout style={{ minHeight: '100vh' }} className="bg-[#f4f7fb]">
			{isPublicPage && (
				<div
					style={{
						position: 'fixed',
						top: 0,
						left: 0,
						right: 0,
						height: TOP_BAR_HEIGHT,
						background: '#0b2a3a',
						zIndex: 1001,
						display: 'flex',
						alignItems: 'center',
						overflow: 'hidden'
					}}
				>
					<style>{`
						@keyframes cfa-marquee {
							0% { transform: translateX(0); }
							100% { transform: translateX(-50%); }
						}
						.cfa-marquee-track {
							animation: cfa-marquee 25s linear infinite;
							display: flex;
							width: max-content;
							gap: 4em;
						}
						.cfa-marquee-track span { white-space: nowrap; }
					`}</style>
					<div className="cfa-marquee-track">
						<Typography.Text
							component="span"
							style={{
								color: 'rgba(255,255,255,0.95)',
								fontSize: 13,
								fontWeight: 600,
								letterSpacing: '0.04em',
								textTransform: 'uppercase'
							}}
						>
							Prepare for the CFA® Program — Study. Practice. Pass.
						</Typography.Text>
						<Typography.Text
							component="span"
							style={{
								color: 'rgba(255,255,255,0.95)',
								fontSize: 13,
								fontWeight: 600,
								letterSpacing: '0.04em',
								textTransform: 'uppercase'
							}}
						>
							Prepare for the CFA® Program — Study. Practice. Pass.
						</Typography.Text>
					</div>
				</div>
			)}
			{!isFullScreenViewer && <PublicHeader
				logoUrl={logoUrl}
				brandName={brandName}
				exploreMenu={exploreMenu}
				exploreDropdownContent={exploreDropdownContent}
				jobsMenu={jobsMenu}
				accountMenuItems={accountMenuItems}
				screens={screens}
				user={user}
				courseInProgress={courseInProgress}
				location={location}
				navigate={navigate}
				cfaCourses={cfaCourses}
				hasTopBar={isPublicPage}
			/>}
			{/* CTA strip below header (only on homepage and when logged out) */}
			{!isLoggedIn && location.pathname === '/' && (
			<div className="bg-gray-50 border-b border-gray-100 mt-6 md:mt-8">
				<div className="max-w-screen-xl mx-auto px-4 py-3">
					<div className="flex justify-center">
						<motion.div
							className="p-[3px] rounded-full bg-gradient-to-r from-sky-400/40 via-blue-400/35 to-indigo-400/40 shadow-xl"
							initial={{ opacity: 0, y: -4 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ duration: 0.4 }}
						>
							<div className="flex items-center gap-5 rounded-full px-2 pr-4 py-2 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/60">
								<Button
									type="primary"
									size="large"
									icon={<BookOutlined />}
									shape="round"
									style={{
										background: 'linear-gradient(135deg,#102540 0%,#1b3a5b 50%,#274a74 100%)',
										color: '#ffffff',
										border: 'none',
										boxShadow: '0 10px 22px rgba(16,37,64,0.35)'
									}}
									onClick={() => navigate('/courses')}
								>
									Learn & Get Certificates
								</Button>
								<div className="hidden sm:flex items-center gap-2 text-[#102540] hover:text-[#0c1e33] transition">
									<span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-sky-400/25 via-indigo-400/25 to-violet-400/25 text-[#102540] shadow-md ring-1 ring-[#102540]/20">
										<SolutionOutlined />
									</span>
									<span>Build Your Career</span>
								</div>
								<div className="hidden sm:flex items-center gap-2 text-[#102540] hover:text-[#0c1e33] transition">
									<span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-emerald-400/25 via-teal-400/25 to-cyan-400/25 text-[#102540] shadow-md ring-1 ring-[#102540]/20">
										<DollarCircleOutlined />
									</span>
									<span>Earn On MILVEN</span>
								</div>
							</div>
						</motion.div>
					</div>
				</div>
			</div>
			)}
			<Content className={isMarketingPage ? 'public-marketing-content' : ''} style={isFullScreenViewer ? { padding: 0, maxWidth: '100%', width: '100%' } : isExamTakePage ? { padding: 0, maxWidth: '100%', width: '100%', overflow: 'visible' } : isMockExamsPage ? { padding: 0, maxWidth: '100%', width: '100%' } : { padding: screens.md ? '24px' : '12px', maxWidth: '100%', margin: '0 auto', width: '100%' }}>
				<Suspense fallback={<RouteFallback />}>
				<Routes>
					<Route path="/" element={<Home />} />
					<Route path="/login" element={<LoginPage />} />
					<Route path="/register" element={<RegisterPage />} />
					<Route path="/verify-email" element={<VerifyEmailPage />} />
					<Route path="/forgot-password" element={<ForgotPasswordPage />} />
					<Route path="/reset-password" element={<ResetPasswordPage />} />
					<Route path="/exams/builder" element={<ExamBuilder />} />
					<Route path="/exams/take/:attemptId" element={<ExamTake />} />
					<Route path="/exams/result/:attemptId" element={<ExamResult />} />
					<Route path="/courses" element={<CoursesPage />} />
					<Route path="/course/:courseId" element={<CourseDetail />} />
					<Route path="/videos" element={<Videos />} />
					<Route path="/careers" element={<Careers />} />
					<Route path="/careers/:slug" element={<CareerGuidePage />} />
					<Route path="/about-cfa" element={<AboutCfa />} />
					<Route path="/formula-book" element={<FormulaBook />} />
					<Route path="/faq" element={<Faq />} />
					<Route path="/account" element={<RequireAuth><StudentLayout /></RequireAuth>}>
						<Route index element={<Account />} />
					</Route>
					<Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
						<Route index element={<AdminDashboard />} />
						<Route path="users" element={<AdminUsers />} />
						<Route path="courses" element={<AdminCourses />} />
						<Route path="courses/:id" element={<AdminCourseView />} />
						<Route path="courses/:id/preview" element={<AdminCoursePreview />} />
						<Route path="levels" element={<AdminLevels />} />
						<Route path="products" element={<AdminProducts />} />
						<Route path="students" element={<AdminStudents />} />
						<Route path="students/:id" element={<AdminStudentView />} />
						<Route path="roles" element={<AdminRoles />} />
						{/* Removed explicit Create Course submenu; creation happens in Courses drawer */}
						<Route path="courses/pricing" element={<Placeholder title="Course Pricing" />} />
						<Route path="materials" element={<AdminMaterials />} />
						<Route path="topics" element={<AdminTopics />} />
						<Route path="volumes" element={<AdminVolumes />} />
						<Route path="formulas" element={<AdminFormulas />} />
						<Route path="summary-sheets" element={<AdminSummarySheets />} />
						<Route path="module-notes" element={<AdminModuleNotes />} />
						<Route path="slides" element={<AdminSlides />} />
						<Route path="documents" element={<AdminDocuments />} />
						<Route path="pdf-mapping" element={<AdminPdfMapping />} />
						<Route path="questions" element={<AdminQuestions />} />
						<Route path="mcp-imports" element={<AdminMcpImports />} />
						<Route path="questions/:id/edit" element={<AdminQuestionEdit />} />
						<Route path="topics/:id/preview" element={<AdminTopicPreview />} />
						<Route path="exams/:id/edit" element={<AdminExamEditor />} />
						<Route path="revision" element={<AdminRevision />} />
						<Route path="exams/builder" element={<AdminExamBuilder />} />
						<Route path="exams" element={<AdminExams />} />
						<Route path="mock-exams" element={<AdminMockExams />} />
						<Route path="reports" element={<AdminReports />} />
						<Route path="enrollments" element={<Placeholder title="Enrolled Students" />} />
						<Route path="progress" element={<Placeholder title="Progress Tracking" />} />
						<Route path="invoices" element={<AdminInvoices />} />
						<Route path="purchases" element={<AdminPurchases />} />
						<Route path="subscriptions" element={<AdminSubscriptions />} />
						<Route path="taxes" element={<AdminTaxes />} />
						<Route path="settings" element={<AdminSettings />} />
					</Route>
					{/* Student Portal */}
					<Route path="/student" element={<RequireStudent><StudentLayout /></RequireStudent>}>
						<Route index element={<StudentDashboard />} />
						<Route path="courses" element={<StudentCourses />} />
						<Route path="learning" element={<StudentLearning />} />
						<Route path="exams" element={<StudentExams />} />
						<Route path="exam/:attemptId" element={<ExamTake />} />
						<Route path="exams/take/:attemptId" element={<ExamTake />} />
						<Route path="exams/result/:attemptId" element={<ExamResult />} />
						<Route path="mistakes" element={<StudentMistakes />} />
						<Route path="revision" element={<StudentRevision />} />
						<Route path="comparison" element={<StudentComparison />} />
						<Route path="mock-exams" element={<StudentMockExams />} />
						<Route path="mock-exams/:mockExamId/results" element={<WholeExamResult />} />
						<Route path="milven-mocks" element={<StudentMilvenMocks />} />
						<Route path="formula-book" element={<StudentFormulaBook />} />
						<Route path="summary-sheets" element={<StudentSummarySheets />} />
						<Route path="module-notes" element={<StudentModuleNotes />} />
						<Route path="slides" element={<StudentSlides />} />
						<Route path="billing" element={<StudentBilling />} />
						<Route path="invoices" element={<StudentInvoices />} />
						<Route path="account" element={<Account />} />
						<Route path="learn/:id" element={<AdminCoursePreview />} />
					</Route>
					<Route path="/learning/slides/:presentationId" element={<RequireAuth><SlideViewerPage /></RequireAuth>} />
					<Route path="/learning/summary-sheets/:id" element={<RequireAuth><SummarySheetPdfViewer /></RequireAuth>} />
					<Route path="/learning/formula-books/:id" element={<RequireAuth><FormulaBookPdfViewer /></RequireAuth>} />
					<Route path="/learning/module-notes-pdf/:id" element={<RequireAuth><ModuleNotePdfViewer /></RequireAuth>} />
					{/* Learning route */}
					{/* removed standalone /learn; now under /student/learn/:id */}
					<Route path="/admin/login" element={<AdminLoginPage />} />
					<Route path="/admin/topics" element={<AdminTopics />} />
					<Route path="/admin/revision" element={<AdminRevision />} />
					<Route path="/admin/videos" element={<AdminVideos />} />
				</Routes>
				</Suspense>
			</Content>
			{!isFullScreenViewer && (location.pathname.startsWith('/admin') || location.pathname.startsWith('/student') ? (
				<Footer className="bg-[#102540] text-white" style={{ padding: '12px 24px' }}>
					<div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
						<Typography.Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>
							{new Date().getFullYear()} Milven Finance School
						</Typography.Text>
					</div>
				</Footer>
			) : (
				<Footer className="bg-[#102540] text-white" style={{ padding: 0 }}>
					<div className="max-w-screen-xl mx-auto px-4 py-12">
						<Row gutter={[24, 24]}>
							<Col xs={24} sm={12} lg={6}>
								<Typography.Title level={5} style={{ color: 'white', marginBottom: 12 }}>PROGRAMS</Typography.Title>
								<div className="h-px bg-white/10 mb-4" />
								<ul className="space-y-2 text-gray-200">
									<li><Link to="/courses" className="hover:text-white text-gray-200">CFA Courses</Link></li>
									<li><Link to="/about-cfa" className="hover:text-white text-gray-200">About the CFA® Program</Link></li>
								</ul>
							</Col>
							<Col xs={24} sm={12} lg={6}>
								<Typography.Title level={5} style={{ color: 'white', marginBottom: 12 }}>RESOURCES</Typography.Title>
								<div className="h-px bg-white/10 mb-4" />
								<ul className="space-y-2 text-gray-200">
									<li><Link to="/faq" className="hover:text-white text-gray-200">FAQ</Link></li>
									<li><Link to="/careers" className="hover:text-white text-gray-200">Careers</Link></li>
								</ul>
							</Col>
							<Col xs={24} sm={12} lg={6}>
								<Typography.Title level={5} style={{ color: 'white', marginBottom: 12 }}>CFA INSTITUTE</Typography.Title>
								<div className="h-px bg-white/10 mb-4" />
								<ul className="space-y-2 text-gray-200">
									<li><a className="hover:text-white text-gray-200" href="https://www.cfainstitute.org/" target="_blank" rel="noopener noreferrer">Official website</a></li>
									<li><a className="hover:text-white text-gray-200" href="https://www.cfainstitute.org/en/programs/cfa" target="_blank" rel="noopener noreferrer">CFA Program</a></li>
								</ul>
							</Col>
							<Col xs={24} sm={12} lg={6}>
								<Typography.Title level={5} style={{ color: 'white', marginBottom: 12 }}>CONNECT</Typography.Title>
								<div className="h-px bg-white/10 mb-4" />
								<ul className="space-y-2 text-gray-200">
									<li><a className="hover:text-white text-gray-200" href="#">Contact Us</a></li>
									<li className="flex gap-3 mt-2">
										<a href="#" aria-label="Facebook" className="text-white/70 hover:text-white"><FacebookFilled /></a>
										<a href="#" aria-label="Twitter" className="text-white/70 hover:text-white"><TwitterSquareFilled /></a>
										<a href="#" aria-label="LinkedIn" className="text-white/70 hover:text-white"><LinkedinFilled /></a>
									</li>
								</ul>
							</Col>
						</Row>
						<div className="h-px bg-white/10 my-8" />
						<div className="flex flex-col md:flex-row items-center justify-between gap-3 text-gray-300">
							<div className="flex items-center gap-3">
								<img src={logoDarkUrl} alt={brandName} className="h-6 w-auto" />
							</div>
							<div className="text-center md:text-right">
								<Typography.Text style={{ color: 'rgba(255,255,255,0.7)' }}>
									© {new Date().getFullYear()} {brandName}. All rights reserved.
								</Typography.Text>
							</div>
						</div>
					</div>
				</Footer>
			))}
		</Layout>
	);
}


