# Milven Smart Reader

The Smart Reader is the shared protected document reader for Formula Books, Module Notes and uploaded Summary Sheet PDFs. It extends the existing protected page-image viewer without exposing original PDFs, downloads or browser-native PDF execution to students.

## Why PDF hyperlinks were broken

The previous viewer rendered one server-generated PNG page at a time (`ProtectedPdfViewer.jsx`). Rasterising a PDF page intentionally discards all PDF annotation objects: internal `GoTo` destinations, outline/bookmark trees, named destinations and external URI links. There was no React annotation overlay and no stored navigation metadata, so clicking a table-of-contents entry in a page image could never navigate anywhere. Processing also stored only page text for search, not page geometry, word boxes or link rectangles.

## Architecture

1. **Extraction (server-side, original PDF only)**
   - `apps/server/src/lib/pdfProcessing/pdfNavigation.js` reads the original PDF with `pdfjs-dist` (already present in the repository; Apache-2.0, now declared by the server workspace).
   - PDF.js runs in Node with `disableWorker`, `disableFontFace`, `isEvalSupported: false`, no canvas dependency and no PDF JavaScript/action execution.
   - Extracted data: outline tree with resolved destination pages, named destinations, per-page width/height/rotation, safe link annotations with normalised rectangles, word-level text boxes with line grouping, extracted TOC entries and detected heading fallback.
   - Only internal destinations and HTTPS external URLs are kept. JavaScript, Launch, file, data, mailto, http and malformed links are discarded at extraction and re-validated again at API output and in the browser.

2. **Persistence (additive, shared across the three PDF resource types)**
   - Migration `20261231_smart_reader_navigation` adds:
     - `PdfNavigationDocument` — one row per `(resourceType, resourceId)` with outline, destinations, metadata, engine and PDF version.
     - `PdfNavigationPage` — per-page geometry, sanitised links and word boxes.
     - `PdfSectionMapping` — administrator-corrected section/page mappings.
   - Keys are `FORMULA_BOOK`, `MODULE_NOTES` and `SUMMARY_SHEET`. No existing table columns are changed and no PDF re-upload is required.
   - The shared processing worker persists navigation in the same transaction as pages and is idempotent during re-index/replace. Manual section mappings survive re-indexing.
   - Existing READY documents processed before this feature are back-filled automatically at startup reconciliation. Backfill extracts navigation only and never changes processing/publication status; in-flight backfills are deduplicated.

3. **Protected APIs (same authorisation as existing page/text endpoints)**
   - `GET /api/{formula-books|module-note-pdfs|summary-sheets}/:id/navigation`
   - `GET /api/{...}/:id/navigation/pages/:page`
   - `GET /api/{...}/:id/related?page=&section=`
   - `GET|PUT /api/{...}/:id/section-mappings` (administrator only)
   - Existing `/:id/search` now returns occurrence-level matches with exact normalised highlight rectangles from stored word boxes. If coordinates are unavailable, `rects` is `null` and the UI says so rather than drawing an inaccurate highlight.
   - All endpoints require authentication and remain blocked during active secure examinations. Students receive only rendered page images, never a PDF URL. Administrators retain the signed original download and Admin Preview badge.

4. **Reader UI**
   - Shared `ProtectedPdfViewer.jsx` is now the Smart Reader and all three existing wrapper pages continue to use it.
   - Fixed navy/gold header: Back (origin-aware), title, level/volume/module, View Only or Admin Preview, fullscreen, admin-only download.
   - Sticky toolbar: local navigation history, prev/next page, editable page input with safe invalid-page handling, total pages, zoom, Fit width (default), Fit page, Single page/Continuous modes and fullscreen.
   - Left collapsible/resizable sidebar (260–380px, default 300px) with search box, CONTENTS / PAGES / RESULTS tabs, hierarchical outline with real page numbers, academic/manual/TOC/detected-heading fallback sections, lazy IntersectionObserver thumbnails and occurrence results with previous/next match navigation.
   - Page annotation overlay: clickable internal link regions (page + optional vertical position), confirmed HTTPS external links only, exact search highlights, and personalised server watermark rendered above each page.
   - Right collapsible Related learning sidebar (280px): authorised, published resources from Milven Notes, Summary Sheets, Formula Books and Slides, excluding the current document. Exact academic/section matches are labelled **Exact section**; same-volume fallbacks are labelled **Approximate** with their reason.
   - Continuous mode creates page placeholders with stored aspect ratios and lazy-loads pages only near the viewport. Protected images share a bounded global request queue (6 concurrent) to avoid HTTP 429 bursts on 50–200+ page documents.
   - Mobile drawers expose left and right sidebars; breakpoints cover desktop, 1024px, 768px, 767px and 390px widths. Header/toolbar stay fixed outside the scrollable stage.
   - Admin section mapping editor in Contents lets administrators correct title, page range, academic module and topic; saving overrides automatic mappings for contents and related learning.

5. **Deep links, history and preferences**
   - Preserved routes: `/learning/formula-books/:id`, `/learning/module-notes-pdf/:id`, `/learning/summary-sheets/:id`, `/learning/slides/:id`.
   - Query parameters: `page`, `section` (outline id or section title), `q` (initial search), `from` (safe internal origin path).
   - Explicit deep-link `page`/`section` overrides the local saved reading position. Invalid page values are clamped safely; invalid section values are ignored and removed.
   - Reading position, zoom, fit mode, layout, sidebar collapse states and left sidebar width are stored per document in `localStorage`. They are viewing preferences only and never touch curriculum progress.
   - Local navigation history stack powers previous/next location buttons without polluting browser history.
   - Exam results, mistakes, revision and weak-area entry points using `MilvenNotesButton` pass their current path as `from`; the reader and Slides viewer use it for Back and re-append it to related-resource links so Back to Results survives navigation.
   - Related learning links choose exact mapped pages or slides where available; approximate links are explicitly labelled.

## Recovery and operations

- No re-upload is needed. On API startup the PDF worker reconciles existing documents; READY documents are verified without status regression and missing navigation metadata is back-filled from the original stored PDF in the background.
- `Retry Processing` / `Re-index PDF` reuses the original PDF, preserves publication, manual mappings and existing pages until the new index commits, deduplicates active jobs and uses bounded retries.
- To rebuild navigation for one document, administrators can run `Re-index PDF`; `PUT /section-mappings` can then correct administrative sections.
- Apply migration `20261231_smart_reader_navigation` with the standard API deployment (`npx prisma migrate deploy`) and restart the API container. No new system packages are required: `pdfjs-dist` is an npm dependency already present in the lockfile; Poppler/Tesseract remain for text/OCR/rendering.

## Verification notes

- Automated server tests cover PDF outline/link/word-box extraction, HTTPS-only sanitisation, search rectangle enrichment with explicit `null` fallback, section-priority ordering, related-learning authorisation/ranking and the PDF lifecycle integration including protected navigation/related/section-mapping endpoints.
- Automated web tests cover Smart Reader structure, mobile breakpoints, deep links/preferences, link safety, bounded image requests, origin-aware Notes/Slides links and utilities.
- The production build was run with `npm --prefix apps/web run build`.
- Visual verification in a real browser across the listed viewport widths and with real production PDFs (including scanned/complex PDFs) should be performed against the deployed environment; headless browser interaction/screenshot checks were not executed in this workspace.
