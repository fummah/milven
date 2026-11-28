import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('admin layout exposes the scoped Milven presentation layer', () => {
	const layout = read('src/pages/admin/AdminLayout.jsx');
	assert.match(layout, /<Content className="milven-admin-ui"/);
});

test('shared presentation components are reused in admin dashboards and tables', () => {
	const dashboard = read('src/pages/admin/AdminDashboard.jsx');
	const students = read('src/pages/admin/AdminStudents.jsx');
	const users = read('src/pages/admin/AdminUsers.jsx');
	const ui = read('src/components/ui/MilvenUI.jsx');
	for (const name of ['MilvenPageHeader', 'MilvenMetricCard', 'MilvenCard', 'MilvenStatusBadge']) {
		assert.match(ui, new RegExp(`export function ${name}`));
	}
	assert.match(dashboard, /MilvenPageHeader/);
	assert.match(dashboard, /MilvenMetricCard/);
	assert.match(students, /MilvenPageHeader/);
	assert.match(students, /MilvenCard/);
	assert.match(students, /MilvenStatusBadge/);
	assert.match(users, /MilvenPageHeader/);
	assert.match(users, /MilvenCard/);
});

test('presentation layer keeps Milven colours and does not import Wieldy or new libraries', () => {
	const css = read('src/components/ui/milven-ui.css');
	const pkg = JSON.parse(read('package.json'));
	assert.match(css, /#102540/);
	assert.match(css, /#d4a72c/);
	assert.match(css, /#2563eb/);
	assert.equal(pkg.dependencies['@amcharts/amcharts4'], undefined);
	assert.equal(pkg.dependencies['react-draft-wysiwyg'], undefined);
	assert.equal(pkg.dependencies['@tanstack/react-query'], undefined);
	assert.equal(pkg.dependencies.zustand, undefined);
	assert.equal(pkg.dependencies['@mui/material'], undefined);
});

test('admin tables, cards, forms and empty states receive consistent presentation styling', () => {
	const css = read('src/components/ui/milven-ui.css');
	assert.match(css, /\.milven-admin-ui \.modern-card/);
	assert.match(css, /\.milven-admin-ui \.modern-table/);
	assert.match(css, /\.milven-admin-ui \.action-btn:focus-visible/);
	assert.match(css, /\.milven-admin-ui \.ant-input/);
	assert.match(css, /\.milven-empty-state/);
});
