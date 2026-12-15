# Exam Instructions Visual Refinement

Baseline: commit `52c338e` (previous compact Exam Instructions page).  
After: this commit.

## Scope

Refined the existing compact shared Exam Instructions component without changing the page structure, exam data, start gate, timer, session rules, distribution calculations or API contracts.

## Changes

### Examination Conditions & Format

- Kept the two-column desktop layout and added a subtle vertical divider (`#e2e8f0`, 16px breathing room each side) with a subtle horizontal divider on mobile.
- Replaced the long Exam Conditions paragraph with compact ordered bullet points derived from the existing `course.examConditions` instruction text. For the standard Level III text this produces:
  - Vignette-based multiple-choice item sets.
  - Constructed response (essay) sets.
  - Both use case studies: multiple-choice or constructed-response items.
  - English answers based on the vignette (from the existing general instruction text).
- Conditions text added or edited by an administrator falls back to sentence-based bullet splitting so no instruction text is discarded.
- Added small gold bullets (4.5px dot, 13px text offset = ~8.5px gap, 4px item spacing, 14px / 1.45 line-height).

### General CFA Examination Format

- Added a compact horizontal statistics strip to the right column with label + 21px numerical value, separated by subtle dividers.
- Statistics are level-specific and come from the existing general CFA format information:
  - **Level I:** Sessions `2`, Questions per session `90`, Minutes per session `135`.
  - **Level II:** Sessions `2`, Item sets per session `11`, Questions per item set `4`.
  - **Level III:** Sessions `2`, Total case studies `22`, Points per case study `12`.
- Remaining general information is presented as compact bullets without repeating the numerical values already shown in the strip:
  - **Level I:** multiple-choice format, 90 seconds per question, maximum break time.
  - **Level II:** 22 item sets in total, vignette-based item sets.
  - **Level III:** 11 case studies per session, two unscored case studies, randomly placed curriculum topics.
- The subsection remains clearly labelled **CFA Level X Exam Format (General)** and is separated from **Your Configured Examination**.

### Other refinements

- **Configured examination:** preserved the two-session panel layout, current-session gold border, neutral other-session surface, status pills and real values from the payload. Added tabular numerals to values and made the marks/points row consistent for all levels (showing `—` when unavailable).
- **Break warning:** retained the exact Session 2 break rule and consequence text with a small warning icon, bold label, gold-tinted background and 8px vertical padding.
- **Examination Guidance:** now five scannable items with small icons, short headings and supporting explanations: Time management, Navigation and saving, Answering questions, Calculator usage, Submission instructions. Maintained the responsive two-column arrangement.
- **Question Distribution by Volume:** preserved every row and value; aligned Weight and Estimated values to the right, used a compact uppercase header, subtle row separators and 28px row height (up from 23.5px), and rebalanced the support columns so the table fits without clipping at 1366px and 1440px.
- **Header:** preserved the navy briefing header and all content; height is 75px desktop / 89.8px mobile (down slightly from 78.2px desktop).
- **Sticky footer:** retained the existing timer message and Begin Exam handler; tightened footer padding to 44px desktop while keeping the 36px desktop / 40px mobile button and 10px clearance above the final card at maximum scroll.

## Before / after measurements

Same Chromium browser, same viewport sizes and same read-only fixture: Level III Milven mock with 6 Session 1 / 5 Session 2 case studies, 12 points per case study, 132-minute sessions, 30-minute break, Session 1 in progress.

| Viewport | Document `scrollHeight` before → after | Header height | Top card | Guidance card | Table row height | Footer height | Horizontal overflow | Max-scroll overlap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 1920×1080 | 1190px → **1190px** | 78.2 → **75px** | 189.2 → 198.9px | 215.7 → **242px** | 23.5 → **28px** | 50 → **44px** | None | 0px |
| 1440×900 | 1010px → **1010px** | 78.2 → **75px** | 210.2 → **198.9px** | 215.7 → **242px** | 23.5 → **28px** | 50 → **44px** | None | 0px |
| 1366×768 | 920px → **917px** | 78.2 → **75px** | 210.2 → **198.9px** | 215.7 → **242px** | 23.5 → **28px** | 50 → **44px** | None | 0px |
| 768×1024 | 1196px → **1175px** | 78.2 → **75px** | 252.2 → **219.2px** | 370.7 → **404.4px** | 23.5 → **28px** | 50 → **44px** | None | 0px |
| 390×844 | 1730px → **1697px** | 89.8 → **89.8px** | 430.4 → **402.8px** | 502.5 → **506px** | 23.5 → **28px** | 62.5 → **62.5px** | None | 0px |

Document height is equal to or lower than the previous compact version at every tested viewport.

## Functional verification

- Instructions remain visible before start; the exam toolbar is absent until **Begin Exam** is clicked.
- Clicking **Begin Exam** dismisses the briefing and opens the existing examination workspace and running timer at every tested viewport.
- Sticky footer remains visible; at maximum scroll there is 10px clearance between the final distribution card and the footer (0px overlap).
- Existing Level I, II and III instruction meaning and data are covered by unit tests; single-session behaviour remains from the shared helpers.
- No changes to backend, database, API contracts, timers, session transitions, scoring or question generation.

## Screenshots

Top viewport captures:

- `before-1920.png` / `after-1920.png`
- `before-1440.png` / `after-1440.png`
- `before-1366.png` / `after-1366.png`
- `before-768.png` / `after-768.png`
- `before-390.png` / `after-390.png`

Full-page captures:

- `before-full-1440.png` / `after-full-1440.png`
- `before-full-1366.png` / `after-full-1366.png`
- `before-full-390.png` / `after-full-390.png`

Raw metrics: `before-metrics.json`, `after-metrics.json`.

## Tests and build

- Frontend unit tests: **118 passed**
- Production build: **passed**
- Branch: `main`; deployed via the existing frontend-only CI/CD workflow.
