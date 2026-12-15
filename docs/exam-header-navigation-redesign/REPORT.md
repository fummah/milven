# Compact Examination Header and Navigation Redesign

Baseline: commit `c11e087` (previous compact exam typography/spacing).  
After: this commit.

Verified with the same Chromium browser, identical exam attempts and viewport sizes before and after. Expired test attempts were prepared through read-only browser response interception; no database records or stored question content were changed.

## Key changes

- Removed the standalone item-set navigation section between the toolbar and the Case Study card (previous “Item Set X of Y”, Previous and Next row). The bottom duplicate pagination row was also removed because the sticky header now keeps navigation permanently available.
- Moved **Previous** and **Next** into the navy examination toolbar with preserved disabled states:
  - Previous disabled on the first item set.
  - Next disabled on the final item set.
- Moved **Item Set X of Y** into the Case Study heading on the right.
- Redesigned the navy header into a compact two-row workstation bar:
  - Row 1: 32px exam icon, 11px status label, existing mode/Test badge, 17–18px title, compact 37.5px timer.
  - Row 2: Item Sets/Questions label, horizontally scrollable numbered navigation pills, answered indicator, calculator, Previous, Next, Submit (shortened to “Submit” on mobile with `aria-label="Submit Exam"`).
- Case Study heading remains a compact 40px navy bar with a 26px number indicator, 15px/600 title on the left and the Item Set indicator on the right. On mobile the non-essential “Answered” pill is hidden to keep the title and item-set indicator visible; answered state remains visible through the green card ring, green headings and question-level Answered tags.
- Removed duplicate page padding for exam-take routes and reduced the gap from the fixed global header to the exam toolbar to **8px**. The Student Portal mobile menu row is suppressed on exam-take routes (the global header menu remains available), keeping the exam header close to the top on mobile.
- Preserved all academic content, answer IDs/order, timers, saving, navigation, calculator, submission, scoring, session transitions and sticky offsets.

## Desktop measurements — 1440×900

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Space above examination header | 40px | **8px** | −80% |
| Total examination header height | 121.8px | **103.5px** | −15% |
| Header rows (top / nav / progress) | 65.8 / 52 / 4px | **52.5 / 48 / 3px** | compact |
| Timer container height | 52px | **37.5px** | −28% |
| Standalone item-set / Prev-Next section | present | **removed** | — |
| Toolbar → Case Study card / content top | 64px | **10px** | −84% |
| Toolbar → first case-study paragraph | 117px | **63px** | −46% |
| Case Study heading height | 40px | **40px** | kept in 40–44px target |
| Case Study heading padding | 6px 16px | **7px 14px** | in 6–8 / 12–16 target |
| Case Study number indicator | 28px | **26px** | in 24–28px target |
| Total space from global header bottom to first case-study paragraph | 278.8px | **174.5px** | −37.4% |
| **Combined space above header + header + pre-content gap/navigation** | **225.8px** | **121.5px** | **−46.2%** |

The combined header and pre-content area meets the requested **45–55% reduction** target on desktop.

## Viewport matrix

| Viewport | Space above header | Header height | Toolbar → first case-study paragraph | Total before first paragraph | Combined pre-content area | Horizontal overflow | Sticky overlap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1440×900 desktop | 40 → **8px** | 121.8 → **103.5px** | 117 → **63px** | 278.8 → **174.5px** (−37.4%) | 225.8 → **121.5px** (−46.2%) | No | 0px |
| 1366×768 laptop | 40 → **8px** | 121.8 → **103.5px** | 117 → **63px** | 278.8 → **174.5px** (−37.4%) | 225.8 → **121.5px** (−46.2%) | No | 0px |
| 768×1024 tablet | 76 → **8px** | 121.8 → **103.5px** | 117 → **63px** | 314.8 → **174.5px** (−44.6%) | 261.8 → **121.5px** (−53.6%) | No | 0px |
| 390×844 mobile | 64 → **8px** | 179.8 → **143.5px** | 113 → **61px** | 356.8 → **212.5px** (−40.4%) | 303.8 → **159.5px** (−47.5%) | No | 0px |

All viewports keep the sticky exam toolbar visible directly below the 64px global header when scrolling.

## Controls verification

| Control | Result |
| --- | --- |
| Previous / Next inside header | Present in `.exam-toolbar-nav`; no copies outside the header |
| Previous on first item set | Disabled |
| Next on final item set | Disabled after navigating to Item Set 20 of 20 |
| Previous / pill navigation | Navigates 20 → 19 and directly back to Item Set 1 of 20 |
| Item Set indicator | Rendered inside the Case Study heading on every item set |
| Timer | Visible compact timer; ticks from 3:00:00 down during navigation |
| Calculator | Present in header; toggles active state and calculator panel |
| Submit Exam | Present and enabled on the active attempt (not clicked, avoiding mutation) |
| Numbered navigation | Horizontally scrollable inside its own nav area when needed |
| Responsive sizes | Prev/Next/Calculator 36px and pills 32px on mobile; 34px controls on desktop |

## Screenshots

### Vignette item-set exam (case study heading + integrated Item Set indicator)
- `before-exam-vignette-1440.png` / `after-exam-vignette-1440.png`
- `before-exam-vignette-1366.png` / `after-exam-vignette-1366.png`
- `before-exam-vignette-768.png` / `after-exam-vignette-768.png`
- `before-exam-vignette-390.png` / `after-exam-vignette-390.png`

### Single-question exam
- `before-exam-single-1440.png` / `after-exam-single-1440.png`
- `before-exam-single-1366.png` / `after-exam-single-1366.png`
- `before-exam-single-768.png` / `after-exam-single-768.png`
- `before-exam-single-390.png` / `after-exam-single-390.png`

Raw measurements: `metrics-before.json` and `metrics-after.json`.

## Verification

- Frontend tests: **109 passed**, including new `examHeaderNavigation.test.mjs` coverage.
- Production build: **passed**.
- Desktop, laptop, tablet and mobile checks: no horizontal page overflow; sticky toolbar remains below the global header; all controls visible and accessible.
- Preceding compact exam typography remains intact: 15px vignette/stem text, 14px options, 38px desktop / 44px mobile option rows, 8px question-to-options and 16px between consecutive questions.
