import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const indexCss = read('src/index.css');
const theme = read('src/lib/theme.js');
const tailwind = read('tailwind.config.cjs');
const main = read('src/main.jsx');
const html = read('index.html');
const polish = read('src/styles/ui-polish.css');
const adminDashboard = read('src/pages/admin/AdminDashboard.jsx');
const studentCourses = read('src/pages/student/StudentCourses.jsx');
const toaster = read('src/components/ui/toaster.jsx');

test('Plus Jakarta Sans is hosted locally and used across the application', () => {
	assert.ok(existsSync(join(root, 'public/fonts/plus-jakarta-sans-latin-variable.woff2')));
	assert.ok(existsSync(join(root, 'public/fonts/plus-jakarta-sans-latin-ext-variable.woff2')));
	assert.match(indexCss, /@font-face\s*\{[^}]*font-family:\s*'Plus Jakarta Sans Variable';[^}]*url\('\/fonts\/plus-jakarta-sans-latin-ext-variable\.woff2'\)/s);
	assert.match(indexCss, /@font-face\s*\{[^}]*font-family:\s*'Plus Jakarta Sans Variable';[^}]*url\('\/fonts\/plus-jakarta-sans-latin-variable\.woff2'\)/s);
	assert.match(indexCss, /--font-sans:\s*'Plus Jakarta Sans Variable', 'Plus Jakarta Sans',/);
	assert.match(indexCss, /--font-heading:\s*'Plus Jakarta Sans Variable', 'Plus Jakarta Sans',/);
	assert.match(indexCss, /--font-weight-regular:\s*400;/);
	assert.match(indexCss, /--font-weight-medium:\s*500;/);
	assert.match(indexCss, /--font-weight-semibold:\s*600;/);
	assert.match(indexCss, /--font-weight-bold:\s*700;/);
	assert.match(theme, /const fontFamily = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans"/);
	assert.match(tailwind, /sans:\s*\['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"'/);
	assert.match(main, /import '\.\/index\.css';/);
	assert.doesNotMatch(main, /@fontsource-variable/);
	assert.match(html, /\/fonts\/plus-jakarta-sans-latin-variable\.woff2/);
});

test('central design tokens cover typography, surfaces, borders, spacing, shadows and status colours', () => {
	for (const token of [
		'--font-weight-regular: 400;',
		'--font-weight-medium: 500;',
		'--font-weight-semibold: 600;',
		'--font-weight-bold: 700;',
		'--text-strong: #0f172a;',
		'--text-body: #334155;',
		'--text-muted: #64748b;',
		'--border-subtle: #e4eaf2;',
		'--border-default: #dbe3ee;',
		'--space-card: 18px;',
		'--space-section: 20px;',
		'--radius-card: 14px;',
		'--radius-control: 10px;',
		'--shadow-card:',
		'--shadow-card-hover:',
		'--transition-control: 160ms',
		'--transition-slow: 200ms'
	]) {
		assert.ok(indexCss.includes(token), `design token present: ${token}`);
	}
	assert.match(tailwind, /fontWeight:\s*\{[\s\S]*?regular:\s*'400'[\s\S]*?bold:\s*'700'/s);
});

test('polish layer refines tables, pagination, loading/empty states and notifications', () => {
	assert.match(main, /import '\.\/styles\/ui-modern\.css';\s*import '\.\/styles\/ui-polish\.css';\s*import '\.\/styles\/layers\.css';/);
	assert.match(polish, /\.ant-table-wrapper \.ant-table-thead > tr > th\s*\{[^}]*background:\s*#f8fafc !important;[^}]*font-weight:\s*var\(--font-weight-semibold\);/s);
	assert.match(polish, /\.ant-table-wrapper \.ant-table-tbody > tr > td\s*\{[^}]*transition:\s*background-color var\(--transition-control\);/s);
	assert.match(polish, /\.ant-table-wrapper \.ant-table-tbody > tr:hover > td,[\s\S]*?background:\s*#f8fbff !important;/s);
	assert.match(polish, /\.ant-pagination \.ant-pagination-item-active\s*\{[^}]*border-color:\s*#102540 !important;[^}]*background:\s*#102540 !important;/s);
	assert.match(polish, /\.ant-empty \.ant-empty-description\s*\{[^}]*color:\s*var\(--text-muted\);/s);
	assert.match(polish, /\.ant-spin \.ant-spin-dot-item\s*\{[^}]*background-color:\s*#102540 !important;/s);
	assert.match(polish, /\.ant-skeleton \.ant-skeleton-title,[\s\S]*?background:\s*linear-gradient\(90deg, #eef2f7 25%, #f8fafc 37%, #eef2f7 63%\) !important;/s);
	assert.match(polish, /\[data-sonner-toaster\]\s*\{[^}]*font-family:\s*var\(--font-sans\) !important;/s);
	assert.match(polish, /\.milven-toast\s*\{[^}]*border-radius:\s*14px !important;[^}]*box-shadow:\s*var\(--shadow-popover\) !important;/s);
	assert.match(polish, /\.ant-message \.ant-message-notice-content\s*\{[^}]*border-radius:\s*12px;[^}]*box-shadow:\s*var\(--shadow-popover\);/s);
});

test('Sonner and Radix remain the shared notification and interaction layers', () => {
	assert.match(toaster, /from 'sonner'/);
	assert.match(toaster, /theme="light"/);
	assert.match(toaster, /classNames:/);
	assert.match(studentCourses, /import \{ toast \} from 'sonner';/);
	assert.match(studentCourses, /toast\.success\(/);
	assert.match(studentCourses, /toast\.error\(/);
	const uiFiles = [
		'src/components/ui/select.jsx',
		'src/components/ui/toggle-group.jsx',
		'src/components/ui/dropdown-menu.jsx',
		'src/components/ui/popover.jsx',
		'src/components/ui/tooltip.jsx',
		'src/components/ui/checkbox.jsx'
	];
	for (const file of uiFiles) {
		assert.match(read(file), /@radix-ui\//, `${file} uses Radix UI`);
	}
});

test('admin dashboard and shared cards use the refined Lucide, token and card system', () => {
	assert.match(adminDashboard, /from 'lucide-react'/);
	assert.doesNotMatch(adminDashboard, /@tabler\/icons-react/);
	assert.match(adminDashboard, /ChartJS\.defaults\.font\.family = '"Plus Jakarta Sans Variable"/);
	assert.match(adminDashboard, /tone="blue"/);
	assert.match(adminDashboard, /tone="violet"/);
	assert.match(adminDashboard, /tone="green"/);
	assert.match(adminDashboard, /tone="amber"/);
	assert.match(read('src/components/ui/MilvenUI.jsx'), /export function MilvenMetricCard\(\{ title, value, icon, iconBg, tone = 'navy'/);
	assert.match(read('src/components/ui/card.jsx'), /rounded-\[14px\] border border-\[#e4eaf2\] bg-card text-card-foreground shadow-card/);
	assert.match(read('src/components/ui/data-table.jsx'), /rounded-\[14px\] border border-\[#e4eaf2\] bg-white shadow-card/);
	const chart = read('src/components/ui/milven-chart.jsx');
	assert.match(chart, /fontFamily: "'Plus Jakarta Sans Variable'/);
	assert.doesNotMatch(chart, /Inter Variable/);
});
