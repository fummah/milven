import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('approved modern frontend libraries are installed', () => {
	const pkg = JSON.parse(read('package.json'));
	for (const dependency of [
		'@tanstack/react-table',
		'react-hook-form',
		'@hookform/resolvers',
		'zod',
		'cmdk',
		'react-day-picker',
		'date-fns',
		'apexcharts',
		'react-apexcharts',
		'sonner',
		'nprogress'
	]) {
		assert.ok(pkg.dependencies[dependency], `${dependency} should be installed`);
	}
	assert.equal(pkg.dependencies['tw-animate-css'], undefined);
	assert.ok(pkg.dependencies['@tabler/icons-react'], 'Tabler icons are the app icon set');
	assert.equal(pkg.dependencies.next, undefined);
	assert.equal(pkg.dependencies['nextjs-toploader'], undefined);
	assert.equal(pkg.devDependencies.tailwindcss.startsWith('^3.'), true);
});

test('DataTable wraps TanStack Table with selection, visibility and pagination', () => {
	const source = read('src/components/ui/data-table.jsx');
	assert.match(source, /from '@tanstack\/react-table'/);
	assert.match(source, /export function DataTable/);
	assert.match(source, /getSortedRowModel/);
	assert.match(source, /getPaginationRowModel/);
	assert.match(source, /getFilteredRowModel/);
	assert.match(source, /enableSelection/);
	assert.match(source, /DropdownMenuCheckboxItem/);
	assert.match(source, /manualPagination/);
});

test('searchable select, date picker and charts use the approved primitives', () => {
	const select = read('src/components/ui/searchable-select.jsx');
	assert.match(select, /from 'cmdk'/);
	assert.match(select, /@radix-ui|popover/);
	assert.match(select, /aria-expanded/);

	const picker = read('src/components/ui/date-picker.jsx');
	assert.match(picker, /from 'react-day-picker'/);
	assert.match(picker, /from '@\/lib\/dateFormat'/);
	assert.match(picker, /formatDate\(selected\)/);
	assert.match(picker, /DayPicker/);

	const chart = read('src/components/ui/milven-chart.jsx');
	assert.match(chart, /react-apexcharts/);
	assert.match(chart, /React\.lazy/);
	assert.match(chart, /MILVEN_CHART_COLORS/);
});

test('notifications and route progress are mounted in the application shell', () => {
	const main = read('src/main.jsx');
	assert.match(main, /components\/ui\/toaster/);
	assert.match(main, /components\/NavProgress/);
	assert.match(main, /<Toaster \/>/);
	const progress = read('src/components/NavProgress.jsx');
	assert.match(progress, /nprogress/);
	assert.match(progress, /useLocation/);
	assert.match(progress, /location\.pathname/);
});

test('reference pages actively use the modern components', () => {
	const dashboard = read('src/pages/student/StudentDashboard.jsx');
	assert.match(dashboard, /StatCard/);
	assert.match(dashboard, /MilvenChart/);
	assert.match(dashboard, /toast\./);

	const practice = read('src/pages/student/StudentExams.jsx');
	assert.match(practice, /useForm/);
	assert.match(practice, /zodResolver/);
	assert.match(practice, /SearchableSelect/);
	assert.match(practice, /MilvenDatePicker/);
	assert.match(practice, /MilvenChart/);
	assert.match(practice, /toast\./);

	const questionBank = read('src/pages/admin/AdminQuestions.jsx');
	assert.match(questionBank, /<DataTable/);
	assert.match(questionBank, /enableSelection/);
	assert.match(questionBank, /manualPagination/);
	assert.match(questionBank, /toast\./);
});

test('Milven branding and existing specialist integrations are preserved', () => {
	const dashboard = read('src/pages/student/StudentDashboard.jsx');
	const statCard = read('src/components/ui/stat-card.jsx');
	const theme = read('src/index.css');
	assert.match(dashboard, /#0f172a|#102540/);
	assert.match(statCard, /#102540/);
	assert.match(theme, /--brand: #102540/);
	assert.match(theme, /--brand-gold: #c8961e/);
	assert.match(theme, /--primary: 214 60% 16%/);
	assert.match(theme, /Plus Jakarta Sans Variable/);
	assert.match(theme, /Source Serif 4 Variable/);
	const pkg = JSON.parse(read('package.json'));
	assert.ok(pkg.dependencies.katex);
	assert.ok(pkg.dependencies['pdfjs-dist']);
	assert.match(read('src/components/MathText.jsx'), /katex|KaTeX/);
	assert.match(read('src/components/RichTextEditor.jsx'), /export/);
	assert.doesNotMatch(read('src/App.jsx'), /next\/font|next\/link|next\/navigation/);
});

test('route-level lazy loading splits the heaviest reference pages', () => {
	const app = read('src/App.jsx');
	assert.match(app, /React\.lazy\(\(\) => import\('\.\/pages\/admin\/AdminQuestions\.jsx'\)/);
	assert.match(app, /React\.lazy\(\(\) => import\('\.\/pages\/student\/StudentDashboard\.jsx'\)/);
	assert.match(app, /React\.lazy\(\(\) => import\('\.\/pages\/student\/StudentExams\.jsx'\)/);
	assert.match(app, /<Suspense fallback=\{<RouteFallback \/>\}>/);
});
