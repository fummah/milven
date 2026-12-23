import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

const indexCss = read('../src/index.css');
const layersCss = read('../src/styles/layers.css');
const polishCss = read('../src/styles/ui-polish.css');
const theme = read('../src/lib/theme.js');
const main = read('../src/main.jsx');
const toaster = read('../src/components/ui/toaster.jsx');
const inlineError = read('../src/components/ui/modal-inline-error.jsx');
const app = read('../src/App.jsx');
const adminLayout = read('../src/pages/admin/AdminLayout.jsx');
const studentLayout = read('../src/pages/student/StudentLayout.jsx');
const studentExams = read('../src/pages/student/StudentExams.jsx');
const studentMockExams = read('../src/pages/student/StudentMockExams.jsx');
const adminQuestions = read('../src/pages/admin/AdminQuestions.jsx');
const adminMcpImports = read('../src/pages/admin/AdminMcpImports.jsx');
const adminUsers = read('../src/pages/admin/AdminUsers.jsx');
const adminSubscriptions = read('../src/pages/admin/AdminSubscriptions.jsx');

const layers = [
	['content', 0],
	['sticky', 100],
	['sidebar', 200],
	['nav-popover', 300],
	['viewer', 900],
	['modal-backdrop', 1000],
	['modal', 1100],
	['dropdown', 1200],
	['popover', 1300],
	['tooltip', 1300],
	['confirm', 1400],
	['toast', 2000],
	['progress', 2100]
];

test('central layering tokens are defined once and mirrored for Ant Design', () => {
	for (const [name, value] of layers) {
		assert.match(indexCss, new RegExp(`--z-${name}:\\s*${value};`), `CSS token --z-${name}`);
	}
	assert.match(theme, /export const zIndexLayers = \{/);
	assert.match(theme, /content:\s*0,/);
	assert.match(theme, /sticky:\s*100,/);
	assert.match(theme, /stickyPanel:\s*110,/);
	assert.match(theme, /sidebar:\s*200,/);
	assert.match(theme, /navPopover:\s*300,/);
	assert.match(theme, /viewer:\s*900,/);
	assert.match(theme, /modalBackdrop:\s*1000,/);
	assert.match(theme, /modal:\s*1100,/);
	assert.match(theme, /dropdown:\s*1200,/);
	assert.match(theme, /popover:\s*1300,/);
	assert.match(theme, /tooltip:\s*1300,/);
	assert.match(theme, /confirm:\s*1400,/);
	assert.match(theme, /toast:\s*2000,/);
	assert.match(theme, /progress:\s*2100\b/);
	assert.match(theme, /zIndexBase:\s*zIndexLayers\.content,/);
	assert.match(theme, /zIndexPopupBase:\s*zIndexLayers\.modalBackdrop,/);
	assert.match(theme, /Message:\s*\{\s*zIndexPopup:\s*zIndexLayers\.toast\s*\}/);
	assert.match(theme, /Notification:\s*\{\s*zIndexPopup:\s*zIndexLayers\.toast\s*\}/);
	assert.match(main, /import '\.\/styles\/ui-polish\.css';\s*import '\.\/styles\/layers\.css';/);
});

test('layers.css standardises Ant, Radix, confirmation and notification stacking', () => {
	assert.match(layersCss, /\.ant-modal-root \.ant-modal-mask\s*\{[^}]*z-index:\s*var\(--z-modal-backdrop\) !important;/s);
	assert.match(layersCss, /\.ant-modal-root \.ant-modal-wrap\s*\{[^}]*z-index:\s*var\(--z-modal\) !important;/s);
	assert.match(layersCss, /\.ant-modal-root:has\(\.ant-modal-confirm\) \.ant-modal-mask,\s*\.ant-modal-root:has\(\.ant-modal-confirm\) \.ant-modal-wrap\s*\{[^}]*z-index:\s*var\(--z-confirm\) !important;/s);
	assert.match(layersCss, /\.ant-drawer\s*\{[^}]*z-index:\s*var\(--z-modal\) !important;/s);
	assert.match(layersCss, /\.ant-drawer \.ant-drawer-mask\s*\{[^}]*z-index:\s*var\(--z-modal-backdrop\) !important;/s);
	assert.match(layersCss, /\.ant-select-dropdown,\s*\.ant-dropdown,\s*\.ant-picker-dropdown[\s\S]*?z-index:\s*var\(--z-dropdown\) !important;/s);
	assert.match(layersCss, /\.ant-dropdown\.milven-header-dropdown,\s*\.ant-dropdown\.milven-account-dropdown\s*\{[^}]*z-index:\s*var\(--z-nav-popover\) !important;/s);
	assert.match(layersCss, /\.ant-popover\s*\{[^}]*z-index:\s*var\(--z-popover\) !important;/s);
	assert.match(layersCss, /\.ant-popover\.ant-popconfirm\s*\{[^}]*z-index:\s*var\(--z-confirm\) !important;/s);
	assert.match(layersCss, /\.ant-tooltip\s*\{[^}]*z-index:\s*var\(--z-tooltip\) !important;/s);
	assert.match(layersCss, /\.ant-message,\s*\.ant-notification\s*\{[^}]*z-index:\s*var\(--z-toast\) !important;/s);
	assert.match(layersCss, /\[data-sonner-toaster\]\s*\{[^}]*z-index:\s*var\(--z-toast\) !important;/s);
	assert.match(layersCss, /\.milven-layer-dropdown\s*\{[^}]*z-index:\s*var\(--z-dropdown\) !important;/s);
	assert.match(layersCss, /\.milven-layer-popover\s*\{[^}]*z-index:\s*var\(--z-popover\) !important;/s);
	assert.match(layersCss, /\.milven-layer-confirm\s*\{[^}]*z-index:\s*var\(--z-confirm\) !important;/s);
	assert.match(layersCss, /\.milven-layer-viewer\s*\{[^}]*z-index:\s*var\(--z-viewer\) !important;/s);
	assert.doesNotMatch(layersCss, /z-index:\s*999999|2147483647/);
});

test('Sonner toasts are portalled to document.body above modal portals', () => {
	assert.match(toaster, /import \{ createPortal \} from 'react-dom';/);
	assert.match(toaster, /if \(typeof document === 'undefined'\) return null;/);
	assert.match(toaster, /createPortal\(/);
	assert.match(toaster, /document\.body\s*\);/);
	assert.match(toaster, /style=\{\{ zIndex: 'var\(--z-toast\)' \}\}/);
	assert.match(toaster, /closeButton/);
	assert.match(toaster, /containerAriaLabel="Notifications"/);
	assert.match(polishCss, /\.milven-toast\s*\{/);
});

test('Radix and shadcn primitives use central layer classes instead of ad hoc z-index utilities', () => {
	const select = read('../src/components/ui/select.jsx');
	const dropdown = read('../src/components/ui/dropdown-menu.jsx');
	const popover = read('../src/components/ui/popover.jsx');
	const tooltip = read('../src/components/ui/tooltip.jsx');
	assert.match(select, /SelectPrimitive\.Portal/);
	assert.match(select, /milven-layer-dropdown/);
	assert.doesNotMatch(select, /\bz-50\b/);
	assert.match(dropdown, /DropdownMenuPrimitive\.Portal/);
	assert.equal((dropdown.match(/milven-layer-dropdown/g) || []).length, 2);
	assert.doesNotMatch(dropdown, /z-\[1210\]/);
	assert.match(popover, /PopoverPrimitive\.Portal/);
	assert.match(popover, /milven-layer-popover/);
	assert.doesNotMatch(popover, /z-\[1200\]/);
	assert.match(tooltip, /TooltipPrimitive\.Portal/);
	assert.match(tooltip, /milven-layer-popover/);
	assert.doesNotMatch(tooltip, /\bz-50\b/);
	// The repo has no shadcn Dialog/AlertDialog components; the reusable layer
	// classes remain available for any future Radix Dialog primitive.
	assert.match(layersCss, /\.milven-layer-confirm/);
});

test('app chrome, sidebars, viewers and exam sticky bars use the shared hierarchy', () => {
	assert.match(indexCss, /\.milven-account-dropdown\s*\{\s*z-index:\s*var\(--z-nav-popover\);/);
	assert.match(indexCss, /#nprogress \.bar\s*\{[\s\S]*?z-index:\s*var\(--z-progress\);/);
	assert.match(app, /zIndex:\s*'var\(--z-sticky\)'/);
	assert.equal((app.match(/overlayClassName="milven-header-dropdown"/g) || []).length, 3);
	assert.match(adminLayout, /zIndex:\s*'var\(--z-sidebar\)'/);
	assert.match(studentLayout, /zIndex:\s*'var\(--z-sidebar\)'/);
	assert.match(read('../src/pages/student/SlideViewerPage.jsx'), /zIndex:\s*'var\(--z-viewer\)'/);
	assert.match(read('../src/components/viewers/ProtectedPdfViewer.jsx'), /protected-document-viewer/);
	assert.match(read('../src/components/viewers/document-viewer.css'), /z-index:\s*var\(--z-viewer\)/);
	for (const file of ['SummarySheetPdfViewer.jsx', 'FormulaBookPdfViewer.jsx', 'ModuleNotePdfViewer.jsx']) {
		assert.match(read(`../src/pages/student/${file}`), /ProtectedPdfViewer/);
	}
	const examSpacing = read('../src/components/exam/exam-spacing.css');
	assert.match(examSpacing, /\.exam-toolbar\s*\{[^}]*z-index:\s*var\(--z-sticky\);/s);
	assert.match(examSpacing, /\.exam-calculator-panel\s*\{[^}]*z-index:\s*var\(--z-sticky-panel\);/s);
	assert.match(read('../src/components/exam/exam-instructions.css'), /\.exam-briefing-footer\s*\{[^}]*z-index:\s*var\(--z-sticky\);/s);
});

test('practice and admin modal forms keep values, stay open and show compact inline errors', () => {
	assert.match(inlineError, /role="alert"/);
	assert.match(inlineError, /aria-live="assertive"/);
	assert.match(polishCss, /\.milven-modal-inline-error\s*\{[^}]*border:\s*1px solid #fecaca;[^}]*background:\s*#fef2f2;[^}]*color:\s*#b91c1c;/s);

	assert.match(studentExams, /import \{ ModalInlineError \} from '\.\.\/\.\.\/components\/ui\/modal-inline-error';/);
	assert.match(studentExams, /const \[practiceError, setPracticeError\] = useState\(''\);/);
	assert.match(studentExams, /const \[customExamError, setCustomExamError\] = useState\(''\);/);
	assert.match(studentExams, /setPracticeError\(message\);\s*toast\.error\(message\);/);
	assert.match(studentExams, /setCustomExamError\(message\);\s*toast\.error\(message\);/);
	assert.match(studentExams, /<ModalInlineError message=\{practiceError\} \/>/);
	assert.match(studentExams, /<ModalInlineError message=\{customExamError\} \/>/);
	assert.match(studentExams, /onValuesChange=\{\(\) => \{ if \(customExamError\) setCustomExamError\(''\); \}\}/);
	// Modal closes/resets only on success paths, never in the error handler.
	assert.match(studentExams, /practiceForm\.reset\(\);\s*navigate\(`\/student\/exams\/take\/\$\{attemptId\}`\);/);

	assert.match(studentMockExams, /const \[createError, setCreateError\] = useState\(''\);/);
	assert.match(studentMockExams, /<ModalInlineError message=\{createError\} \/>/);
	assert.match(studentMockExams, /setCreateError\(errorMsg\);\s*message\.(info|warning|error)\(errorMsg\);/);

	for (const [name, source] of [
		['AdminQuestions', adminQuestions],
		['AdminMcpImports', adminMcpImports],
		['AdminUsers', adminUsers],
		['AdminSubscriptions', adminSubscriptions]
	]) {
		assert.match(source, /ModalInlineError/, `${name} uses inline modal errors`);
		assert.match(source, /<ModalInlineError message=\{/, `${name} renders inline modal errors`);
	}
	assert.match(adminQuestions, /setAiGenerateError\(errMsg\);\s*toast\.error\(errMsg, 8\);/);
	assert.match(adminQuestions, /setBulkError\(message\);\s*toast\.error\(message\);/);
	assert.match(adminMcpImports, /setEditError\(messageText\);\s*message\.error\(messageText\);/);
	assert.match(adminMcpImports, /setTokenError\(messageText\);\s*message\.error\(messageText\);/);
	assert.match(adminUsers, /setUserModalError\(errorMessage\);\s*message\.error\(errorMessage\);/);
	assert.match(adminSubscriptions, /setCreateError\(errorMessage\);\s*message\.error\(errorMessage\);/);
});
