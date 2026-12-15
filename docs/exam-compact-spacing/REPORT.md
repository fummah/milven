# Exam Vertical Spacing Reduction

## Before and after

Measured in the same Chromium browser at identical viewport sizes, on the same item-set and single-question attempts. The vignette item set used for comparison contains a multi-paragraph case study, an exhibit (`pre` table), and four sub-questions; all six case-study/exhibit paragraphs were rendered in both captures.

### Desktop — 1440×900

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Final case-study paragraph → horizontal divider | 24px | 10px | −58% |
| Divider → first question statement | 64.8px | 14px | −78% |
| Question statement → answer option A | 24px | 10px | −58% |
| Final answer option of question i) → statement of question ii) | 65.8px | 19px | −71% |
| Case-study paragraph → paragraph | 24–56px | 10px | −58% to −82% |
| Exhibit (`pre` table) external spacing | browser defaults + extra breaks | 14px above / 14px below | normalized |
| Rendered case-study block height | 784px | 401.4px | −49% |
| Total rendered item-set height | 1983.2px | 1184.5px | −40% |
| Exam page scroll height | 2536px | 1654px | −35% |
| Single-question card height (answer group) | 360px | 275px | −24% |
| Single-question page scroll height | 2417px | 1791px | −26% |
| Single-question last option → next question card | 44px card gap | 19px | −57% |
| Answer option row height (desktop single-line) | 44px | 40–41px | compact |
| Answer group height (3 options) | 132px | 122px | −8% |
| Exam toolbar height | 163px | 127px | −22% |
| Toolbar overlap with fixed global header when sticky | 64px hidden | 0px, fully visible | fixed |

### Mobile — 390×844

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Final case-study paragraph → horizontal divider | 24px | 10px | −58% |
| Divider → first question statement | 64.8px | 14px | −78% |
| Question statement → answer option A | 24px | 10px | −58% |
| Final answer option → next question statement | 65.8px | 19px | −71% |
| Total rendered item-set height | 2651.2px | 2023.8px | −24% |
| Exam page scroll height | 3293px | 2572px | −22% |
| Single-question page scroll height | 3184px | 2464px | −23% |
| Answer option row height (mobile touch target) | 44px | 44px | preserved |
| Exam toolbar height | 223.8px | 185.8px | −17% |
| Toolbar overlap with fixed global header when sticky | 64px hidden | 0px, fully visible | fixed |

### Viewport matrix

| Viewport | Item-set height (before → after) | Page scroll height (before → after) | Horizontal overflow | Sticky toolbar visible |
| --- | --- | --- | --- | --- |
| 1440×900 desktop | 1983.2px → 1184.5px | 2536px → 1654px | No | Yes |
| 1366×768 laptop | 1983.2px → 1209.3px | 2536px → 1678px | No | Yes |
| 768×1024 tablet | 2195.2px → 1382.9px | 2780px → 1884px | No | Yes |
| 390×844 mobile | 2651.2px → 2023.8px | 3293px → 2572px | No | Yes |
| 320×568 small mobile | after: 2687.1px | after: 3423px | No | Yes |

Additional review surfaces:

- **Exam result review** scroll height: 6743px → 5987px desktop; 8869px → 8078px mobile. First question review card: 1083.3px → 961.6px desktop; 1433.3px → 1297.9px mobile. Question stem → answer box: 26px → 16.3px desktop; 16px → 10px mobile.
- **My Mistakes** page scroll height: 2538px → 2403px desktop; 3790px → 3662px mobile.
- **Revision List** expanded answer group: 132px → 122px desktop; 44px answer rows → 40–41px desktop; 44px mobile targets preserved.

## Screenshots

### Vignette / case-study item set
- `before-exam-vignette-top-1440.png` / `after-exam-vignette-top-1440.png`
- `before-exam-vignette-questions-1440.png` / `after-exam-vignette-questions-1440.png`
- `before-exam-vignette-top-390.png` / `after-exam-vignette-top-390.png`
- `before-exam-vignette-questions-390.png` / `after-exam-vignette-questions-390.png`

### Standard single-question exam
- `before-exam-single-questions-1440.png` / `after-exam-single-questions-1440.png`
- `before-exam-single-questions-390.png` / `after-exam-single-questions-390.png`

### Result review
- `before-exam-result-1440.png` / `after-exam-result-1440.png`
- `before-exam-result-390.png` / `after-exam-result-390.png`

### My Mistakes quick-practice modal
- `before-mistakes-modal-1440.png` / `after-mistakes-modal-1440.png`
- `before-mistakes-modal-390.png` / `after-mistakes-modal-390.png`

### Revision List expanded review
- `before-revision-expanded-1440.png` / `after-revision-expanded-1440.png`
- `before-revision-expanded-390.png` / `after-revision-expanded-390.png`

Raw measurements are stored in `metrics-before.json` and `metrics-after.json`.

## Implementation

- Added `apps/web/src/components/exam/exam-spacing.css` as the single source of truth for examination spacing variables and scoped `.exam-*` classes.
- Fixed the actual causes of the extra vertical space:
  - Fixed default `<p>` margins (`1em` top and bottom) and redundant `<br>` line boxes between HTML blocks in case studies by scoped `.exam-rich-text` rules.
  - Removed the always-rendered empty answer-status wrapper that added an extra margin before each vignette sub-question; status tags are now inline and conditional.
  - Removed stacked `p-6` / `pt-6` / `py-6` / `mt-6` / `mb-6` paddings and margins around case studies, dividers, question statements and consecutive questions.
  - Replaced the old stacked `Space` gap plus per-card `mb-6` with one shared `.exam-paper` gap.
  - Applied shared rich-text, card, answer-group and review spacing to active exams (practice, mock, Milven mock, constructed response) and review pages (results, My Mistakes, Revision List).
- Refined `CompactAnswerGroup` / `CompactAnswerReview`:
  - 12px horizontal padding, 6px mobile / 8px desktop vertical padding, 8px gaps.
  - 44px minimum touch target on mobile; 40–44px single-line rows on desktop.
  - Separate radio / option-letter / answer-text columns so wrapped long answers align with the answer text.
  - Entire row remains clickable with native radio semantics, focus ring, selected state and exact option IDs.
- Fixed the sticky examination toolbar by offsetting it with `--milven-global-header-height: 64px`, and compacted its top/nav/timer/control padding without removing any controls.
- No question content, answer text, option order, IDs, vignette relationships, timers, save/submit logic, scoring, access rules or KaTeX rendering were changed.

## Verification

- Frontend tests: **101 passed** (including new `examSpacing.test.mjs`).
- Production build: **passed**.
- Viewports checked: 1440×900, 1366×768, 768×1024, 390×844 and 320×568; no horizontal overflow; sticky toolbar visible below the global header at every size.
- Browser-level verification of the expired test attempt used read-only response interception so no database record was changed.
