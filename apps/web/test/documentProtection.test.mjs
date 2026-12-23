import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mergeDocumentWatermarkConfig } from '../src/lib/documentSecurity.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

const dashboard = read('../src/pages/student/StudentDashboard.jsx');
const dashboardCss = read('../src/pages/student/student-dashboard.css');
const resourcesCard = read('../src/components/student/LearningResourcesCard.jsx');
const featuredCourse = read('../src/components/student/MilvenFeaturedCourseCard.jsx');
const app = read('../src/App.jsx');
const studentLayout = read('../src/pages/student/StudentLayout.jsx');
const learningCenter = read('../src/pages/student/StudentLearning.jsx');
const coursesPage = read('../src/pages/student/StudentCourses.jsx');
const sharedPdfViewer = read('../src/components/viewers/ProtectedPdfViewer.jsx');
const watermark = read('../src/components/viewers/DocumentWatermark.jsx');
const viewerCss = read('../src/components/viewers/document-viewer.css');
const protectedImage = read('../src/components/viewers/ProtectedImage.jsx');
const summaryViewer = read('../src/pages/student/SummarySheetPdfViewer.jsx');
const notesViewer = read('../src/pages/student/ModuleNotePdfViewer.jsx');
const formulaViewer = read('../src/pages/student/FormulaBookPdfViewer.jsx');
const slideViewer = read('../src/pages/student/SlideViewerPage.jsx');
const studentSlides = read('../src/pages/student/StudentSlides.jsx');
const adminSlides = read('../src/pages/admin/AdminSlides.jsx');
const studentFormula = read('../src/pages/student/StudentFormulaBook.jsx');
const legacyFormula = read('../src/pages/FormulaBook.jsx');
const resourceVisuals = read('../src/components/resources/ResourceVisuals.jsx');
const adminSettings = read('../src/pages/admin/AdminSettings.jsx');
const adminDocuments = read('../src/pages/admin/AdminDocuments.jsx');
const adminPdfMapping = read('../src/pages/admin/AdminPdfMapping.jsx');

test('student dashboard replaces curriculum progress with a filtered Learning Resources card', () => {
	assert.match(dashboard, /<LearningResourcesCard courseId=\{resourceCourseId\} \/>/);
	assert.match(dashboard, /const resourceCourseId = useMemo\(\(\) => \{/);
	assert.match(dashboard, /course\.level === userLevel/);
	assert.match(dashboard, /resumeCourse\?\.courseId/);
	assert.doesNotMatch(dashboard, /Curriculum Progress|View curriculum|Curriculum progress|progressPercent|kpis\.avgProgress/);
	assert.match(resourcesCard, /label: 'Milven Slides', path: '\/student\/slides'/);
	assert.match(resourcesCard, /label: 'Milven Notes', path: '\/student\/module-notes'/);
	assert.match(resourcesCard, /label: 'Milven Summary', path: '\/student\/summary-sheets'/);
	assert.match(resourcesCard, /label: 'Formula Book', path: '\/student\/formula-book'/);
	assert.match(resourcesCard, /Explore learning resources/);
	assert.match(resourcesCard, /to=\{`\/student\/learning\$\{suffix\}`\}/);
	assert.match(resourcesCard, /min-h-\[184px\]/);
	assert.match(resourcesCard, /rounded-\[14px\]/);
	assert.doesNotMatch(resourcesCard, /progressbar|progressPercent|% Complete|Curriculum Progress/);
	assert.match(dashboardCss, /\.student-dashboard-resource-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s);
	assert.match(dashboardCss, /\.student-dashboard-resource-link\s*\{[^}]*border:\s*1px solid #e7edf4;[^}]*border-radius:\s*9px;/s);
});

test('students lose curriculum progress indicators and direct curriculum document routes', () => {
	assert.match(dashboard, /navigate\(`\/student\/learning\?courseId=/);
	assert.doesNotMatch(dashboard, /\/student\/learn\//);
	assert.doesNotMatch(featuredCourse, /\/student\/learn\//);
	assert.match(featuredCourse, /\/student\/learning\?courseId=/);
	assert.match(app, /function StudentLearnRedirect\(\)/);
	assert.match(app, /<Route path="learn\/:id" element=\{<StudentLearnRedirect \/>\} \/>/);
	assert.doesNotMatch(app, /<Route path="learn\/:id" element=\{<AdminCoursePreview \/>\} \/>/);
	assert.match(studentLayout, /pathname === '\/student\/learning'/);
	assert.doesNotMatch(learningCenter, /progressPercent|Continue Curriculum|Curriculum Progress/);
	assert.doesNotMatch(coursesPage, /progressPercent|Curriculum Progress/);
	assert.equal(existsSync(new URL('../src/components/StudentPdfViewer.jsx', import.meta.url)), false);
});

test('all student PDF resource viewers use the shared protected page-by-page viewer', () => {
	for (const [source, apiBase] of [
		[summaryViewer, '/api/summary-sheets'],
		[notesViewer, '/api/module-note-pdfs'],
		[formulaViewer, '/api/formula-books']
	]) {
		assert.match(source, /ProtectedPdfViewer/);
		assert.ok(source.includes(`apiBase="${apiBase}"`));
	}
	assert.match(sharedPdfViewer, /\/pdf-access/);
	assert.match(sharedPdfViewer, /\/pages\/\$\{page\}\?width=\$\{requestWidth\}/);
	assert.match(sharedPdfViewer, /responseType: 'blob'/);
	assert.match(sharedPdfViewer, /useState\('width'\)/);
	assert.match(sharedPdfViewer, /setFitMode\('width'\)/);
	assert.match(sharedPdfViewer, /<DocumentWatermark watermark=\{watermark\} \/>/);
	assert.match(sharedPdfViewer, /viewerMode === 'protected-pages'|meta\?\.watermark/);
	assert.match(sharedPdfViewer, /Fit width/);
	assert.match(sharedPdfViewer, /Search in this|searchPlaceholder/);
	assert.match(sharedPdfViewer, /highlightParts\(result\.excerpt/);
	assert.match(sharedPdfViewer, /toggleFullscreen/);
	// Downloads are limited to administrators with an explicit admin capability.
	assert.match(sharedPdfViewer, /if \(!isAdmin \|\| !meta\?\.canDownload\) return;/);
	assert.match(sharedPdfViewer, /\{isAdmin && meta\?\.canDownload && \(/);
	assert.doesNotMatch(sharedPdfViewer, /pdfUrl/);
	assert.doesNotMatch(sharedPdfViewer, /loadPdfDocument/);
	assert.doesNotMatch(sharedPdfViewer, /<iframe/);
	assert.doesNotMatch(sharedPdfViewer, /Download PDF/);
});

test('protected PDF previews fetch authenticated blob images and disable shared caching/printing', () => {
	assert.match(protectedImage, /api\.get\(requestUrl, \{ responseType: 'blob', signal: controller\.signal \}\)/);
	assert.match(protectedImage, /URL\.createObjectURL/);
	assert.match(protectedImage, /URL\.revokeObjectURL/);
	assert.match(viewerCss, /\.protected-document-viewer\s*\{[^}]*z-index:\s*var\(--z-viewer\);/s);
	assert.match(viewerCss, /@media print[\s\S]*\.protected-document-viewer\s*\{\s*display:\s*none !important;/s);
	assert.match(watermark, /document-watermark/);
	assert.match(watermark, /watermark\?\.lines/);
	assert.match(viewerCss, /\.document-watermark\s*\{[^}]*pointer-events:\s*none;/s);
	assert.match(viewerCss, /\.document-watermark-grid\s*\{[^}]*transform:\s*rotate\(-24deg\);[^}]*opacity:\s*0\.075;/s);
	assert.equal(mergeDocumentWatermarkConfig({ enabled: false, includeStudentName: false }).enabled, false);
	assert.equal(mergeDocumentWatermarkConfig({ enabled: false }).includeSchool, true);
});

test('rendered slides are authenticated, view-only and watermarked with no student slide download', () => {
	assert.match(slideViewer, /useProtectedImageUrl/);
	assert.match(slideViewer, /\/api\/slides\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/slides\/\$\{activeSlide\.slideNumber\}\/preview/);
	assert.match(slideViewer, /\/slides\/\$\{slide\.slideNumber\}\/thumbnail/);
	assert.match(slideViewer, /<DocumentWatermark watermark=\{presentation\?\.watermark\} compact \/>/);
	assert.doesNotMatch(slideViewer, /downloadCurrentSlide|Download current slide|DownloadOutlined.*onClick=\{downloadCurrentSlide\}/);
	assert.match(slideViewer, /\{isAdmin && \(/);
	assert.match(slideViewer, /Download original PowerPoint/);
	assert.doesNotMatch(studentSlides, /assetUrl\(result\.thumbnailUrl\)/);
	assert.match(studentSlides, /<ProtectedImage[\s\S]*src=\{result\.thumbnailUrl\}/);
	assert.doesNotMatch(adminSlides, /assetUrl\(presentation\.thumbnailUrl\)/);
	assert.match(adminSlides, /<ProtectedImage[\s\S]*src=\{presentation\.thumbnailUrl\}/);
	assert.doesNotMatch(studentFormula, /window\.print\(\)|PrinterOutlined/);
	assert.doesNotMatch(legacyFormula, /window\.print\(\)|PrinterOutlined/);
	assert.match(resourceVisuals, /useProtectedImageUrl/);
});

test('administrator watermark configuration and private curriculum document access are present', () => {
	assert.match(adminSettings, /key: 'document-watermarks'/);
	assert.match(adminSettings, /mergeDocumentWatermarkConfig/);
	assert.match(adminSettings, /'documents\.watermark': watermarkConfig/);
	for (const label of ['Enable personalised watermarks', 'Include Milven Finance School', 'Include student name', 'Include masked student identifier', 'Include "Personal use only"']) {
		assert.ok(adminSettings.includes(label), `${label} watermark setting`);
	}
	assert.match(adminDocuments, /api\.get\(`\/api\/cms\/curriculum-documents\/\$\{record\.id\}\/file`/);
	assert.match(adminPdfMapping, /api\.get\(`\/api\/pdf-mapping\/file\/\$\{encodeURIComponent\(filename\)\}`/);
	assert.doesNotMatch(adminPdfMapping, /uploads\/curriculum-pdfs/);
	assert.doesNotMatch(adminDocuments, /uploads\/curriculum-pdfs/);
});
