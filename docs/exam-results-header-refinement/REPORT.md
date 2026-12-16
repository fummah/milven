# Examination Results Header Refinement

Baseline: commit `5ea7e10`.  
After: this refinement commit.

## Summary

Refined only the shared examination results header in `ExamResult.jsx` and its supporting styles in `index.css`.

Preserved:

- Existing Milven navy-to-blue results gradient and navy/purple pending-result gradients.
- Existing typography, score indicator colours, performance messages, trophy/self-marking icons and `12px` card radius.
- Existing navigation behaviour (`navigate(-1)` for Back and existing `Back to Dashboard` action).
- Performance Breakdown, Question Review, AI hints and all backend/scoring/results calculations.

## Changes

- Removed the separate top-level Back button container above the results card.
- Added one compact outlined `Back` button with a Lucide `ArrowLeft` icon (`15px`) inside the same result-summary banner used by both the completed and pending-construction result states.
- Positioned Back on the far left of the summary row, followed by the trophy/document icon, heading, examination summary, circular score indicator and status/pending tag.
- Added 12–14px adjacent spacing:
  - Back button → icon: `12px`
  - Icon → heading/summary block: `12px`
  - Circular score → status tag group: `14px`
  - Mobile stack gap: `12px`; desktop banner gap: `16px`
- Vertically aligned all summary groups with Flexbox centring.
- Reduced results-summary vertical padding from `16px` to `10px`, keeping the existing `96px` minimum height and `74px` circular score indicator.
- Reduced page-level top padding from `20px` desktop / `16px` mobile to `10px` desktop / `8px` mobile.
- Added a compact outlined Back button style: `32px` height, `9px` radius, translucent white outline/background, white text, gold-tinted hover border and gold focus-visible outline.
- Removed the old `ArrowLeftOutlined` icon import.

## Measured results

Measured in Chromium using the existing read-only Level III submitted attempt result fixture (`test3@gmail.com`, 15 answers, 70%).

| Viewport | Banner height before → after | Page top padding | Summary top before → after | Question review top before → after | Horizontal overflow |
| --- | ---: | --- | ---: | ---: | --- |
| 1920×1080 | 106 → **96px** | 20 → **10px** | 164 → **114px** (-50px) | 379 → **319px** (-60px) | None |
| 1440×900 | 106 → **96px** | 20 → **10px** | 164 → **114px** (-50px) | 379 → **319px** (-60px) | None |
| 1366×768 | 106 → **96px** | 20 → **10px** | 164 → **114px** (-50px) | 379 → **319px** (-60px) | None |
| 1024×768 | 106 → **96px** | 20 → **10px** | 164 → **114px** (-50px) | 379 → **319px** (-60px) | None |
| 768×1024 | 106 → **96px** | 20 → **10px** | 200 → **150px** (-50px) | 415 → **355px** (-60px) | None |
| 390×844 | 172 → 212px (responsive wrapping) | 16 → **8px** | 184 → **136px** | 465 → **457px** | None |
| 320×568 | 194 → 212px (responsive wrapping) | 16 → **8px** | 184 → **136px** | 503 → **473px** | None |

Desktop header verification:

- Back button: `76×32px`, inside `.exam-result-summary`, `0` Back buttons outside the banner.
- Back icon class: `lucide lucide-arrow-left`.
- Back button, trophy icon and score circle vertical centre offsets from the banner centre: **0px** each.
- Back/icon/score share the same horizontal row at every desktop width.
- First child of `.exam-result-page` is now the results card itself; the old Back button container is gone.
- Bottom `Back to Dashboard` action remains present.
- Mobile keeps Back in the same wrapping header group as the icon and heading; no horizontal overflow at 390px or 320px.

## Screenshots and metrics

- Top viewport captures: `before-*.png` / `after-*.png` for 1920, 1440, 1366, 1024, 768, 390 and 320.
- Full-page captures: `before-full-1440.png`, `after-full-1440.png`, `before-full-390.png`, `after-full-390.png`.
- Raw metrics: `before-metrics.json`, `after-metrics.json`.

## Verification

- Frontend tests: **137 passed**
- Production build: **passed**
- Deployment uses the existing frontend-only CI/CD workflow.
