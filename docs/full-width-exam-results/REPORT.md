# Full-Width Examination Results

## Status

Implemented on branch `feature/full-width-exam-results`, based on production `main` at `3f71a8a`.

This is a frontend layout-only change. Scoring, marking, performance calculations, AI hints, revision functionality, formulas, API endpoints, backend and database were not modified.

## Changes

### Full-width results page

`apps/web/src/pages/ExamResult.jsx:292`
- Removed `max-w-3xl mx-auto`.
- Added `exam-result-page` with `width: 100%`, `max-width: none`, `min-width: 0` and `flex: 1`.
- The page follows the parent Student Portal content width and does not use `100vw`.

`apps/web/src/pages/student/StudentLayout.jsx:325`
- Added `min-width: 0` to the content layout and Content wrapper so the results page can fill the available area without overflow.

### Automatic sidebar collapse

`apps/web/src/pages/student/StudentLayout.jsx:10`
- Added `/student/exams/result/` to the existing compact-route detection used by the Learning Center and learning-resource pages.
- Manual collapse/expand remains available.
- The existing selected navigation, direct-link icons, floating submenus and mobile drawer are unchanged.
- Verified manually expanding the sidebar at 1440px and recollapsing it without a page reload.

### Compact results banner

- Reduced padding, icon size, title size, score size and margins.
- Added `exam-result-banner` with a 240px desktop minimum height and content-driven growth.
- Desktop banner height is `256.8px`; mobile is `232.8px`.
- Score, Exam Complete heading, trophy icon, performance colours and question-review count remain unchanged.

### Performance Breakdown

- Retained Volume → Module → Topic details, scores, marks, percentages and progress bars.
- Replaced fixed 60/70/80px progress bars with responsive widths:
  - Volume: `clamp(120px, 20vw, 240px)`
  - Module: `clamp(110px, 18vw, 220px)`
  - Topic: `clamp(100px, 16vw, 200px)`
- The section now uses the full results-card width.

### Question Review

- The review section and every review card use the full page width.
- Vignette content, stems, answer options, explanations, worked solutions and LOS content use an internal `1100px` reading width so desktop lines do not become excessively long.
- Long content with tables/formulas can scroll horizontally inside its own prose block, preventing page overflow.
- AI hints button remains aligned to the right of the Question Review heading.
- Financial tables remain readable through internal horizontal scrolling on narrow screens.

## Verification

| Width | Sidebar | Results width | Banner height | Overflow |
| --- | --- | --- | --- | --- |
| 1920 × 1080 | 80 | 1729 | 256.8 | None |
| 1600 × 900 | 80 | 1409 | 256.8 | None |
| 1440 × 900 | 80 | 1249 | 256.8 | None |
| 1366 × 768 | 80 | 1175 | 256.8 | None |
| 1024 × 768 | 80 | 833 | 256.8 | None |
| 768 × 900 | 80 | 577 | 256.8 | None |
| 390 × 844 | 0 (mobile) | 342 | 232.8 | None |

Before the change, the results wrapper was `768px` wide and centered even at 1920px.

Additional results:

- Review cards matched the full results width at every tested size.
- Long prose was capped at `1100px` internally.
- Performance progress bars expanded to 240px on large screens.
- Mobile financial tables used internal scrolling; the document had no horizontal overflow.
- Constructed-response results rendered 41 KaTeX formulas with no overflow.
- Manual sidebar expansion at 1440px: sidebar `290px`, results width `1039px`, no overflow. Recollapse restored sidebar `80px` / results width `1249px`.

## Tests

- Web tests: `55 passed`, `0 failed`.
- Production build passed: `index-cH62_XUv.js` `4,294.53 kB` (`1,256.60 kB` gzip), `index-D4fsvghu.css` `172.66 kB` (`33.71 kB` gzip).

New regression test:

- `apps/web/test/examResultsLayout.test.mjs`
  - Full-width results wrapper.
  - Automatic sidebar collapse for results routes.
  - Responsive banner and reading-width styles.

## Files

- `apps/web/src/pages/ExamResult.jsx`
- `apps/web/src/pages/student/StudentLayout.jsx`
- `apps/web/src/index.css`
- `apps/web/test/examResultsLayout.test.mjs`
- `docs/full-width-exam-results/`

## Screenshots

### Before

![Before 1920](before-1920.png)

![Before 1440](before-1440.png)

![Before mobile](before-390.png)

### After

![After 1920](after-1920.png)

![After 1440](after-1440.png)

![After 1024](after-1024.png)

![After 768](after-768.png)

![After mobile](after-390.png)

### Sidebar Expansion

![After 1440 expanded](after-1440-expanded.png)

### Constructed Response

![Constructed results 1440](after-constructed-1440.png)

![Constructed results mobile](after-constructed-390.png)
