# Final Examination Typography and Compact Spacing

Baseline: deployed commit `eb3ee77` (previous compact exam spacing).  
After: this commit.

Verified with the same Chromium browser, identical viewport sizes, same vignette item-set attempt (multi-paragraph case study, exhibit table and four sub-questions) and same single-question attempt. Both captures used the same stored content. Expired test attempts were prepared through read-only browser response interception; no database or stored question content was changed.

## Typography — computed values

| Element | Before | After |
| --- | --- | --- |
| Vignette case study — desktop | 16px / 24px line-height / 400 | **15px / 22.5px (1.5) / 400** |
| Vignette case study — mobile | 15px / 24.375px line-height / 400 | **15px / 22.5px (1.5) / 400** |
| Case-study paragraph bottom margin | 10px | **8px** |
| Case-study headings (`<p><strong>` / headings) | 16px / 700 desktop, 15px / 700 mobile | **15px / 600** |
| Exhibit table/pre content | 14px desktop, 13.125px mobile | **14px both** |
| Exhibit external spacing | 14px above/below | **12px above/below** |
| Vignette question statement | 16px desktop, 15px mobile / 24px line-height / 500 | **15px / 22.5px (1.5) / 500** |
| Single-question statement | 17px desktop, 16px mobile / 500 | **15px / 22.5px (1.5) / 500** |
| Question statement bottom margin | 10px | **8px** |
| Answer text | 15px / 24px line-height | **14px / 21px (1.5) line-height** |
| Radio control diameter | 18px | **16px** |
| Desktop answer row height | 41/41/40px | **38/38/38px** |
| Mobile answer row height | 44px | **44px (touch target preserved)** |

## Spacing — measured at 1440×900

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Case study final paragraph → divider | 10px | **8px** | −20% |
| Divider → first question statement | 14px | **12px** | −14% |
| Question statement → answer group (CSS margin) | 10px | **8px** | −20% |
| Single-question statement → answer option A (measured) | 10px | **8px** | −20% |
| Last answer option → next question statement | 19px | **16px** | −16% |
| Total case-study block height | 401.4px | **363.5px** | −9.4% |
| Total rendered item-set height | 1184.5px | **1083.7px** | −8.5% |
| Vignette exam page scroll height | 1654px | **1547px** | −6.5% |
| Single-question card height | 275px | **245.5px** | −10.7% |
| Single-question page scroll height | 1791px | **1627px** | −9.2% |
| Answer group height (3 single-line options) | 122px | **114px** | −6.6% |
| Exam toolbar height | 127px | **121.8px** | −4.1% |
| Sticky toolbar overlap with global header | 0px | **0px (visible)** | preserved |

## Responsive measurements

| Viewport | Case-study height | Item-set height | Page scroll height | Horizontal overflow |
| --- | ---: | ---: | ---: | --- |
| 1440×900 desktop | 401.4 → **363.5px** | 1184.5 → **1083.7px** | 1654 → **1547px** | No |
| 1366×768 laptop | 426.2 → **363.5px** | 1209.3 → **1083.7px** | 1678 → **1547px** | No |
| 768×1024 tablet | 500.5 → **453.5px** | 1382.9 → **1234.3px** | 1884 → **1730px** | No |
| 390×844 mobile | 846.8 → **813.5px** | 2023.8 → **1908.5px** | 2572 → **2450px** | No |

Mobile toolbar: **185.8px → 179.8px**, sticky below the 64px global header with **0px overlap**.

## Other examination interfaces

| Surface | Before → after |
| --- | --- |
| Exam result page scroll height (1440) | 5987px → **5688px** |
| Exam result page scroll height (390) | 8078px → **7848px** |
| First result review card height (1440) | 961.6px → **912.5px** |
| Result stem → answer box (1440 / 390) | 16.3 → **13.5px** / 10 → **8px** |
| My Mistakes page scroll height (1440 / 390) | 2403 → **2346px** / 3662 → **3574px** |
| Mistakes quick-practice option group (1440 / 390) | 170 → **147px** / 230 → **206px** |
| Mistakes quick-practice rows (1440) | 41/65/64 → **38/55/54px** |
| Revision expanded answer group (1440 / 390) | 122 → **114px** / 302 → **227px** |
| Revision expanded rows (1440) | 41/41/40 → **38/38/38px** |

## Screenshots

### Vignette / case-study item set
- `before-exam-vignette-top-1440.png` / `after-exam-vignette-top-1440.png`
- `before-exam-vignette-questions-1440.png` / `after-exam-vignette-questions-1440.png`
- `before-exam-vignette-top-390.png` / `after-exam-vignette-top-390.png`
- `before-exam-vignette-questions-390.png` / `after-exam-vignette-questions-390.png`

### Single-question exam
- `before-exam-single-questions-1440.png` / `after-exam-single-questions-1440.png`
- `before-exam-single-questions-390.png` / `after-exam-single-questions-390.png`

### Exam result review
- `before-exam-result-1440.png` / `after-exam-result-1440.png`
- `before-exam-result-390.png` / `after-exam-result-390.png`

### My Mistakes quick-practice modal
- `before-mistakes-modal-1440.png` / `after-mistakes-modal-1440.png`
- `before-mistakes-modal-390.png` / `after-mistakes-modal-390.png`

### Revision List expanded review
- `before-revision-expanded-1440.png` / `after-revision-expanded-1440.png`
- `before-revision-expanded-390.png` / `after-revision-expanded-390.png`

Raw measurements: `metrics-before.json`, `metrics-after.json`.

## Implementation

- Centralised typography and spacing in `apps/web/src/components/exam/exam-spacing.css`:
  - 15px / 1.5 case-study typography, 8px paragraph gaps, 15px/600 headings, 14px/1.5 exhibits with 12px spacing.
  - 15px / 500 question stems with 8px bottom margins.
  - 8px case-to-divider, 12px divider-to-question, 16px between consecutive questions.
  - 12px/10px/9px compact review containers, 8px answer-box spacing, compact result additional-info gaps.
- Updated `CompactAnswerGroup.jsx` / `CompactAnswerReview` to 14px / 1.5 answer text, 16px radios, 8px gaps, 5–6px vertical padding, 38px desktop minimum rows and 44px mobile touch targets, with wrapped text aligned under the answer text.
- Removed conflicting oversized typography utilities from vignette case studies and question stems in `ExamTake.jsx`; updated `ExamResult.jsx`, `StudentMistakes.jsx` and `StudentRevision.jsx` to use the shared rules.
- Sticky exam toolbar remains offset by `--milven-global-header-height: 64px`, was tightened to 121.8px desktop / 179.8px mobile, and question navigation now scrolls below the toolbar instead of underneath it.
- No question content, answer IDs/order, vignettes, timers, save/submit behavior, scoring, session transitions, KaTeX rendering, backend or database changes.

## Verification

- Frontend tests: **102 passed**
- Production build: **passed**
- Desktop, laptop, tablet and mobile checks: no horizontal overflow; sticky toolbar visible below the header.
