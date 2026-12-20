import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const indexCss = read('src/index.css');
const theme = read('src/lib/theme.js');
const modernCss = read('src/styles/ui-modern.css');
const designCss = read('src/styles/design-system.css');
const milvenCss = read('src/components/ui/milven-ui.css');
const main = read('src/main.jsx');

test('shared design tokens define soft control radii, shadows, transitions and status palettes', () => {
	assert.match(indexCss, /--radius:\s*0\.75rem;/);
	assert.match(indexCss, /--radius-control:\s*10px;/);
	assert.match(indexCss, /--radius-card:\s*14px;/);
	assert.match(indexCss, /--radius-pill:\s*999px;/);
	assert.match(indexCss, /--shadow-control:\s*0 1px 2px rgba\(16, 37, 64, 0\.06\);/);
	assert.match(indexCss, /--transition-control:\s*160ms/);
	for (const token of ['success', 'warning', 'danger', 'info', 'purple', 'cyan', 'slate']) {
		assert.match(indexCss, new RegExp(`--status-${token}-bg:`), `${token} background token`);
		assert.match(indexCss, new RegExp(`--status-${token}-fg:`), `${token} foreground token`);
	}
});

test('Ant Design theme uses 10px controls, 38px standard height, 32px compact height and soft component tokens', () => {
	assert.match(theme, /borderRadius:\s*10,/);
	assert.match(theme, /borderRadiusSM:\s*8,/);
	assert.match(theme, /borderRadiusLG:\s*12,/);
	assert.match(theme, /controlHeight:\s*38,/);
	assert.match(theme, /controlHeightSM:\s*32,/);
	assert.match(theme, /controlHeightLG:\s*40,/);
	assert.match(theme, /motionDurationFast:\s*'0\.15s'/);
	assert.match(theme, /defaultBg:\s*tokens\.surface,/);
	assert.match(theme, /defaultBorderColor:\s*'#dbe3ee'/);
	assert.match(theme, /primaryShadow:\s*'0 1px 2px rgba\(16, 37, 64, 0\.16\)'/);
	assert.match(theme, /borderRadius:\s*10,\s*borderRadiusSM:\s*9,\s*borderRadiusLG:\s*10/);
	assert.match(theme, /Tag:\s*\{[\s\S]*?borderRadiusSM:\s*999,/);
	assert.match(theme, /Modal:\s*\{[\s\S]*?borderRadiusLG:\s*16/);
	assert.match(theme, /Tooltip:\s*\{[^}]*borderRadius:\s*8/);
});

test('shadcn button and badge primitives provide soft variants, loading and status dot support', () => {
	const button = read('src/components/ui/button.jsx');
	assert.match(button, /rounded-\[10px\]/);
	assert.match(button, /gap-2/);
	assert.match(button, /duration-200/);
	assert.match(button, /focus-visible:ring-2/);
	assert.match(button, /hover:bg-primary\/90/);
	assert.match(button, /destructive:/);
	assert.match(button, /outline:/);
	assert.match(button, /secondary:/);
	assert.match(button, /ghost:/);
	assert.match(button, /link:/);
	assert.match(button, /default:\s*"h-9 px-4 py-2"/);
	assert.match(button, /sm:\s*"h-8 rounded-\[9px\] px-3 text-xs"/);
	assert.match(button, /lg:\s*"h-10 rounded-\[10px\] px-6"/);
	assert.match(button, /loading = false/);
	assert.match(button, /Loader2/);
	assert.match(button, /disabled=\{disabled \|\| loading\}/);

	const badge = read('src/components/ui/badge.jsx');
	assert.match(badge, /rounded-full/);
	assert.match(badge, /h-6/);
	assert.match(badge, /px-2\.5/);
	assert.match(badge, /border-0/);
	assert.match(badge, /success:\s*"bg-\[#ecfdf3\] text-\[#166534\]"/);
	assert.match(badge, /warning:\s*"bg-\[#fff7e6\] text-\[#92400e\]"/);
	assert.match(badge, /destructive:\s*"bg-\[#fef2f2\] text-\[#b91c1c\][^"]*"/);
	assert.match(badge, /info:\s*"bg-\[#eff6ff\] text-\[#1d4ed8\]"/);
	assert.match(badge, /purple:\s*"bg-\[#f5f3ff\] text-\[#6d28d9\]"/);
	assert.match(badge, /cyan:\s*"bg-\[#ecfeff\] text-\[#0e7490\]"/);
	assert.match(badge, /dot = false/);
	assert.match(badge, /milven-status-dot/);
});

test('shadcn controls share soft radii, 38px height, subtle borders and accessible focus rings', () => {
	const input = read('src/components/ui/input.jsx');
	assert.match(input, /h-\[38px\]/);
	assert.match(input, /rounded-\[10px\]/);
	assert.match(input, /border-\[#dbe3ee\]/);
	assert.match(input, /focus-visible:ring-\[3px\]/);

	const select = read('src/components/ui/select.jsx');
	assert.match(select, /h-\[38px\]/);
	assert.match(select, /rounded-\[10px\]/);
	assert.match(select, /focus:ring-\[3px\]/);
	assert.match(select, /rounded-xl/);

	const searchable = read('src/components/ui/searchable-select.jsx');
	assert.match(searchable, /h-\[38px\]/);
	assert.match(searchable, /rounded-\[10px\]/);
	assert.match(searchable, /focus-visible:ring-\[3px\]/);
	assert.match(searchable, /rounded-full bg-\[#eff6ff\]/);

	const picker = read('src/components/ui/date-picker.jsx');
	assert.match(picker, /h-\[38px\]/);
	assert.match(picker, /rounded-\[10px\]/);
	assert.match(picker, /focus-visible:ring-\[3px\]/);

	const toggle = read('src/components/ui/toggle.jsx');
	assert.match(toggle, /rounded-\[10px\]/);
	assert.match(toggle, /duration-200/);
	assert.match(toggle, /data-\[state=on\]:bg-primary/);
	assert.match(read('src/components/ui/toggle-group.jsx'), /gap-1/);

	const checkbox = read('src/components/ui/checkbox.jsx');
	assert.match(checkbox, /rounded-\[6px\]/);
	assert.match(checkbox, /data-\[state=checked\]:bg-\[#102540\]/);
	assert.match(read('src/components/ui/alert.jsx'), /rounded-xl/);
	assert.match(read('src/components/ui/tooltip.jsx'), /rounded-lg/);
});

test('Milven UI layer exposes soft status badges, icon action buttons and reusable filter chips', () => {
	const ui = read('src/components/ui/MilvenUI.jsx');
	assert.match(ui, /export function MilvenStatusBadge/);
	assert.match(ui, /dot = true/);
	assert.match(ui, /milven-status-badge/);
	assert.match(ui, /export const MilvenIconButton/);
	assert.match(ui, /Tooltip title=\{label\}/);
	assert.match(ui, /aria-label=\{label\}/);
	assert.match(ui, /action-btn/);
	assert.match(ui, /export function MilvenFilterChip/);
	assert.match(ui, /aria-pressed=\{active\}/);
	assert.match(ui, /milven-filter-chip/);

	assert.match(milvenCss, /\.milven-status-badge\s*\{[^}]*height:\s*24px;[^}]*padding:\s*0 10px;[^}]*border:\s*0;[^}]*border-radius:\s*999px;/s);
	assert.match(milvenCss, /\.milven-status-dot\s*\{[^}]*width:\s*6px;[^}]*height:\s*6px;[^}]*border-radius:\s*999px;/s);
	assert.match(milvenCss, /\.milven-status-badge\.milven-status-success\s*\{[^}]*background:\s*var\(--status-success-bg\);[^}]*color:\s*var\(--status-success-fg\);/s);
	assert.match(milvenCss, /\.milven-filter-chip\.is-active\s*\{[^}]*background:\s*#102540;[^}]*color:\s*#ffffff;/s);
});

test('global modern stylesheet centralises Ant buttons, pills, controls, modals and filter chips', () => {
	assert.match(main, /import '\.\/styles\/sidebar-menu\.css';\s*import '\.\/styles\/ui-modern\.css';/);

	assert.match(modernCss, /button\.ant-btn\.ant-btn\.ant-btn\s*\{[^}]*gap:\s*8px !important;/s);
	assert.match(modernCss, /button\.ant-btn\.ant-btn\.ant-btn:not\(\.ant-btn-circle\):not\(\.ant-btn-round\)\s*\{[^}]*border-radius:\s*var\(--radius-control\) !important;/s);
	assert.match(modernCss, /\.ant-btn:not\(\.ant-btn-sm\):not\(\.ant-btn-lg\):not\(\.ant-btn-icon-only\)\s*\{[^}]*height:\s*38px;/s);
	assert.match(modernCss, /\.ant-btn-sm:not\(\.ant-btn-icon-only\)\s*\{[^}]*height:\s*32px;[^}]*border-radius:\s*9px !important;/s);
	assert.match(modernCss, /\.ant-btn-primary:not\(:disabled\):not\(\.ant-btn-dangerous\)\s*\{[^}]*background:\s*#102540;/s);
	assert.match(modernCss, /\.ant-btn-dangerous\.ant-btn-primary/);
	assert.match(modernCss, /\.ant-btn-text:not\(:disabled\):hover/);

	assert.match(modernCss, /span\.ant-tag\.ant-tag\.ant-tag\s*\{[^}]*height:\s*24px !important;[^}]*padding:\s*0 10px !important;[^}]*border:\s*1px solid transparent !important;[^}]*border-radius:\s*var\(--radius-pill\) !important;/s);
	assert.match(modernCss, /span\.ant-tag\.ant-tag-red,\s*span\.ant-tag\.ant-tag-error\s*\{[^}]*background:\s*var\(--status-danger-bg\) !important;[^}]*color:\s*var\(--status-danger-fg\) !important;/s);

	assert.match(modernCss, /\.ant-input,\s*\.ant-input-affix-wrapper,\s*\.ant-input-number,\s*\.ant-picker,\s*\.ant-select \.ant-select-selector\s*\{[^}]*border-color:\s*#dbe3ee !important;[^}]*border-radius:\s*var\(--radius-control\) !important;/s);
	assert.match(modernCss, /\.ant-select-focused:not\(\.ant-select-disabled\) \.ant-select-selector\s*\{[^}]*box-shadow:\s*0 0 0 3px rgba\(16, 37, 64, 0\.1\) !important;/s);
	assert.match(modernCss, /\.ant-modal \.ant-modal-content\s*\{[^}]*border-radius:\s*16px !important;/s);
	assert.match(modernCss, /\.ant-popconfirm \.ant-popconfirm-buttons\s*\{[^}]*gap:\s*8px;/s);
	assert.match(modernCss, /\.ant-dropdown \.ant-dropdown-menu\s*\{[^}]*border-radius:\s*12px;/s);
	assert.match(modernCss, /\.premium-filter-item\[data-state='on'\],\s*\.mock-filter-tab\.is-active,\s*\.whole-exam-filter-tab\.is-active\s*\{[^}]*background:\s*#102540 !important;/s);
});

test('admin table actions use Lucide icons inside shared rounded tooltip containers with subtle destructive treatment', () => {
	const pages = [
		'AdminUsers.jsx',
		'AdminStudents.jsx',
		'AdminProducts.jsx',
		'AdminCourses.jsx',
		'AdminQuestions.jsx',
		'AdminExams.jsx'
	];
	for (const file of pages) {
		const source = read(`src/pages/admin/${file}`);
		assert.match(source, /MilvenIconButton/, `${file} uses MilvenIconButton`);
		assert.match(source, /from 'lucide-react'/, `${file} uses Lucide icons`);
		assert.match(source, /size=\{17\} strokeWidth=\{1\.75\}/, `${file} uses 17px outline icons`);
		assert.match(source, /tone="delete"/, `${file} uses subtle delete action styling`);
	}
	assert.match(designCss, /\.action-btn\s*\{[^}]*width:\s*32px;[^}]*height:\s*32px;[^}]*border-radius:\s*10px;/s);
	assert.match(designCss, /\.action-btn:hover,[\s\S]*?background:\s*#eef2f7 !important;/s);
	assert.match(designCss, /\.action-btn-delete\s*\{[^}]*background:\s*#fff7f7;[^}]*color:\s*#b91c1c;/s);
	assert.match(designCss, /\.action-btn-delete:hover,[\s\S]*?background:\s*#fef2f2 !important;[^}]*color:\s*#b91c1c !important;/s);
});

test('filter chips, learning badges and exam status chips share soft modern treatments', () => {
	const premiumCss = read('src/pages/student/premium-practice-questions.css');
	assert.match(premiumCss, /\.premium-filter-item\s*\{[^}]*height:\s*32px !important;[^}]*border-radius:\s*9px !important;/s);
	assert.match(premiumCss, /\.premium-status-badge\s*\{[^}]*height:\s*24px;[^}]*border-radius:\s*999px !important;/s);
	assert.match(premiumCss, /\.premium-result-action\s*\{[^}]*height:\s*32px !important;[^}]*border-radius:\s*10px !important;/s);

	const mockCss = read('src/pages/student/mock-exams.css');
	assert.match(mockCss, /\.mock-filter-tabs\s*\{[^}]*height:\s*34px;[^}]*border-radius:\s*11px;/s);
	assert.match(mockCss, /\.mock-exam-pill\.ant-tag\s*\{[^}]*height:\s*24px;[^}]*border-radius:\s*999px;/s);

	const wholeCss = read('src/pages/student/whole-exam-results.css');
	assert.match(wholeCss, /\.whole-exam-filter-tabs\s*\{[^}]*border-radius:\s*12px;/s);
	assert.match(wholeCss, /\.whole-exam-filter-tab\.is-active\s*\{[^}]*background:\s*#102540;/s);

	const learningCss = read('src/components/learning-explorer/learning-explorer.css');
	assert.match(learningCss, /\.learning-type-badge\s*\{[^}]*height:\s*24px;[^}]*border-radius:\s*999px;/s);
	assert.match(learningCss, /\.learning-type-purple\s*\{\s*background:\s*#f5f3ff;\s*color:\s*#6d28d9;/s);

	const examCss = read('src/components/exam/exam-instructions.css');
	assert.match(examCss, /\.exam-session-current-badge\s*\{[^}]*height:\s*22px;[^}]*border-radius:\s*999px;[^}]*text-transform:\s*none;/s);
});
