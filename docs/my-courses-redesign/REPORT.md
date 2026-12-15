# Milven My Courses Page Redesign

Baseline: commit `97bb684` (previous My Courses administrative listing).  
After: this commit.

## Summary

Rebuilt `/student/courses` as a unified academic catalogue and personal learning dashboard:

- Compact navy-and-gold "Your Learning Journey" header replacing the oversized white header.
- Separate Enrolled / Subscribed sections consolidated into one **My Learning** grid.
- Duplicate courses merged by canonical course ID while preserving both enrolment and subscription status.
- Branded, clickable course cards with reusable `MilvenCourseCover` artwork.
- Removed Open buttons, Certificate buttons, progress bars and percentage indicators from this page only.
- Converted "Browse & Subscribe to Other Courses" into **Explore Other Courses** with branded cards, pricing, billing terms and existing Subscribe actions.
- Preserved existing search, checkout/enrolment flows, access filtering, course routes and backend/API behaviour.

## Verified test account

Verified against the existing student account `test3@gmail.com` using local read-only API data (no database records changed):

- Enrolled in **CFA III** with learning status `IN_PROGRESS`.
- Latest course examination achievement: passed (70%), producing the existing distinct `In progress` and `Passed` concepts.
- `/api/billing/subscriptions` returns the same canonical CFA III course through the linked-product fallback, so the old page rendered separate Enrolled and Subscribed rows.

The redesigned page displays **one** My Learning card for `cmlth7223008hm6r9w6zgytyg` with the badges:

- `Enrolled`
- `Subscribed`
- `In progress`
- `Passed`

Explore Other Courses displays the two remaining accessible courses from actual browse data:

- **CFA II** — `Testinf CFA II`, `$800.00`, `One-off`, Subscribe.
- **CFA I** — `Testing CFA`, `$900.00`, `One-off`, Subscribe.

## Key changes

### Header and page structure

- Compact navy gradient header with gold accent line, 44px gold `LineChart` icon, gold `YOUR LEARNING JOURNEY` eyebrow, Source Serif 4 `My Courses` heading and the required supporting description.
- Refined header typography spacing: **6px** eyebrow-to-title gap, **8px** title-to-subtitle gap, title line-height **1.15**, subtitle line-height **1.45**, and modest **16px** desktop / **14px** mobile vertical padding.
- Header height: **112.9px desktop**, **108.3px tablet**, **119.8px mobile** after the spacing refinement.
- Section spacing: 18px from header to My Learning, 24px between My Learning and Explore Other Courses.
- No oversized hero or full-width empty containers.

### Unified My Learning grid

- `buildUnifiedCourses` merges enrolment records keyed by `courseId` with active subscription courses keyed by canonical `id`; different courses with the same name are never merged.
- Enrolment and subscription records are preserved in memory (`isEnrolled`, `isSubscribed`, subscription product/status arrays) without modifying API or database records.
- Status badges use small semantic pills; Passed is tagged as a course examination achievement and never treated as course completion.
- Entire card is a React Router `<Link>` to the existing `/student/learn/:courseId` destination.
- Keyboard-focusable anchor with visible gold 2px focus ring, pointer cursor, subtle hover border/shadow transition and small `ArrowUpRight` icon.
- No Open buttons, Certificate buttons, progress bars, progress percentages or raw `LEVEL1/LEVEL2/LEVEL3` labels are rendered on the page.
- Certificate PDF helper and backend progress tracking are untouched elsewhere in the application.

### Branded course covers

New reusable `MilvenCourseCover` component:

- Uses the existing `/brand/logo-dark.svg` Milven logo.
- Displays the actual course name on the cover.
- 16:9 landscape cover with existing navy gradient, gold accents and lightweight inline SVG illustrations.
- Distinct visual themes without changing the Milven palette:
  - Level I: Foundations — book, fundamentals and rising academic chart.
  - Level II: Valuation — candlestick chart, trend line and valuation lens.
  - Level III: Portfolio Strategy — allocation ring, asset nodes and strategy path.
- No external/AI-generated artwork requests; only the local Milven logo asset is loaded.

### Explore Other Courses

- New section heading and required supporting copy.
- Search field positioned on the right of the heading with Lucide `Search` icon, placeholder `Search courses...`, clear-search control when text is entered, focus ring and full-width mobile layout.
- Existing Enter-to-search server request preserved; clearing restores the full list.
- Branded cover cards display actual title, description, actual formatted price/currency, billing frequency (`One-off`, `Monthly`, `Yearly`) and existing `Subscribe` / `Enroll for Free` action.
- Existing access filtering excludes every accessible canonical course ID, including subscription-only courses, while a different course with the same name and a different ID is not incorrectly excluded.
- Existing `/api/learning/courses/:id/enroll` and `/api/billing/checkout-session` behaviour is preserved unchanged.

### Loading, empty and error states

- Loading uses compact branded skeleton cards rather than an oversized spinner.
- My Learning empty state: compact `LineChart` icon, `Start your learning journey`, supporting message and `Explore Courses` action.
- Search empty state: distinct `No courses match your search` message with clear-search action.
- API errors use separate compact error panels with Retry buttons; loading, genuine empty and error states are visually and semantically distinct.

### Responsive grid and density

- 1 column on mobile; 2 columns ≥640px; 3 columns ≥1280px; 4 columns ≥1760px with max card track width 360px.
- Single course stays in one grid track and aligns left rather than stretching across the page.
- Card radius 12px, body padding 14–15px, card grid gap 18px, metadata/badge gap 6px, body text 14–15px, course title 17.5px.
- Tested card widths: **360px at 1920**, **342px at 1440**, **317px at 1366**, **339px at 768**, **342px mobile single-column**.

## Before / after measurements

Same Chromium browser, same `test3@gmail.com` local data, identical viewport sizes.

| Viewport | Header height before → after | Before layout | After columns / card width | My Learning cards | Explore cards | Horizontal overflow |
| --- | ---: | --- | --- | ---: | ---: | --- |
| 1920×1080 | 122.5 → **112.9px** | White header + 2 list sections | 4 × 360px | 1 | 2 | None |
| 1440×900 | 122.5 → **112.9px** | White header + 2 list sections | 3 × 342px | 1 | 2 | None |
| 1366×768 | 122.5 → **112.9px** | White header + 2 list sections | 3 × 317px | 1 | 2 | None |
| 768×1024 | 115 → **108.3px** | White header + list rows | 2 × 339px | 1 | 2 | None |
| 390×844 | 109 → **119.8px** | Stacked list rows | 1 × 342px | 1 | 2 | None |

Control/content audit before → after:

| Check | Before | After |
| --- | --- | --- |
| Open buttons | 2 | **0** |
| Certificate buttons | 1 | **0** |
| Progress bars / percentages | Present (`0%`) | **None** |
| Raw `LEVEL1/2/3` labels | Present | **None** |
| Duplicate My Learning entries for CFA III | 2 separate sections | **1 unified card** |
| Branded covers / cover logos | 0 | **3 covers with existing Milven logo** |
| Course grid cards | 0 | **3 cards** |

## Interaction verification

| Check | Result |
| --- | --- |
| Clickable learning card | Whole card is an `<a href="/student/learn/cmlth7223008hm6r9w6zgytyg">` |
| Card navigation click | Pathname becomes `/student/learn/cmlth7223008hm6r9w6zgytyg` |
| Focus indicator | Active focus shows solid gold 2px outline (`rgb(201, 162, 39) solid 2px`) with pointer cursor |
| Search placeholder | `Search courses...` |
| Clear control | Appears when text is entered; clears input and restores full list |
| Search submit | Query `Testinf` returns only CFA II; clearing restores CFA II and CFA I |
| Subscribe actions | Two Subscribe buttons rendered for available courses with real prices/frequencies; existing handlers preserved |
| Accessible courses excluded from Explore | CFA III (enrolled + subscribed) not shown as purchasable |
| Data/backend changes | None |

## Screenshots

Top viewport captures:

- `before-1920.png` / `after-1920.png`
- `before-1440.png` / `after-1440.png`
- `before-1366.png` / `after-1366.png`
- `before-768.png` / `after-768.png`
- `before-390.png` / `after-390.png`

Full-page captures:

- `before-full-1440.png` / `after-full-1440.png`
- `before-full-390.png` / `after-full-390.png`

Raw metrics and interaction results: `before-metrics.json`, `after-metrics.json`.

Header-spacing and `LineChart` icon refinement before/after captures and raw metrics: `header-refinement/`.

## Code and verification

Changed files:

- `apps/web/src/components/courses/MilvenCourseCover.jsx`
- `apps/web/src/components/courses/milven-course-cover.css`
- `apps/web/src/components/resources/StudentResourceSidebar.jsx`
- `apps/web/src/lib/studentCourses.js`
- `apps/web/src/pages/Faq.jsx`
- `apps/web/src/pages/student/StudentCourses.jsx`
- `apps/web/src/pages/student/StudentDashboard.jsx`
- `apps/web/src/pages/student/StudentExams.jsx`
- `apps/web/src/pages/student/student-courses.css`
- `apps/web/test/myCoursesRedesign.test.mjs`
- `apps/web/test/studentPortalCompact.test.mjs` (updated My Courses wrapper expectation)

Tests cover:

- Canonical-ID deduplication across enrolled/subscribed records, including multiple subscription products.
- Never merging different courses by matching names.
- Subscription-only courses and available-course filtering.
- Status badge semantics for Enrolled, Subscribed, In progress, Completed and Passed.
- Actual price, currency and billing interval formatting.
- Level theme mapping and Milven cover assets/illustrations.
- Header/section copy, search, empty states, card links, removed controls, preserved checkout/enrolment/search logic and responsive density rules.

- Frontend tests: **127 passed**
- Production build: **passed**
- Deployed through the existing frontend-only CI/CD workflow.
