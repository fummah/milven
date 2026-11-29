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

test('shared shadcn presentation components are reused in admin dashboards and tables', () => {
	const dashboard = read('src/pages/admin/AdminDashboard.jsx');
	const students = read('src/pages/admin/AdminStudents.jsx');
	const users = read('src/pages/admin/AdminUsers.jsx');
	const ui = read('src/components/ui/MilvenUI.jsx');
	for (const name of ['MilvenPageHeader', 'MilvenMetricCard', 'MilvenCard', 'MilvenStatusBadge']) {
		assert.match(ui, new RegExp(`export function ${name}`));
	}
	assert.match(dashboard, /MilvenPageHeader/);
	assert.match(dashboard, /MilvenMetricCard/);
	assert.match(dashboard, /MilvenChartCard/);
	assert.match(dashboard, /MilvenSectionHeader/);
	assert.match(students, /MilvenPageHeader/);
	assert.match(students, /MilvenCard/);
	assert.match(students, /MilvenSearchInput/);
	assert.match(students, /MilvenSpinner/);
	assert.match(students, /MilvenStatusBadge/);
	assert.match(users, /MilvenPageHeader/);
	assert.match(users, /MilvenCard/);
	assert.match(users, /MilvenSearchInput/);
	assert.match(users, /MilvenSpinner/);
	assert.match(users, /MilvenUserCard/);
});

test('Milven presentation layer is built on actual shadcn components', () => {
	const ui = read('src/components/ui/MilvenUI.jsx');
	for (const component of ['card', 'badge', 'input', 'skeleton']) {
		assert.match(ui, new RegExp(`@/components/ui/${component}`));
		const source = read(`src/components/ui/${component}.jsx`);
		assert.match(source, /forwardRef|function/);
	}
	assert.match(read('src/components/ui/toggle-group.jsx'), /@radix-ui\/react-toggle-group/);
	assert.match(read('src/components/ui/tooltip.jsx'), /@radix-ui\/react-tooltip/);
	assert.match(read('src/components/ui/button.jsx'), /class-variance-authority/);
	assert.match(read('src/lib/utils.js'), /tailwind-merge/);
	assert.match(read('components.json'), /"style": "new-york"/);
});

test('resource controls and cards use shadcn input, toggle group, button, tooltip and card', () => {
	const explorer = read('src/components/learning-explorer/LearningExplorer.jsx');
	const resourceCard = read('src/components/learning-explorer/LearningResourceCard.jsx');
	assert.match(explorer, /@\/components\/ui\/input/);
	assert.match(explorer, /@\/components\/ui\/toggle-group/);
	assert.match(explorer, /@\/components\/ui\/tooltip/);
	assert.match(explorer, /@\/components\/ui\/button/);
	assert.match(explorer, /@\/components\/ui\/card/);
	assert.match(explorer, /<ToggleGroup/);
	assert.match(explorer, /<ToggleGroupItem/);
	assert.match(resourceCard, /@\/components\/ui\/card/);
	assert.match(resourceCard, /@\/components\/ui\/button/);
});

test('Milven colours remain mapped to the shadcn theme tokens', () => {
	const css = read('src/index.css');
	const tailwind = read('tailwind.config.cjs');
	assert.match(css, /--brand: #102540/);
	assert.match(css, /--primary: 213\.8 60% 15\.7%/);
	assert.match(css, /--accent: 43\.9 66\.1% 50\.2%/);
	assert.match(tailwind, /hsl\(var\(--primary\)\)/);
	assert.match(tailwind, /hsl\(var\(--accent\)\)/);
	assert.match(tailwind, /tailwindcss-animate/);
});

test('Wieldy code and demo dependencies are removed', () => {
	const pkg = JSON.parse(read('package.json'));
	const adminSources = [
		read('src/pages/admin/AdminDashboard.jsx'),
		read('src/pages/admin/AdminStudents.jsx'),
		read('src/pages/admin/AdminUsers.jsx')
	].join('\n');
	assert.doesNotMatch(adminSources, /components\/wieldy|Wieldy/);
	assert.equal(pkg.dependencies['@amcharts/amcharts4'], undefined);
	assert.equal(pkg.dependencies['react-draft-wysiwyg'], undefined);
	assert.equal(pkg.dependencies['react-icons'], undefined);
	assert.equal(pkg.dependencies['react-i18next'], undefined);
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
	assert.match(css, /\.milven-section-header/);
	assert.match(css, /\.milven-chart-card/);
});
