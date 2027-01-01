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


## Quality, mapping and navigation improvements (extractor v2)

- **High-resolution progressive page rendering:** page requests first use a fast preview URL (`width=600..1200`), then fetch a final protected PNG at `max(2400, pageCssWidth * devicePixelRatio * 2)` clamped to `2400..3200`. Zoom changes are debounced (320 ms) and the current image remains visible until the higher-resolution replacement loads. Thumbnails remain separate `width=280` requests and never replace the page image. Main document pages use priority queue slots ahead of thumbnails.
- **Sidebar order/defaults:** tabs are **Pages, Contents, Results**; Pages is default for a normal open, Results for a `q` search deep link, and Contents for a `section` deep link.
- **Fit Width:** the stage is measured from its content box via `ResizeObserver.contentRect` (padding and scrollbar width excluded), with a 2px safety margin. Fit Width therefore does not produce a horizontal scrollbar; zooming beyond available width remains horizontally scrollable by design.
- **Automatic contents (extractor v2):**
  1. embedded outline/bookmarks
  2. internal link annotations resolved to destinations (used as clickable contents)
  3. printed/clickable table-of-contents entries, including front-matter offset resolution by matching titles on candidate pages (ignores single cover-title lines)
  4. detected headings from relative font sizes/numbered headings with hierarchy levels, excluding repeated headers/footers, page numbers, copyright/decorative lines
  5. academic mappings as fallback
  Named destinations are used to resolve outline/link destinations. Extracted headings and TOC entries store page numbers and vertical positions; no destinations are invented.
- **Automatic academic mapping:** `pdfAcademicMapping.js` reads the real Learning Modules, Topics and Concepts for the document's existing course and volume and matches extracted headings (exact normalized, containment, token similarity) or strongly indexed module titles. Mappings store `source='AUTO'`, `confidence`, `provenance` and `reviewRequired` (confidence below 0.8). Manual mappings (`source='MANUAL'`) are preserved and suppress automatic overwrite; administrators can edit them in the existing mapping editor. Low-confidence mappings show an administrative review count in Contents.
- **Related Learning:** queries are restricted to published, READY resources in the same course/volume. Hierarchical ranking is concept/section > topic > learning module > tentative title > same-volume volume resource. Cover pages with no section mapping list published same-volume Notes, Formula Books, Summary Sheets and Slides, grouped by learning module, clearly labelled **Volume resource**; exact section matches are labelled **Exact section** and ambiguous matches **Approximate** with a populated search query where no mapped page exists.
- **Metadata rebuild and recovery:**
  - `POST /api/{resource}/:id/rebuild-navigation` (admin) ? rebuilds outline, links, word coordinates, contents/headings and automatic academic mappings from the original stored PDF without changing publication status, page rendering caches, IDs or existing manual mappings.
  - `POST /api/{resource}/:id/auto-map` (admin) ? re-runs academic mapping against current volume modules while preserving manual mappings.
  - `POST /api/{resource}/admin/reindex-pdfs` (admin) ? accepts optional `{ ids: [...] }` for selected PDFs or omits `ids` for all PDFs; reuses original files, reports specific missing files, refuses duplicate active jobs and preserves publication state until reindex commits. Existing per-document `/:id/reindex` remains available.
  - The reader exposes **Rebuild contents** and **Auto-map modules** actions in the admin Contents panel.
  - Startup reconciliation scans READY documents and queues sequential metadata rebuilds for documents missing extractor v2 metadata. Faster preview/high-res pages and existing pages remain available during background metadata generation. A missing original file is logged/reported per document rather than blocking other documents.
- **Migration:** `20261231_smart_reader_mapping_metadata` adds `confidence`, `provenance` and `reviewRequired` columns to `PdfSectionMapping` (additive, defaults safe for existing rows).

### Recovery after deployment

1. Apply migrations (`npx prisma migrate deploy`) and restart the API. Startup reconciliation queues extractor-v2 metadata rebuilds sequentially for existing READY PDFs; original PDFs are reused and no re-upload/re-publication is required.
2. Administrators can also open a document and press **Rebuild contents** (contents + links + search boxes + auto-mapping) or **Auto-map modules** (mapping only), or call the batch reindex endpoint with `ids` / all.
3. Manual mappings are always retained; review auto-mapped sections with low confidence in the Contents review notice/Edit mappings.

## Milven Slides Smart Reader extension (2027-01)

The same Smart Reader architecture is now applied to Milven Slides while keeping
a separate slide resource adapter:

- PPTX Open XML is read directly in `apps/server/src/lib/slides/navigation.js`
  for real slide order, sections, shape/group/rotation geometry, text runs,
  shapes, images and PowerPoint link actions. Rendered-slide PDF annotations are
  used only as supplementary safe links and word boxes; XML extraction is
  authoritative.
- Additive tables `PresentationNavigation` and `PresentationSlideNavigation`
  (migration `20270101_presentation_navigation_metadata`) store extracted
  contents/sections/metadata, per-slide sanitised links and word boxes. No PDF
  or PowerPoint source is exposed to students.
- `SlideViewerPage.jsx` now has fixed navy/gold header/toolbar, Slides /
  Contents / Results tabs (Slides default), lazy thumbnails, contents hierarchy,
  exact search highlights only where coordinates exist, overlay hyperlink
  regions, local history, deep links (`?slide=`, `?section=`, `?q=`, `?from=`),
  fit width/fit page with ResizeObserver content-box measurement, sidebar resize
  and collapse, collapsed Related Learning, and admin mapping/rebuild actions.
- Protected APIs: `/api/slides/presentations/:id/navigation`,
  `/navigation/slides/:slideNumber`, `/related`, `/search`, `/resolve`; admin
  rebuild/extract/auto-map/reindex and batch reindex endpoints. All respect
  enrolment, publication, admin roles and active secure-exam lockdown.
- Related Learning reuses `loadRelatedLearning` and `PdfSectionMapping`
  (`resourceType='PRESENTATION'`); the current presentation is excluded and
  manual mappings override automatic mappings.
- `MilvenSlidesButton` provides **View Slides** in exam results, mistakes,
  revision, explanation and performance surfaces, resolving the relevant
  presentation/slide and preserving the safe `from` origin.
- Existing decks are back-filled from original stored PPTX at startup; admins
  can run Re-index Presentation / Rebuild Slide Navigation / Extract Hyperlinks
  / Auto-map Learning Content / Re-index Selected / Re-index All without
  re-upload or re-rendering slides.

See `docs/MILVEN_SLIDES.md` for extraction details, supported/unsupported
actions, security checks, recovery and verification notes.
