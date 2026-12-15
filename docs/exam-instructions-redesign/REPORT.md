# Compact Exam Instructions / Examination Briefing Redesign

Baseline: commit `6fb5cd2` (previous compact exam header and sticky toolbar).  
After: this commit.

## Verification fixture

Before-and-after captures were taken with the same Chromium browser, the same viewport sizes and the same read-only response-interception fixture. The fixture represents a Milven Level III mock configured with:

- 6 case studies in Session 1 and 5 case studies in Session 2 (derived from `session1Exam.examQuestions` and `session2Exam.examQuestions`, not hardcoded in the page).
- 12 points per case study, 72 marks in Session 1 and 60 marks in Session 2.
- 132-minute sessions and a 30-minute break.
- Session 1 `In progress` (current) and Session 2 `Upcoming`.

No database records or stored question content were changed. The same fixture was used for the baseline (previous commit served locally from a detached worktree) and the redesigned page.

## Key changes

- Removed the large centred icon, oversized vertical heading block, narrow `max-w-3xl` column and separate large information cards.
- Added a compact horizontal navy briefing header (78px desktop / 89.8px mobile) with a 36–38px icon, gold-accented "Examination Briefing" label, 23px heading, actual examination title and session indicator, plus exam-type and CFA-level chips on desktop.
- Increased the briefing width to 100% of the available student content area up to the 1380px maximum. Desktop horizontal padding is 18px (16px layout padding + 2px inner) and mobile is 12px.
- Consolidated **Exam Conditions** and **CFA Level format** into one neutral card with compact subsection headings and gold information icons. General CFA format text is explicitly labelled "(General)" and is separated from the actual configured examination summary and session panels.
- Rebuilt session information from the loaded mock exam and attempt payloads:
  - Session counts for questions / item sets / case studies.
  - Points or marks per question / item set / case study where available in the payload.
  - Total available marks where available.
  - Session time allocation.
  - Session status and current-session indicator (gold accent on the current panel).
  - Break duration and the existing Session 2 break warning only when a second session exists.
- Compact label-and-value session facts (2×2 on desktop, stacked label/value pairs on mobile) replace the previous bullet lists.
- Added compact Examination Guidance rows for time management, navigation and saving, calculator use and submission, grouped in the same card as the Question Distribution by Volume table on wide screens.
- Preserved all existing Level I, II and III format instruction text and the configured Session 1/2 counts, replacing duplicate warning-coloured cards with white cards and a subtle warning strip only for the actual Session 2 break rule.
- Replaced the separate bottom Begin Exam block with a compact sticky action footer containing the timer note and the existing **Begin Exam** button. The footer is visible within the first viewport at every tested desktop/tablet size and never overlaps the final card at maximum scroll (0px).
- Preserved the existing `Begin Exam` label, start handler (`setShowInstructions(false); window.scrollTo(...)`), timer behaviour and all examination functionality. No acknowledgement checkbox existed previously, so no new validation requirement was introduced.

## Source of the original spacing issue

Inspection of `ExamTake.jsx` before the change showed the instructions screen was an inline `showInstructions` branch with:

- `max-w-3xl` (768px) central column and `py-8 sm:py-12` outer padding.
- A 64px centred icon block plus large `Typography.Title` and subtitle stacked vertically (146px header area).
- Separate large rounded cards for Exam Conditions, level format, each session and the volume table with `space-y-6` (24px) gaps.
- Large vertically stacked session bullet cards rather than label/value rows.
- A separate 52px-tall centred action block after all content, outside the first viewport.

## Before / after measurements

All measurements use the same fixture and viewport sizes. "Instruction content height" is measured from the top of the briefing header to the bottom of the final action/note in the initial page flow. `scrollHeight` is the browser document height, which also includes the minimum viewport-fill area and the site footer.

| Viewport | Content width before → after | Briefing header before → after | Instruction content height before → after | `scrollHeight` before → after | Begin Exam visible at top | Max-scroll footer overlap |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| 1920×1080 | 768px → **1380px** | 146px → **78.2px** (−46%) | 1189.8px → **765.4px** (−35.7%) | 1418px → **1190px** | No → **Yes** | 0px |
| 1440×900 | 768px → **1118px** | 146px → **78.2px** (−46%) | 1189.8px → **786.4px** (−33.9%) | 1418px → **1010px** | No → **Yes** | 0px |
| 1366×768 | 768px → **1044px** | 146px → **78.2px** (−46%) | 1189.8px → **688px** (−42.2%) | 1418px → **920px** | No → **Yes** | 0px |
| 768×1024 | 748px → **748px** | 146px → **78.2px** (−46%) | 1189.8px → **944px** (−20.7%) | 1414px → **1196px** | No → **Yes** | 0px |
| 390×844 | 370px → **370px** | 146px → **89.8px** (−38%) | 1821px → **1598.4px** (−12.2%) | 2029px → **1730px** | No → **Yes** | 0px |

At 1920×1080, 1440×900, 1366×768 and 768×1024 the complete briefing, configured examination, guidance, distribution table and the Begin Exam footer all fit within a single viewport; the remaining document height is the site footer/minimum page fill. On mobile all sections stack without horizontal page overflow and the action footer remains sticky and reachable.

### Compact design measurements

| Element | Result |
| --- | --- |
| Page width | 100% of student content area, max-width 1380px |
| Header | 78.2px desktop, 89.8px mobile; navy gradient, gold accent line, 23px/20px heading |
| Header icon | 38px desktop, 36px mobile |
| Card padding | 12px mobile, 12px 14px desktop |
| Section gaps | 10px |
| Body copy | 14px / 1.5 line-height |
| Section headings | 15.5px semibold/bold |
| Card radius | 10px |
| Session panels | 2 columns on desktop/tablet, stacked on mobile; current panel has gold border/accent |
| Action button | 36px desktop, 40px mobile; navy gradient with gold arrow |
| Footer | Sticky bottom footer, 50px desktop / 62.5px mobile; 0px overlap with final card at max scroll |
| Horizontal overflow | None at any tested viewport |

## Functionality verification

For every tested viewport, using the same fixture:

| Check | Result |
| --- | --- |
| Instructions do not auto-start the exam | Pass — briefing visible and `.exam-toolbar` absent before click |
| Begin Exam click | Pass — briefing removed, exam workspace and sticky toolbar shown with the running timer |
| Session data source | Counts, marks, durations, status and break duration are derived from mock/attempt payloads; no hardcoded six/five values in the component |
| General vs configured format | General CFA format is labelled "(General)"; configured counts/marks/times appear in the session summary and panels |
| Single-session support | Unit-tested: renders one session only, no Session 2 panel, no break chip and no break warning |
| Existing level instructions | Level I, II and III general format text preserved and labelled as general; Level I configured summary preserves total questions, session counts and timing |
| Session 2 warning | Shown only for two-session exams and includes the existing 0% break-expiry rule |
| Footer reachability | Sticky footer visible at top and at maximum scroll; 0px overlap with final content card at max scroll |
| Start behaviour | Existing `setShowInstructions(false)` and `window.scrollTo({ top: 0, behavior: 'smooth' })` handler preserved |
| Backend / API / database | Unchanged |

## Screenshots

Top viewport captures (identical fixture, before vs after):

- `before-1920.png` / `after-1920.png`
- `before-1440.png` / `after-1440.png`
- `before-1366.png` / `after-1366.png`
- `before-768.png` / `after-768.png`
- `before-390.png` / `after-390.png`

Full-page captures for representative sizes:

- `before-full-1440.png` / `after-full-1440.png`
- `before-full-1366.png` / `after-full-1366.png`
- `before-full-390.png` / `after-full-390.png`

Raw metrics: `before-metrics.json`, `after-metrics.json`.

## Code and tests

- New shared component: `apps/web/src/components/exam/ExamInstructions.jsx`
- Data derivations: `apps/web/src/components/exam/examInstructions.js`
- Compact styles: `apps/web/src/components/exam/exam-instructions.css`
- Updated `apps/web/src/pages/ExamTake.jsx` to render the shared briefing from the existing mock instructions gate.
- New regression tests: `apps/web/test/examInstructions.test.mjs` covering counts, marks, statuses, single-session rendering, general-vs-configured copy, compact layout rules and preserved start gate.
- Frontend tests: **117 passed**
- Production build: **passed**
