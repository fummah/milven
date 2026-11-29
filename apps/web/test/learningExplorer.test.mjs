import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');
const resourceCard = read('src/components/learning-explorer/LearningResourceCard.jsx');
const resourceCover = read('src/components/learning-explorer/LearningResourceCover.jsx');
const pages = {
	slides: read('src/pages/student/StudentSlides.jsx'),
	notes: read('src/pages/student/StudentModuleNotes.jsx'),
	formula: read('src/pages/student/StudentFormulaBook.jsx'),
	summaries: read('src/pages/student/StudentSummarySheets.jsx')
};

test('auto-collapse covers every learning resource explorer route', () => {
	const layout = read('src/pages/student/StudentLayout.jsx');
	assert.match(layout, /isResourceExplorerPath/);
	assert.match(layout, /slides\|module-notes\|formula-book\|summary-sheets/);
	assert.match(layout, /manualOverridePath/);
	assert.match(layout, /onCollapse=\{handleSidebarCollapse\}/);
});

test('all four resource pages use the shared explorer shell', () => {
	for (const source of Object.values(pages)) {
		assert.match(source, /LearningExplorerLayout/);
		assert.match(source, /LearningExplorerHero/);
		assert.match(source, /LearningResourceHeroControls/);
		assert.match(source, /LearningResourceStats/);
		assert.match(source, /LearningResourceSkeleton/);
		assert.match(source, /LearningResourceEmptyState/);
		assert.match(source, /LearningResourceCard/);
		assert.doesNotMatch(source, /LearningResourceHeader/);
	}
	const hero = read('src/components/learning-explorer/LearningExplorer.jsx');
	assert.match(hero, /export function LearningResourceHeroControls/);
	assert.match(hero, /actions \? <div className="learning-hero-actions">\{actions\}<\/div> : null/);
	assert.match(hero, /has-actions/);
});

test('all four heroes use the correct resource title, copy and search placeholder', () => {
	const expected = {
		notes: ['MILVEN NOTES', 'Milven Notes', 'Explore comprehensive, exam-focused notes across your CFA curriculum.', 'Search notes, topics and concepts...'],
		slides: ['MILVEN SLIDES', 'Milven Slides', 'Explore curriculum-aligned presentations and visual explanations.', 'Search slide content...'],
		summaries: ['MILVEN SUMMARY SHEETS', 'Milven Summary Sheets', 'Revise essential concepts with concise, exam-focused summaries.', 'Search summaries, topics and concepts...'],
		formula: ['MILVEN FORMULA BOOK', 'Milven Formula Book', 'Master essential financial formulas, calculations and investment models.', 'Search formulas and calculations...']
	};
	for (const [name, source] of Object.entries(pages)) {
		const [eyebrow, title, description, placeholder] = expected[name];
		assert.match(source, new RegExp(`eyebrow="${eyebrow}"`));
		assert.match(source, new RegExp(`title="${title}"`));
		assert.match(source, new RegExp(description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
		assert.match(source, new RegExp(`searchPlaceholder="${placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
		assert.match(source, /actions=\{heroActions\}/);
		assert.match(source, /allLabel="All Volumes"/);
	}
	assert.doesNotMatch(pages.notes, /Learning Explorer/);
	assert.doesNotMatch(pages.formula, /Formula Explorer/);
	assert.doesNotMatch(pages.summaries, /Revision Explorer/);
	assert.doesNotMatch(pages.slides, /Learning Explorer/);
});

test('grid is the initial default on all four resource pages', () => {
	for (const source of Object.values(pages)) {
		assert.match(source, /LearningResourceCard/);
		assert.match(source, /learning-resource-table/);
		assert.match(source, /learning-resource-grid/);
		assert.match(source, /\|\| 'cards'/);
	}
});

test('resource-specific actions move into the hero controls', () => {
	assert.match(pages.summaries, /Open Slides/);
	assert.match(pages.summaries, /learning-hero-action/);
	assert.match(pages.formula, /window\.print\(\)/);
	assert.match(pages.formula, /PrinterOutlined/);
	assert.match(pages.formula, /learning-hero-action/);
	for (const source of Object.values(pages)) {
		assert.match(source, /actions=\{heroActions\}/);
	}
});

test('resource tables remove redundant Volume columns and use shared view actions', () => {
	for (const source of Object.values(pages)) {
		assert.doesNotMatch(source, /title: 'Volume'/);
		assert.match(source, /LearningViewAction/);
	}
	assert.doesNotMatch(pages.notes, /title: 'Learning Module'/);
	assert.doesNotMatch(pages.notes, /title: 'Status'/);
	assert.doesNotMatch(pages.formula, /title: 'Learning Module'/);
	assert.doesNotMatch(pages.formula, /title: 'Status'/);
	assert.match(pages.slides, /title: 'Learning Module'/);
	assert.match(pages.summaries, /title: 'Learning Module'/);
});

test('summary explorer does not reintroduce the redundant source filter', () => {
	assert.doesNotMatch(pages.summaries, /All Sources/);
	assert.doesNotMatch(pages.summaries, /filterSource/);
});

test('long resource titles and sidebar labels can wrap without overlap', () => {
	const css = read('src/components/learning-explorer/learning-explorer.css');
	assert.match(css, /\.learning-resource-title[\s\S]*overflow-wrap: anywhere/);
	assert.match(css, /\.learning-card-title button[\s\S]*overflow-wrap: anywhere/);
	assert.match(css, /\.learning-sidebar-row-title[\s\S]*overflow-wrap: anywhere/);
	assert.match(css, /grid-template-columns: minmax\(240px, 290px\) minmax\(0, 1fr\)/);
});

test('resource pages restore filters in the URL before opening viewers', () => {
	for (const source of Object.values(pages)) {
		assert.match(source, /useSearchParams/);
		assert.match(source, /setSearchParams\(next, \{ replace: true \}\)/);
		assert.match(source, /markExplorerReturn/);
		assert.match(source, /useExplorerScrollMemory/);
	}
});

test('resource listings use branded covers instead of document thumbnails', () => {
	assert.match(resourceCard, /import LearningResourceCover/);
	assert.match(resourceCard, /<LearningResourceCover \{\.\.\.coverFor\(resource, variant\)\} compact \/>/);
	assert.match(resourceCard, /<LearningResourceCover \{\.\.\.coverFor\(resource, variant\)\} \/>/);
	assert.doesNotMatch(resourceCard, /thumbnailUrl/);
	assert.doesNotMatch(resourceCard, /<img/);
	assert.match(resourceCover, /resourceType/);
	assert.match(resourceCover, /SLIDES/);
	assert.match(resourceCover, /MODULE_NOTES/);
	assert.match(resourceCover, /FORMULA_BOOK/);
	assert.match(resourceCover, /SUMMARY_SHEET/);
});

test('cover titles follow the academic resource rules', () => {
	assert.match(resourceCard, /isPdf \? \(volumeName \|\| resource\.title\)/);
	assert.match(resourceCard, /isPdf \? \(volumeName \|\| learningModuleName \|\| resource\.title\)/);
	assert.match(resourceCard, /learningModuleName \|\| \(isPdf \? volumeName : null\) \|\| resource\.title/);
	assert.match(resourceCard, /wholeVolume \? \(volumeName \|\| resource\.title\)/);
});

test('branded covers are CSS/SVG generated and responsive', () => {
	const css = read('src/components/learning-explorer/learning-explorer.css');
	assert.match(css, /\.learning-resource-cover[\s\S]*aspect-ratio: 16 \/ 9/);
	assert.match(css, /\.learning-title-thumb[\s\S]*width: 260px/);
	assert.match(css, /width: 220px/);
	assert.match(css, /\.learning-title-cell[\s\S]*flex-direction: column/);
	assert.match(css, /\.learning-view-action\.ant-btn/);
	assert.match(css, /\.learning-resource-cover\.is-notes/);
	assert.match(css, /\.learning-resource-cover\.is-formula/);
	assert.match(css, /\.learning-resource-cover\.is-summary/);
	assert.match(css, /\.learning-resource-cover\.is-slides/);
	assert.match(resourceCover, /<svg/);
	assert.doesNotMatch(resourceCover, /fetch\(|openai|image-generation/);
});