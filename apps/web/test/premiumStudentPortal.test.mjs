import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	clearCourseAcademicMetricsCache,
	extractAcademicMetrics,
	loadCourseAcademicMetrics,
	loadCoursesAcademicMetrics
} from '../src/lib/studentCourses.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const layout = read('../src/pages/student/StudentLayout.jsx');
const sidebar = read('../src/components/student/MilvenStudentSidebar.jsx');
const identity = read('../src/components/student/MilvenSidebarIdentityCard.jsx');
const navigationItem = read('../src/components/student/MilvenNavigationItem.jsx');
const portalCss = read('../src/styles/student-portal.css');
const sharedSidebarCss = read('../src/styles/sidebar-menu.css');
const indexCss = read('../src/index.css');
const designCss = read('../src/styles/design-system.css');
const app = read('../src/App.jsx');
const theme = read('../src/lib/theme.js');
const tailwind = read('../tailwind.config.cjs');
const hero = read('../src/components/student/MilvenPageHero.jsx');
const page = read('../src/pages/student/StudentCourses.jsx');
const cover = read('../src/components/courses/MilvenCourseCover.jsx');

test('premium sidebar identity card uses BookOpen, architecture art, gold curves and collapse control', () => {
	assert.match(identity, /BookOpen/);
	assert.match(identity, /Student Portal/);
	assert.match(identity, /Milven Finance School/);
	assert.match(identity, /milven-identity-architecture/);
	assert.match(identity, /InstitutionArchitecture/);
	assert.match(identity, /PanelLeftClose/);
	assert.match(identity, /PanelLeftOpen/);
	assert.match(identity, /aria-label=\{collapsed \? expandLabel : collapseLabel\}/);
	assert.match(identity, /milven-identity-curve/);
	assert.doesNotMatch(identity, /GraduationCap/);
	assert.doesNotMatch(identity, /IconSchool/);
});

test('sidebar wrapper keeps the collapsed and floating submenu behaviour with gold bottom curves', () => {
	assert.match(sidebar, /Sider/);
	assert.match(sidebar, /collapsible/);
	assert.match(sidebar, /collapsed=\{collapsed\}/);
	assert.match(sidebar, /onCollapse=\{onCollapse\}/);
	assert.match(sidebar, /width=\{width\}/);
	assert.match(sidebar, /collapsedWidth=\{collapsedWidth\}/);
	assert.match(sidebar, /<SidebarGoldCurves \/>/);
	assert.match(sidebar, /milven-student-sider milven-student-surface/);
	assert.match(layout, /<MilvenStudentSidebar/);
	assert.match(layout, /width=\{260\}/);
	assert.match(layout, /collapsedWidth=\{68\}/);
	assert.match(layout, /onCollapse=\{handleSidebarCollapse\}/);
	assert.match(layout, /<MilvenSidebarIdentityCard/);
	assert.match(navigationItem, /<Link to=\{to\}/);
});

test('all student navigation submenus have the requested professional Lucide icons and routes', () => {
	const iconChecks = [
		['LayoutDashboard', '/student', 'Dashboard'],
		['LibraryBig', '/student/courses', 'My Courses'],
		['BookOpen', null, 'Learning'],
		['BookOpenText', '/student/learning', 'Learning Center'],
		['NotebookText', '/student/module-notes', 'Milven Notes'],
		['FileText', '/student/summary-sheets', 'Milven Summary'],
		['Calculator', '/student/formula-book', 'Milven Formula Book'],
		['Presentation', '/student/slides', 'Milven Slides'],
		['ClipboardPenLine', null, 'Exams & Practice'],
		['ListChecks', '/student/exams', 'Practice Questions'],
		['ClipboardCheck', '/student/mock-exams', 'Mock Exam'],
		['Files', '/student/milven-mocks', 'Milven Mock Exams'],
		['CircleAlert', '/student/mistakes', 'My Mistakes'],
		['ListTodo', '/student/revision', 'Revision List'],
		['ChartNoAxesCombined', '/student/comparison', 'Performance'],
		['Wallet', null, 'Account & Billing'],
		['UserRound', '/student/account', 'Profile'],
		['CreditCard', '/student/billing', 'Subscriptions'],
		['Receipt', '/student/invoices', 'Invoices']
	];
	for (const [iconName, route, label] of iconChecks) {
		assert.ok(layout.includes(iconName), `${iconName} should be imported and used`);
		assert.ok(layout.includes(label), `${label} label should exist`);
		if (route) assert.ok(layout.includes(route), `${route} should be preserved`);
	}
	assert.doesNotMatch(layout, /GraduationCap/);
	assert.doesNotMatch(layout, /IconSchool|IconCertificate|IconCertificate/);
	assert.match(layout, /popupClassName: 'student-submenu-popup/);
	assert.match(layout, /openKeys=\{collapsed \? collapsedOpenKeys : openKeys\}/);
	assert.match(layout, /Candidate Menu/);
	assert.match(layout, /milven-student-drawer/);
});

test('dark navy sidebar styling matches the compact premium dimensions and gold active accent', () => {
	assert.match(portalCss, /\.milven-student-sider\.ant-layout-sider\s*\{[\s\S]*linear-gradient\(180deg, #081528 0%, #0c203b 46%, #102a4c 100%\) !important;/s);
	assert.match(portalCss, /\.milven-sidebar-curves\s*\{/);
	assert.match(portalCss, /\.milven-identity-card\s*\{[^}]*min-height:\s*74px;[^}]*border:\s*1px solid rgba\(226, 190, 104, 0\.26\);/s);
	assert.match(portalCss, /\.milven-identity-mark\s*\{[^}]*border:\s*1px solid rgba\(232, 195, 104, 0\.68\);/s);
	assert.match(portalCss, /\.milven-student-surface \.ant-menu-item,\s*\.milven-student-surface \.ant-menu-submenu-title\s*\{[\s\S]*height:\s*42px !important;[\s\S]*font-size:\s*14px !important;/s);
	assert.match(sharedSidebarCss, /\.milven-student-surface \.nav-icon[\s\S]*flex:\s*0 0 20px !important;[\s\S]*width:\s*20px !important;[\s\S]*height:\s*20px !important;/s);
	assert.match(portalCss, /\.milven-student-surface \.ant-menu-item-selected,[\s\S]*?linear-gradient\(90deg, rgba\(212, 167, 44, 0\.16\)/s);
	assert.match(portalCss, /\.milven-student-surface \.ant-menu-item-selected::before\s*\{[\s\S]*width:\s*3px;[\s\S]*background:\s*#e2b13c;/s);
	assert.match(portalCss, /\.milven-student-surface \.ant-menu-sub \.ant-menu-item\s*\{[\s\S]*height:\s*34px !important;[\s\S]*padding-left:\s*42px !important;[\s\S]*font-size:\s*13\.5px !important;/s);
	assert.match(sharedSidebarCss, /\.milven-student-surface \.ant-menu-sub \.ant-menu-item \.nav-icon[\s\S]*flex:\s*0 0 18px !important;[\s\S]*width:\s*18px !important;[\s\S]*height:\s*18px !important;/s);
	assert.match(portalCss, /\.milven-student-surface \.ant-menu-item-divider,\s*\.milven-student-surface \.milven-nav-divider\s*\{/);
	assert.match(portalCss, /\.milven-student-drawer-root \.ant-drawer-content/);
	assert.match(layout, /type: 'divider'/);
	assert.doesNotMatch(layout, /style=\{\{ background: 'linear-gradient/);
});

test('global header removes Continue Learning and keeps responsive navigation controls', () => {
	assert.doesNotMatch(app, /Continue Learning/);
	assert.doesNotMatch(app, /milven-continue-learning/);
	assert.doesNotMatch(app, /courseInProgress/);
	assert.match(app, /milven-global-header/);
	assert.match(app, /IconMenu2/);
	assert.match(app, /IconDeviceMobile/);
	assert.match(app, /IconUserCircle/);
	assert.match(app, /aria-label="Account menu"/);
	assert.match(app, /Claim Your Certificates/);
	assert.match(app, /Find Jobs &amp; Careers/);
	assert.match(indexCss, /\.ant-layout-header\.milven-global-header/);
	assert.doesNotMatch(indexCss, /\.milven-continue-learning/);
});

test('hero and course artwork are local lightweight SVG/CSS with no external image requests', () => {
	assert.match(hero, /<svg/);
	assert.match(hero, /HeroArchitectureArt/);
	assert.match(hero, /preserveAspectRatio="xMaxYMid slice"/);
	assert.match(hero, /<HeroArchitectureArt \/>/);
	assert.match(cover, /<svg/);
	assert.match(cover, /\/brand\/logo-dark\.svg/);
	for (const source of [hero, cover, page]) {
		assert.doesNotMatch(source, /https?:\/\/[^"']+\.(?:png|jpe?g|webp|gif|svg)/i);
		assert.doesNotMatch(source, /unsplash|images\./i);
	}
});

test('academic module and volume counts come from existing hierarchy endpoints per canonical course', async () => {
	clearCourseAcademicMetricsCache();
	const calls = [];
	const responses = {
		volumes: { 'course-a': 8, 'course-b': 10 },
		modules: { 'course-a': 40, 'course-b': 46 }
	};
	const apiClient = {
		get: async (url, config) => {
			const courseId = config?.params?.courseId;
			calls.push(`${url}:${courseId}`);
			if (url === '/api/learning/volumes/public') {
				return { data: { volumes: Array.from({ length: responses.volumes[courseId] }, (_, index) => ({ id: `v${index}` })) } };
			}
			if (url === '/api/learning/modules/public') {
				return { data: { modules: Array.from({ length: responses.modules[courseId] }, (_, index) => ({ id: `m${index}` })) } };
			}
			throw new Error(`Unexpected url ${url}`);
		}
	};

	const metrics = await loadCoursesAcademicMetrics(apiClient, ['course-a', 'course-b', 'course-a']);
	assert.deepEqual(metrics['course-a'], { volumes: 8, modules: 40 });
	assert.deepEqual(metrics['course-b'], { volumes: 10, modules: 46 });
	assert.equal(calls.length, 4, 'both hierarchy endpoints once per unique course');
	assert.equal(calls.filter(call => call.endsWith(':course-a')).length, 2);
	assert.equal(calls.filter(call => call.endsWith(':course-b')).length, 2);

	const cached = await loadCourseAcademicMetrics(apiClient, 'course-a');
	assert.deepEqual(cached, { volumes: 8, modules: 40 });
	assert.equal(calls.length, 4, 'cached metrics avoid duplicate requests');

	clearCourseAcademicMetricsCache();
	assert.deepEqual(extractAcademicMetrics({ data: { volumes: [{ id: '1' }] } }, { data: { modules: [{ id: '1' }, { id: '2' }] } }), { volumes: 1, modules: 2 });
	assert.deepEqual(extractAcademicMetrics({}, {}), { volumes: null, modules: null });

	const failingClient = {
		get: async url => {
			if (url.includes('volumes')) throw new Error('network');
			return { data: { modules: [{ id: 'm1' }, { id: 'm2' }] } };
		}
	};
	assert.deepEqual(await loadCourseAcademicMetrics(failingClient, 'course-fail'), { volumes: null, modules: 2 });
	assert.deepEqual(await loadCourseAcademicMetrics(failingClient, 'course-fail-2'), { volumes: null, modules: 2 });
});

test('typography roles and clean blue-grey application background follow the academic design', () => {
	assert.match(indexCss, /--font-sans:\s*'Plus Jakarta Sans Variable', 'Plus Jakarta Sans',/);
	assert.match(indexCss, /--font-heading:\s*'Plus Jakarta Sans Variable', 'Plus Jakarta Sans',/);
	assert.match(indexCss, /--font-serif:\s*'Source Serif 4 Variable'/);
	assert.match(tailwind, /sans:\s*\['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"'/);
	assert.match(tailwind, /heading:\s*\['"Plus Jakarta Sans Variable"'/);
	assert.match(theme, /Plus Jakarta Sans Variable/);
	assert.match(theme, /Plus Jakarta Sans/);
	assert.match(designCss, /body\s*\{[\s\S]*background-color:\s*#f4f7fb;[\s\S]*linear-gradient\(180deg, #f8fafc 0%, #f1f5fa 100%\);/s);
	assert.match(designCss, /body::before\s*\{\s*display:\s*none;\s*\}/);
	assert.doesNotMatch(designCss, /background-size:\s*40px 40px/);
});
