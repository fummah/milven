import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const layout = read('src/pages/admin/AdminLayout.jsx');
const css = read('src/styles/admin-sidebar.css');
const main = read('src/main.jsx');
const designSystem = read('src/styles/design-system.css');

test('admin sidebar uses Lucide icons for every existing menu and submenu', () => {
	assert.match(layout, /from 'lucide-react'/);
	assert.doesNotMatch(layout, /@tabler\/icons-react/);
	assert.doesNotMatch(layout, /GraduationCap|[🎓🎉]/);

	const expectedIconMarkup = [
		// Top-level menu items, including parents.
		'icon(LayoutDashboard)',
		"parentBadge(Users, 'Users')",
		"parentBadge(BookOpen, 'Courses')",
		"parentBadge(BookOpenText, 'Learning')",
		"parentBadge(CalendarDays, 'Exams')",
		"parentBadge(ChartNoAxesCombined, 'Reports')",
		"parentBadge(Wallet, 'Billing')",
		'icon(Settings)',
		// Submenu items.
		'icon(UserRound)',
		'icon(Users)',
		'icon(ShieldCheck)',
		'icon(Library)',
		'icon(BookMarked)',
		'icon(Database)',
		'icon(FileInput)',
		'icon(Files)',
		'icon(Layers)',
		'icon(Calculator)',
		'icon(FileText)',
		'icon(NotebookPen)',
		'icon(Presentation)',
		'icon(FileStack)',
		'icon(FolderTree)',
		'icon(ClipboardPenLine)',
		'icon(ClipboardList)',
		'icon(ChartPie)',
		'icon(Package)',
		'icon(ShoppingCart)',
		'icon(ReceiptText)',
		'icon(CreditCard)',
		'icon(Percent)'
	];
	for (const marker of expectedIconMarkup) {
		assert.ok(layout.includes(marker), `expected Lucide icon markup: ${marker}`);
	}

	const childIcons = layout.match(/key: '[^']+'[\s\S]*?icon: (?:modernBadge|subMenuBadge|parentBadge)\(/g) || [];
	assert.ok(childIcons.length >= 30, 'all admin menu entries should define an icon');
	assert.doesNotMatch(layout, /key: '[^']+'(?:(?!icon:).){0,180}label:/s);
	assert.equal((layout.match(/icon: modernBadge\(icon\(/g) || []).length, 2, 'Dashboard and Settings are direct icon items');
	assert.equal((layout.match(/icon: parentBadge\(/g) || []).length, 6, 'all six submenu parents keep icons');
	assert.equal((layout.match(/subMenuBadge\(icon\(/g) || []).length, 25, 'all 25 existing submenu children keep icons');
});

test('admin sidebar preserves existing menu names, hierarchy, and routes', () => {
	const expectedRoutes = [
		['Dashboard', '/admin'],
		['Users', '/admin/users'],
		['Candidates', '/admin/students'],
		['Roles', '/admin/roles'],
		['Courses', '/admin/courses'],
		['Volumes', '/admin/volumes'],
		['Learning Modules', '/admin/topics'],
		['Questions', '/admin/questions'],
		['MCP Imports', '/admin/mcp-imports'],
		['Learning Materials', '/admin/materials'],
		['Levels', '/admin/levels'],
		['Milven Formula Book', '/admin/formulas'],
		['Milven Summary Sheets', '/admin/summary-sheets'],
		['Milven Module Notes', '/admin/module-notes'],
		['Milven Slides', '/admin/slides'],
		['Curriculum Docs', '/admin/documents'],
		['PDF Mapping', '/admin/pdf-mapping'],
		['Exams', '/admin/exams'],
		['Exam Builder', '/admin/exams/builder'],
		['Mock Exams', '/admin/mock-exams'],
		['Overview', '/admin/reports'],
		['Products', '/admin/products'],
		['Purchases', '/admin/purchases'],
		['Invoices', '/admin/invoices'],
		['Subscriptions', '/admin/subscriptions'],
		['Taxes', '/admin/taxes'],
		['Settings', '/admin/settings']
	];
	for (const [label, route] of expectedRoutes) {
		assert.ok(layout.includes(`<Link to="${route}">${label}</Link>`), `route preserved: ${label} -> ${route}`);
	}
	for (const parent of ["label: 'Users'", "label: 'Courses'", "label: 'Learning'", "label: 'Exams'", "label: 'Reports'", "label: 'Billing'"]) {
		assert.ok(layout.includes(parent), `parent label preserved: ${parent}`);
	}
	assert.match(layout, /const menuItems = \[[\s\S]*key: 'dashboard'[\s\S]*key: 'users'[\s\S]*key: 'courses'[\s\S]*key: 'learning'[\s\S]*key: 'exams'[\s\S]*key: 'reports'[\s\S]*key: 'billing'[\s\S]*key: 'settings'/);
});

test('collapsed admin sidebar supports direct navigation, flyouts, tooltips, and keyboard closure', () => {
	assert.match(layout, /const directNavigationPaths = \{\s*dashboard: '\/admin',\s*settings: '\/admin\/settings'\s*\};/);
	assert.match(layout, /const navigate = useNavigate\(\);/);
	assert.match(layout, /const handleMenuNavigation = \(\{ key \}\) => \{[\s\S]*?const path = directNavigationPaths\[key\];[\s\S]*?if \(path\) navigate\(path\);[\s\S]*?setCollapsedOpenKeys\(\[\]\);[\s\S]*?\};/);
	assert.match(layout, /onClick=\{handleMenuNavigation\}/);
	assert.match(layout, /openKeys=\{collapsed \? collapsedOpenKeys : openKeys\}/);
	assert.match(layout, /onOpenChange=\{\(keys\) => \{[\s\S]*?if \(collapsed\) setCollapsedOpenKeys\(keys\);[\s\S]*?else setOpenKeys\(keys\);[\s\S]*?\}\}/);
	assert.match(layout, /onKeyDown=\{handleCollapsedMenuKeyDown\}/);
	assert.match(layout, /const handleCollapsedMenuKeyDown = event => \{/);
	assert.match(layout, /event\.key === 'Escape'/);
	assert.match(layout, /title: 'Dashboard'/);
	assert.match(layout, /title: 'Settings'/);
	assert.match(layout, /<Tooltip title=\{label\} placement="top" mouseEnterDelay=\{0\.45\}>/);

	for (const key of ['users', 'courses', 'learning', 'exams', 'reports', 'billing']) {
		assert.match(layout, new RegExp(`popupClassName: 'admin-submenu-popup admin-submenu-${key} milven-admin-popup'`), `${key} flyout class`);
	}
	assert.equal((layout.match(/popupOffset: \[10, 0\]/g) || []).length, 6, 'flyouts offset away from the collapsed sider');
});

test('admin sidebar styles define compact icon submenus, navy/gold states, and unclipped flyouts', () => {
	assert.match(main, /import '\.\/styles\/student-portal\.css';\s*import '\.\/styles\/admin-sidebar\.css';/);
	assert.match(designSystem, /\.admin-sider \.ant-menu-sub \.nav-icon/);

	assert.match(css, /\.milven-admin-surface \.ant-menu-item,\s*\.milven-admin-surface \.ant-menu-submenu-title\s*\{[^}]*display:\s*flex;[^}]*\}/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-item-icon\s*\{[^}]*flex:\s*0 0 16px;[^}]*margin-inline-end:\s*10px !important;/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-sub \.ant-menu-item\s*\{[^}]*height:\s*34px !important;[^}]*padding-left:\s*42px !important;/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-sub \.ant-menu-item \.nav-icon\s*\{[^}]*display:\s*inline-flex !important;[^}]*width:\s*16px;[^}]*height:\s*16px;/s);
	assert.match(css, /\.milven-admin-surface \.nav-icon\s*\{[^}]*display:\s*inline-flex !important;[^}]*width:\s*16px;[^}]*height:\s*16px;/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-item \.ant-menu-title-content,[\s\S]*?min-width:\s*0;[^}]*margin-inline-start:\s*0 !important;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s);

	assert.match(css, /#081528 0%[\s\S]*#102a4c 100%/);
	assert.match(css, /\.milven-admin-surface \.ant-menu-item:hover,[\s\S]*?background:\s*rgba\(255, 255, 255, 0\.055\) !important;/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-item-selected,[\s\S]*?color:\s*#ffffff !important;/s);
	assert.match(css, /\.milven-admin-surface \.ant-menu-sub \.ant-menu-item-selected \.nav-icon\s*\{[^}]*color:\s*#f0cf7a;/s);
	assert.match(css, /background:\s*#e2b13c;/);

	assert.match(css, /\.milven-admin-sider\.ant-layout-sider-collapsed \.ant-menu-item,\s*\.milven-admin-sider\.ant-layout-sider-collapsed \.ant-menu-submenu-title\s*\{[^}]*justify-content:\s*center;[^}]*width:\s*48px !important;/s);
	assert.match(css, /\.milven-admin-sider\.ant-layout-sider-collapsed \.ant-menu-item \.ant-menu-title-content,[\s\S]*?display:\s*none !important;/s);

	assert.match(css, /\.admin-submenu-popup\.ant-menu-submenu-popup,\s*\.admin-submenu-popup\s*\{[^}]*z-index:\s*1060 !important;/s);
	assert.match(css, /\.admin-submenu-popup \.ant-menu\s*\{[^}]*overflow-y:\s*auto;[^}]*border-radius:\s*12px !important;[^}]*linear-gradient\(180deg, #0b1d35 0%, #102a4c 100%\) !important;/s);
	assert.match(css, /\.admin-submenu-popup \.ant-menu-item\s*\{[^}]*height:\s*34px !important;[^}]*line-height:\s*34px !important;/s);
	assert.match(css, /\.admin-submenu-popup \.ant-menu-item \.ant-menu-item-icon\s*\{[^}]*flex:\s*0 0 16px;[^}]*margin-inline-end:\s*10px !important;/s);
	assert.match(css, /\.admin-submenu-popup \.ant-menu-item \.ant-menu-title-content\s*\{[^}]*margin-inline-start:\s*0 !important;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s);

	assert.match(css, /\.admin-mobile-menu-trigger\.ant-btn\s*\{/);
	assert.match(css, /\.milven-admin-drawer \.ant-drawer-body\s*\{[^}]*overflow-x:\s*hidden;/s);
});
