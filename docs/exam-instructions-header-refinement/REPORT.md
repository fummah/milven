# Exam Instructions Header Refinement

Baseline: commit `37119cb`.  
After: this refinement commit.

## Summary

Refined only the shared `.exam-briefing-header` used by all examination instruction screens.

Preserved:

- Navy gradient header background and gold accent line.
- Existing colours, typography families, font sizes, icon and border radius (`10px`).
- Horizontal layout and alignment.
- Existing document icon and file-text icon styling.
- Mock Examination / Milven Mock and CFA Level badges.
- Existing mobile behaviour where the right-side badges are hidden below `640px`.
- All other briefing sections, start gate, timer, answer saving, navigation, submission and calculator functionality.

## Changes

`apps/web/src/components/exam/exam-instructions.css`:

- Header vertical padding increased from `7px` to `16px` top and bottom (`16px` shorthand desktop; `16px 11px` mobile).
- `Exam Instructions` title margins changed from `1px 0 2px` to `4px 0 6px`, producing:
  - `4px` between `EXAMINATION BRIEFING` and `Exam Instructions`.
  - `6px` between `Exam Instructions` and the examination session title.
- Existing comfortable line heights retained:
  - Eyebrow: `1.1`
  - Title: `1.1`
  - Subtitle: `1.35` desktop / `1.3` mobile
- Added `align-items: center` to `.exam-briefing-header-meta` so the right-side badge group is explicitly vertically centred, matching the centred document icon.

## Measured results

Measured in Chromium using the existing read-only level III mock fixture at `1440x900`, `1366x768`, `768x1024`, `390x844` and `1920x1080`.

| Viewport | Header height before → after | Increase | Padding | Eyebrow → title | Title → subtitle | Icon centre offset | Badge centre offset | Horizontal overflow |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1920×1080 | 75 → **99.2px** | +24.2px | 16px | 4px | 6px | 0px | 0px | None |
| 1440×900 | 75 → **99.2px** | +24.2px | 16px | 4px | 6px | 0px | 0px | None |
| 1366×768 | 75 → **99.2px** | +24.2px | 16px | 4px | 6px | 0px | 0px | None |
| 768×1024 | 75 → **99.2px** | +24.2px | 16px | 4px | 6px | 0px | 0px | None |
| 390×844 | 89.8 → **112.8px** | +23.0px | 16px 11px | 4px | 6px | 0px | Hidden by existing mobile rule | None |

The requested `16px` vertical padding and `4px`/`6px` text gaps add about **23–24px** overall while keeping the desktop header compact at under `100px`. Line heights are unchanged to avoid compressing text.

## Functional verification

- Document icon stays vertically centred (`0px` offset from header centre) at every tested viewport.
- Both right-side badges stay vertically centred (`0px` offset) on desktop.
- Header colours, `10px` radius, gradient and horizontal alignment are unchanged.
- `Begin Exam` is visible before starting; clicking it still opens the examination workspace and toolbar at every tested viewport.
- No horizontal overflow at any tested viewport.
- No changes to briefing cards, footer, timer behaviour, answer handling or calculator.

## Screenshots and metrics

- `before-1920.png` / `after-1920.png`
- `before-1440.png` / `after-1440.png`
- `before-1366.png` / `after-1366.png`
- `before-768.png` / `after-768.png`
- `before-390.png` / `after-390.png`
- Full-page captures: `before-full-*.png` / `after-full-*.png`
- Raw metrics: `before-metrics.json`, `after-metrics.json` (`headerDetails` in `after-metrics.json` records computed gaps, line heights, padding and centring offsets)

## Verification

- Frontend tests: **136 passed**
- Production build: **passed**
- Deployment uses the existing frontend-only CI/CD workflow.
