# Milven — Compact My Mistakes & Revision List

Baseline: `16667bc` (premium Student Portal / My Courses deployment).
Code change: `a2ae045` — `Compact My Mistakes and Revision List review layout`.

## Summary

- Rebuilt the My Mistakes page shell into a compact academic review layout with shared components reused by Revision List.
- Replaced the three oversized Total Mistakes / Pending Review / Reviewed cards with one horizontal three-section statistics strip.
- Reduced page top padding, header height, section gaps, tab height, question-card header height, nested case-study padding and review-information padding.
- Grouped recorded mistakes under their actual parent case-study ID using `question.parentId`, eliminating repeated vignettes while preserving every individual question record, retest status, deletion control and academic action.
- Applied the same compact header, statistics strip, tabs, grouped card shell, question header and review-detail styling to Revision List while keeping its priority, notes and reviewed-state functionality separate.
- Preserved Milven navy/gold branding, dark sidebar, global navigation, typography, background, semantic red/amber/green colours, academic content rendering, Quick Practice, Start Retest, AI Help, Milven Notes, deletion and review controls.
- No backend, database, Prisma, API contract or mistake/revision record changes were made.

## Grouping decision and evidence

Verified against the existing production `test3@gmail.com` data:

- **17 mistakes** total, all unreviewed.
- All 17 are vignette child questions associated with real parent IDs.
- The six case-study groups contain 1, 4, 4, 2, 4 and 2 questions.

Before grouping, the first paginated page displayed 8 separate cards and rendered the full **case study 8 times**, including **5 duplicate case-study copies** (only 3 unique vignettes). The repeated vignettes dominated the page and pushed individual question review far down.

After grouping:

- The same 17 records are grouped by `question.parentId` into 6 case-study groups; questions without a parent ID remain individual cards.
- Groups are preserved intact across group-aware pagination targeting 8 questions per page: pages contain **5, 6 and 6 questions** across 2, 2 and 2 case-study groups.
- The first page now displays **2 groups / 5 questions / 2 case studies / 0 duplicate case studies**.
- Filtering runs on the original records before grouping, so tab counts and mistake statuses remain accurate.
- Each question keeps its own difficulty, academic topic, retest status, delete control, Quick Practice button, Milven Notes and AI Help.
- No underlying mistake or revision record is merged, rewritten or removed by grouping.

## Compact layout measurements

Measured in Chromium against the same production account and viewports.

### My Mistakes — before vs after

| Viewport | Header top | Header height | Header → stats | Stats height | Stats → tabs | Tabs height | Tabs → first card | Header → first case study | Vertical space reclaimed | Scroll height |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1920×1080 | 88 → **78** | 65 → **53.2** | 24 → **12** | 88 → **66** | 24 → **12** | 57 → **36** | 24 → **12** | 342 → **192.2** | **149.8px** | 6739 → **2476** |
| 1440×900 | 88 → **78** | 65 → **53.2** | 24 → **12** | 88 → **66** | 24 → **12** | 57 → **36** | 24 → **12** | 342 → **192.2** | **149.8px** | 7537 → **2660** |
| 1366×768 | 88 → **78** | 65 → **53.2** | 24 → **12** | 88 → **66** | 24 → **12** | 57 → **36** | 24 → **12** | 342 → **192.2** | **149.8px** | 7936 → **2683** |
| 1024×768 | 88 → **78** | 65 → **53.2** | 24 → **12** | 108.7 → **66** | 24 → **12** | 57 → **36** | 24 → **12** | 362.7 → **192.2** | **170.5px** | 9733 → **3097** |
| 768×1024 | 146 → **124** | 65 → **53.2** | 24 → **12** | 88 → **66** | 24 → **12** | 57 → **36** | 24 → **12** | 342 → **192.2** | **149.8px** | 9289 → **3143** |
| 390×844 | 134 → **124** | 117 → **96.8** | 24 → **12** | 296 → **70.6** | 24 → **12** | 57 → **36** | 24 → **12** | 602 → **240.4** | **361.6px** | 16621 → **4852** |
| 360×800 | 134 → **124** | 117 → **96.8** | 24 → **12** | 296 → **70.6** | 24 → **12** | 57 → **36** | 24 → **12** | 602 → **240.4** | **361.6px** | 18157 → **5103** |

At the primary desktop target (`1440×900`), the first case study now begins **149.8px higher** — within the requested 100–150px saving — and total page height drops from 7537px to 2660px because each vignette renders once per group.

### Computed element targets

| Element | Measured value |
| --- | --- |
| Page top padding (`student-portal-content-review`) | **14px** top |
| Heading-to-description gap | **6px** |
| Header action button height | **36px** |
| Statistics strip height | **66px** desktop / **70.6px** mobile (3-section Mistakes) |
| Statistics icon container | **34px** desktop / **30px** mobile |
| Statistics internal padding | **10px 12px** desktop / **8px** mobile |
| Statistics label / value | **12.5px / 23px** desktop; **11px / 22px** mobile |
| Statistics strip radius | **10px**, border `#dfe7f1`, subtle `0 1px 2px rgba(16,37,64,0.04)` shadow |
| Statistics-to-tabs / tabs-to-card gap | **12px** |
| Filter tab height | **36px** desktop/mobile (Revision 37px on narrow mobile) |
| Card border radius | **10px** |
| Group spacing | **12px** |
| Question header | **42px** desktop, **40px** mobile; padding **8px 13px** desktop / **7px 11px** mobile |
| Difficulty label / academic label | **11px / 13.5px** |
| Question body padding | **12px 14px 13px** desktop / **12px 12px 13px** mobile |
| Stem typography | **15px / 1.55**, bottom gap **8px** |
| Case study padding | **12px 14px** desktop / **12px** mobile |
| Case Study label-to-title | **6px** |
| Case-study typography | **15px / 1.55**, paragraphs **8px** spacing (first title 6px) |
| Horizontal overflow | **None at every tested viewport** |

### Revision List — same shared improvements

Revision List uses the same shared layout and card styles with its own four statistics sections and functional differences preserved.

- Page header height `65px → 53.2px` desktop, `117px → 96.8px` mobile (same compact title, description, Refresh action and blue academic icon).
- Statistics strip replaces four large cards with one compact strip: `88px → 66px` desktop (`296/400px → 113.8px` as a 2×2 strip on 360/390 mobile).
- Gaps reduce from `24px → 12px`; tab strip `57px → 36–37px`.
- Question headers use the same **42px desktop / 40px mobile** treatment with priority tag, priority selector, difficulty, academic label and delete control.
- "View Details & Answer" expands inside a compact body without nested card padding; answer review, worked solution, explanations, common mistake, concepts, LOS/section references, formulas, Milven Notes, AI Help, note editing and Mark as Reviewed remain available.
- Review information blocks use `8px 10px` padding, `8px` radius, `8px` stack gap and 14px rich text instead of `p-3` nested cards.
- Production Revision List is currently empty; populated Revision List behaviour was verified locally using a read-only intercepted fixture built from the same production question payloads (5 entries across 2 case-study groups, 0 duplicate case studies, 8 info blocks in expanded details, 3 answer rows, note and priority controls, reviewed state toggle).

## Verification

Local live verification with the production payload via read-only request interception:

- My Mistakes first page: 2 groups, 5 questions, 2 case studies, 0 duplicates.
- Delete control has accessible label `Remove from mistakes`; intercepted delete updates state and re-groups remaining questions (page shows 3 groups / 8 questions after removing one from the first group).
- Quick Practice opens the compact answer group; Start Retest opens the retest modal; Reviewed tab shows the accurate empty state; pagination page 2 renders 3 groups / 8 questions.
- Revision List: 2 groups, 5 questions, 2 case studies, 0 duplicates; note displayed; details expand with answer rows, worked solution, all review info blocks, Milven Notes and AI Help; Mark as Reviewed updates muted state.
- No runtime console errors during verification.

Checks:

- Frontend tests: **205 passed**.
- Server tests: **153 passed, 8 skipped, 0 failed**.
- Production build: **passed**.
- Frontend-only CI/CD run `49830628508`: **success**.
- Production assets served HTTP 200 with the compact review styles and components.

## Screenshots and raw metrics

Production before (same account, same 17 mistakes):

- `before/before-mistakes-1920x1080.png`, `before/before-mistakes-1440x900.png`, `before/before-mistakes-1366x768.png`
- `before/before-mistakes-1024x768.png`, `before/before-mistakes-768x1024.png`, `before/before-mistakes-390x844.png`, `before/before-mistakes-360x800.png`
- `before/before-mistakes-full-1440x900.png`, `before/before-mistakes-full-390x844.png`
- `before/before-revision-*.png`
- `before/before-mistakes-metrics.json`, `before/before-revision-metrics.json`

Production after (deployed build, same account/data/viewports):

- `after/after-mistakes-1920x1080.png`, `after/after-mistakes-1440x900.png`, `after/after-mistakes-1366x768.png`
- `after/after-mistakes-1024x768.png`, `after/after-mistakes-768x1024.png`, `after/after-mistakes-390x844.png`, `after/after-mistakes-360x800.png`
- `after/after-mistakes-full-1440x900.png`, `after/after-mistakes-full-390x844.png`
- `after/after-revision-*.png`
- `after/after-mistakes-metrics.json`, `after/after-revision-metrics.json`

Local populated-layout verification (includes Revision List fixture and interaction captures):

- `verification/after-mistakes-*.png`, `verification/after-revision-*.png`
- `verification/verification.json`

Scripts: `capture.mjs` (production before/after), `verify.mjs` (read-only fixture interaction verification).
