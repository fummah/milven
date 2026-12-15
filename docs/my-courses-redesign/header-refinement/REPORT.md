# My Courses Header Spacing and Icon Refinement

Baseline: commit `9f4dfef` (completed My Courses redesign).  
After: this refinement commit.

## Summary

- Increased vertical spacing and line-height inside the existing compact navy/gold My Courses hero without changing its palette, gradient, typography families, border radius, card grid or overall structure.
- Replaced every frontend `GraduationCap` usage with `LineChart` from `lucide-react`, including My Courses, learning sidebar, dashboard, exams hero and FAQ course category.
- Preserved all prior My Courses redesign behaviour, including unified My Learning cards, branded covers, whole-card links, search, Subscribe actions and removed Open/Certificate/progress controls.

## Header spacing

CSS in `apps/web/src/pages/student/student-courses.css`:

| Property | Before | After |
| --- | --- | --- |
| Header padding (desktop) | `14px 20px` | `16px 20px` |
| Header min-height (desktop) | `88px` | `96px` |
| Header padding / min-height (≤767px) | `12px 14px` / `84px` | `14px` / `90px` |
| Eyebrow margin-bottom (label → title gap) | `2px` | **`6px`** |
| Title margin-bottom (title → subtitle gap) | `2px` | **`8px`** |
| Title line-height | `1.08` | **`1.15`** |
| Subtitle line-height | `1.45` | **`1.45`** |

Measured in Chromium with the existing `test3@gmail.com` account:

| Viewport | Header height | Padding | Label → title | Title → subtitle | Title line-height | Subtitle line-height | Horizontal overflow |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1920×1080 | 112.9px | 16px 20px | 6px | 8px | 32.2px (1.15) | 19.575px (1.45) | None |
| 1440×900 | 112.9px | 16px 20px | 6px | 8px | 32.2px (1.15) | 19.575px (1.45) | None |
| 1366×768 | 112.9px | 16px 20px | 6px | 8px | 32.2px (1.15) | 19.575px (1.45) | None |
| 768×1024 | 108.3px | 16px 20px | 6px | 8px | 27.6px (1.15) | 19.575px (1.45) | None |
| 390×844 | 119.8px | 14px | 6px | 8px | 26.45px (1.15) | 18.125px (1.45) | None |

All viewports retained the existing navy gradient, 12px radius, gold accent, 1 learning card and 2 explore cards. The rendered header icon class is `lucide-chart-line` (the output of importing `LineChart` from `lucide-react`), and no graduation-cap icon remains in the page.

## Icon replacement

`GraduationCap` → `LineChart`:

- `apps/web/src/pages/student/StudentCourses.jsx`: My Courses header icon and My Learning empty-state icon.
- `apps/web/src/components/resources/StudentResourceSidebar.jsx`: course selector icon.
- `apps/web/src/pages/student/StudentDashboard.jsx`: Exams Completed stat card icon.
- `apps/web/src/pages/student/StudentExams.jsx`: practice exams hero seal icon.
- `apps/web/src/pages/Faq.jsx`: CFA Courses category icon.

Icon sizes, containers, colours and placement are unchanged. `apps/web/test/myCoursesRedesign.test.mjs` scans all files under `apps/web/src` to prevent `GraduationCap` being reintroduced and covers the header spacing rules.

## Screenshots and metrics

- `before-1920.png`, `before-1440.png`, `before-1366.png`, `before-768.png`, `before-390.png` (baseline `9f4dfef`)
- `after-1920.png`, `after-1440.png`, `after-1366.png`, `after-768.png`, `after-390.png`
- `before-full-1440.png`, `after-full-1440.png`
- `before-full-390.png`, `after-full-390.png`
- `before-metrics.json`, `after-metrics.json`

## Verification

- Frontend tests: **127 passed** (`npm test` in `apps/web`)
- Production build: **passed** (`npm run build` in `apps/web`)
- Deployed through the existing frontend-only CI/CD workflow; production returned HTTP 200 and served the updated CSS spacing rules (`6px` eyebrow gap, `8px` title gap, `1.15` title line-height, `16px 20px` header padding).
