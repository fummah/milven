import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const shared = read('src/styles/sidebar-menu.css');
const adminCss = read('src/styles/admin-sidebar.css');
const studentCss = read('src/styles/student-portal.css');
const adminLayout = read('src/pages/admin/AdminLayout.jsx');
const studentLayout = read('src/pages/student/StudentLayout.jsx');
const main = read('src/main.jsx');

test('both sidebars use 20px main icons and 18px submenu icons consistently', () => {
	assert.match(adminLayout, /const icon = \(Icon, size = 20\) => <Icon size=\{size\} strokeWidth=\{1\.75\} aria-hidden="true" \/>;/);
	assert.match(studentLayout, /const icon = \(Icon, size = 20\) => <Icon size=\{size\} strokeWidth=\{1\.75\} aria-hidden="true" \/>;/);

	const adminSubIcons = adminLayout.match(/subMenuBadge\(icon\([A-Za-z0-9]+, 18\)\)/g) || [];
	assert.equal(adminSubIcons.length, 25, 'all admin submenu icons request 18px');
	assert.doesNotMatch(adminLayout, /subMenuBadge\(icon\([A-Za-z0-9]+\)\)/);
	assert.doesNotMatch(adminLayout, /subMenuBadge\(icon\([A-Za-z0-9]+, (?:16|17)\)\)/);

	const studentSubIcons = studentLayout.match(/subMenuBadge\(icon\([A-Za-z0-9]+, 18\)\)/g) || [];
	assert.equal(studentSubIcons.length, 13, 'all student submenu icons request 18px');
	assert.doesNotMatch(studentLayout, /icon\([A-Za-z0-9]+, 17\)/);
});

test('shared sidebar geometry applies a 12px flex gap to main, submenu, flyout and drawer menus', () => {
	assert.match(main, /import '\.\/styles\/admin-sidebar\.css';\s*import '\.\/styles\/sidebar-menu\.css';/);

	const itemRule = shared.match(/\.milven-admin-surface \.ant-menu-item,[\s\S]*?\.student-submenu-popup \.ant-menu-item\s*\{[^}]+\}/s)?.[0] || '';
	assert.match(itemRule, /\.milven-admin-surface \.ant-menu-item,/);
	assert.match(itemRule, /\.milven-admin-surface \.ant-menu-submenu-title,/);
	assert.match(itemRule, /\.milven-student-surface \.ant-menu-item,/);
	assert.match(itemRule, /\.milven-student-surface \.ant-menu-submenu-title,/);
	assert.match(itemRule, /\.admin-submenu-popup \.ant-menu-item,/);
	assert.match(itemRule, /\.student-submenu-popup \.ant-menu-item\s*\{/);
	assert.match(itemRule, /display:\s*flex !important;/);
	assert.match(itemRule, /align-items:\s*center !important;/);
	assert.match(itemRule, /gap:\s*12px !important;/);

	assert.match(shared, /\.milven-admin-surface \.ant-menu-sub \.ant-menu-item,\s*\.milven-student-surface \.ant-menu-sub \.ant-menu-item\s*\{[^}]*gap:\s*12px !important;[^}]*padding-left:\s*42px !important;[^}]*padding-right:\s*12px !important;/s);
	assert.match(shared, /\.admin-submenu-popup \.ant-menu-item,\s*\.student-submenu-popup \.ant-menu-item\s*\{[^}]*gap:\s*12px !important;[^}]*padding-left:\s*12px !important;[^}]*padding-right:\s*12px !important;/s);

	assert.doesNotMatch(adminCss, /margin-inline-end:\s*(?:8|10)px/);
	assert.doesNotMatch(studentCss, /margin-inline-end:\s*(?:8|10)px/);
});

test('icon containers are fixed-width, vertically centered and non-shrinking for both sidebars', () => {
	const mainIconRule = shared.match(/\.milven-admin-surface \.ant-menu-item-icon,[\s\S]*?\.student-submenu-popup \.nav-icon\s*\{[^}]+\}/s)?.[0] || '';
	for (const selector of [
		'.milven-admin-surface .ant-menu-item-icon',
		'.milven-admin-surface .nav-icon',
		'.milven-student-surface .ant-menu-item-icon',
		'.milven-student-surface .nav-icon',
		'.admin-submenu-popup .ant-menu-item-icon',
		'.admin-submenu-popup .nav-icon',
		'.student-submenu-popup .ant-menu-item-icon',
		'.student-submenu-popup .nav-icon'
	]) {
		assert.ok(mainIconRule.includes(selector), `${selector} shares the icon container rule`);
	}
	assert.match(mainIconRule, /display:\s*inline-flex !important;/);
	assert.match(mainIconRule, /align-items:\s*center !important;/);
	assert.match(mainIconRule, /justify-content:\s*center !important;/);
	assert.match(mainIconRule, /flex:\s*0 0 20px !important;/);
	assert.match(mainIconRule, /width:\s*20px !important;/);
	assert.match(mainIconRule, /min-width:\s*20px !important;/);
	assert.match(mainIconRule, /max-width:\s*20px !important;/);
	assert.match(mainIconRule, /height:\s*20px !important;/);
	assert.match(mainIconRule, /margin:\s*0 !important;/);
	assert.match(mainIconRule, /flex-shrink:\s*0 !important;/);

	assert.match(shared, /\.milven-admin-surface \.nav-icon svg,\s*\.milven-student-surface \.nav-icon svg,\s*\.admin-submenu-popup \.nav-icon svg,\s*\.student-submenu-popup \.nav-icon svg\s*\{[^}]*width:\s*20px !important;[^}]*height:\s*20px !important;[^}]*flex-shrink:\s*0;/s);

	const subIconRule = shared.match(/\.milven-admin-surface \.ant-menu-sub \.ant-menu-item \.ant-menu-item-icon,[\s\S]*?\.student-submenu-popup \.ant-menu-item \.nav-icon\s*\{[^}]+\}/s)?.[0] || '';
	assert.match(subIconRule, /flex:\s*0 0 18px !important;/);
	assert.match(subIconRule, /width:\s*18px !important;/);
	assert.match(subIconRule, /min-width:\s*18px !important;/);
	assert.match(subIconRule, /max-width:\s*18px !important;/);
	assert.match(subIconRule, /height:\s*18px !important;/);
	assert.match(subIconRule, /margin:\s*0 !important;/);
	assert.match(shared, /\.milven-admin-surface \.ant-menu-sub \.ant-menu-item \.nav-icon svg,[\s\S]*?\.student-submenu-popup \.ant-menu-item \.nav-icon svg\s*\{[^}]*width:\s*18px !important;[^}]*height:\s*18px !important;/s);
});

test('labels truncate safely and expand/collapse chevrons stay aligned to the right', () => {
	assert.match(shared, /\.milven-admin-surface \.ant-menu-item \.ant-menu-title-content,[\s\S]*?\.student-submenu-popup \.ant-menu-item \.ant-menu-title-content\s*\{[^}]*flex:\s*1 1 auto !important;[^}]*min-width:\s*0 !important;[^}]*margin:\s*0 !important;[^}]*margin-inline-start:\s*0 !important;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s);
	assert.match(shared, /\.milven-admin-surface \.ant-menu-submenu-title,\s*\.milven-student-surface \.ant-menu-submenu-title\s*\{[^}]*padding-inline-end:\s*34px !important;/s);
	assert.match(shared, /\.milven-admin-surface \.ant-menu-submenu-arrow,\s*\.milven-student-surface \.ant-menu-submenu-arrow\s*\{[^}]*flex:\s*0 0 auto;[^}]*margin-inline-start:\s*auto !important;[^}]*inset-inline-end:\s*12px;/s);
	assert.match(shared, /\.milven-admin-sider\.ant-layout-sider-collapsed \.ant-menu-item,[\s\S]*?\.milven-student-sider\.ant-layout-sider-collapsed \.ant-menu-submenu-title\s*\{[^}]*padding-inline:\s*0 !important;[^}]*justify-content:\s*center !important;/s);
	assert.match(shared, /\.milven-admin-sider\.ant-layout-sider-collapsed \.ant-menu-item-icon,\s*\.milven-student-sider\.ant-layout-sider-collapsed \.ant-menu-item-icon\s*\{[^}]*margin:\s*0 !important;[^}]*flex:\s*0 0 20px !important;[^}]*width:\s*20px !important;[^}]*height:\s*20px !important;/s);
});
