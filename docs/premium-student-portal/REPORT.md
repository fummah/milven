# Milven Finance School — Premium Student Portal & My Courses Redesign

Baseline: `518dd8f` (premium student portal redesign starts from the deployed UI).
After: this change set.

## Summary

- Replaced the plain white Student Portal sidebar with a deep navy gradient sidebar, gold decorative curves, white/muted navigation typography and gold active accents.
- Added the branded Student Portal identity card with gold-outlined `BookOpen` icon, institutional architecture illustration, gold curve and existing collapse/expand controls.
- Mapped every student navigation item and submenu to Lucide finance/academic icons; submenu icons are now visible in desktop navigation, collapsed floating submenus and the mobile drawer.
- Removed the global header `Continue Learning` controls while preserving all other global navigation, account, mobile app and responsive header behaviour.
- Rebuilt `/student/courses` with a compact navy-and-gold hero, architectural/laurel illustration, wide featured learning card and responsive Explore Other Courses catalogue.
- Featured and catalogue cards display actual Modules and Volumes counts from existing academic hierarchy endpoints; no values are hardcoded.
- Reworked the reusable `MilvenCourseCover` with richer Level I/II/III financial illustrations while retaining the local Milven logo, navy/gold palette and lightweight inline SVG artwork.
- Updated typography roles: Inter for interface/body/navigation, Plus Jakarta Sans for interface and course headings, Source Serif 4 for major hero headings and branded covers.
- Replaced the ruled-grid application background with a clean subtle blue-grey gradient.
- No backend, database, Prisma, API, enrolment, subscription, payment, examination or authorization changes were made.

## API count limitation and data source

The existing `/api/learning/me/courses` and `/api/learning/courses/browse` responses do not include module or volume counts. To avoid hardcoding or changing the backend, the frontend reads actual counts from the existing public hierarchy endpoints per canonical course:

- `GET /api/learning/volumes/public?courseId=<courseId>` → number of linked course volumes.
- `GET /api/learning/modules/public?courseId=<courseId>` → number of course learning modules.

Results are deduplicated and cached per course ID. Failed lookups return `null` and display an unavailable placeholder instead of a fabricated count. No backend modification was required.

Verified against the existing local `test3@gmail.com` data:

| Course | Modules | Volumes |
| --- | ---: | ---: |
| CFA III (featured / My Learning) | 40 | 8 |
| CFA II (Explore Other Courses) | 46 | 10 |
| CFA I (Explore Other Courses) | 93 | 10 |

## Student Portal sidebar

- Expanded width `260px`; collapsed width `68px`.
- Main rows `42px`; submenu rows `34px`.
- Navigation text `14px`; submenu text `13.5px`; icons `18px` main / `17px` submenu.
- Active item uses a rounded translucent highlight and a `3px` gold left accent (`#e2b13c`).
- Subtle separators divide the navigation groups.
- Identity card includes `Student Portal`, `Milven Finance School`, gold-outlined `BookOpen`, architectural SVG and gold curve.
- Collapsed state keeps the identity mark and an accessible expand control.
- Mobile drawer uses the same dark navy surface, identity card and menu icon treatment with a dedicated close control.

### Icon mapping

| Item | Icon |
| --- | --- |
| Dashboard | `LayoutDashboard` |
| My Courses | `LibraryBig` |
| Learning | `BookOpen` |
| Learning Center | `BookOpenText` |
| Milven Notes | `NotebookText` |
| Milven Summary | `FileText` |
| Milven Formula Book | `Calculator` |
| Milven Slides | `Presentation` |
| Exams & Practice | `ClipboardPenLine` |
| Practice Questions | `ListChecks` |
| Mock Exam | `ClipboardCheck` |
| Milven Mock Exams | `Files` |
| My Mistakes | `CircleAlert` |
| Revision List | `ListTodo` |
| Performance | `ChartNoAxesCombined` |
| Account & Billing | `Wallet` |
| Profile (`/student/account`) | `UserRound` |
| Subscriptions (`/student/billing`) | `CreditCard` |
| Invoices (`/student/invoices`) | `Receipt` |

All existing routes and destinations are preserved. The admin shell brand mark was also changed from `IconSchool` to the finance/institution-appropriate `IconBuildingBank`; no `GraduationCap` usage exists in `apps/web/src`.

## Global header

- Removed the desktop and mobile-drawer `Continue Learning` controls and unused course-progress fetch state from `App.jsx`.
- Preserved Milven logo, My Home, CFA dropdown, Explore Courses, Claim Your Certificates, Find Jobs & Careers, Get Mobile App, Account menu, account dropdown, mobile controls and responsive breakpoints.
- Removed the `.milven-continue-learning` CSS rules.

## My Courses page

### Hero

- Height `132px` desktop (`127.2px` rendered mobile), within the requested compact range.
- Gold-outlined `BookOpen` icon, `YOUR LEARNING JOURNEY` eyebrow, `My Courses` Source Serif 4 title and exact supporting description.
- Right-side local inline SVG artwork: classical financial institution facade, financial ledger card, laurel branches, layered navy shapes and gold sweeping curves.
- Mobile reduces artwork opacity to `0.45` and preserves text readability.

### My Learning featured card

- Entire card is an accessible `<Link>` to `/student/learn/:courseId` with visible gold focus outline and pointer cursor.
- Horizontal desktop card: cover `41%` / info `59%`, rendered height `224px`.
- Mobile stacks cover above information; Modules and Volumes remain side by side.
- Displays actual course title, description, Modules count and Volumes count only.
- No Continue Learning, Open Course, Certificate buttons, progress bars, percentages, lesson counts or completion summaries.

### Explore Other Courses

- Exact supporting description: “Take the next step in your professional development with Milven's academic courses.”
- Search remains right-aligned on desktop, full-width on mobile, with Enter-to-search and clear-search restoration.
- Responsive grid: 1 column base, 2 columns ≥640px, 3 columns ≥1280px, 4 columns ≥1760px.
- Catalogue cards show branded cover, actual title, actual Modules and Volumes counts, actual price/currency and billing interval, and the existing Subscribe / Enroll for Free action.
- Existing enrolment, Stripe checkout and pending-course return flows are unchanged.

### Reusable frontend components

- `MilvenStudentSidebar`
- `MilvenSidebarIdentityCard`
- `MilvenNavigationItem`
- `MilvenPageHero`
- `MilvenCourseCover`
- `MilvenFeaturedCourseCard`
- `MilvenCatalogueCourseCard`
- `MilvenAcademicMetric`

## Before / after measurements

Same Chromium browser, same local `test3@gmail.com` data and viewport sizes.

| Viewport | Sidebar before → after | Hero before → after | Featured card before → after | Catalogue columns before → after | Horizontal overflow |
| --- | --- | --- | --- | --- | --- |
| 1920×1080 | 256 → **260px** | 112.9 → **132px** | 300.5 → **224px** | 4 → 4 | None |
| 1440×900 | 256 → **260px** | 112.9 → **132px** | 282 → **224px** | 3 → 3 | None |
| 1366×768 | 256 → **260px** | 112.9 → **132px** | 294.9 → **224px** | 3 → 3 | None |
| 1024×768 | 256 → **260px** | 108.3 → **132px** | 294 → **224px** | 2 → 2 | None |
| 768×1024 | drawer → **drawer** | 108.3 → **132px** | 305.3 → **224px** | 2 → 2 | None |
| 390×844 | drawer → **drawer** | 119.8 → **127.2px** | 280.1 → **340.5px** (stacked) | 1 → 1 | None |
| 360×800 | drawer → **drawer** | 119.8 → **127.2px** | 290.1 → **323.6px** (stacked) | 1 → 1 | None |

The My Courses page scroll height reduced from `1095px` to `1032px` at 1440×900 despite the richer artwork and added academic metrics.

## Interaction verification

Verified live in Chromium at `http://localhost:5173` against the local API:

- Sidebar collapses to `68px` and expands back to `260px`; collapsed mark remains visible and toggle label changes to `Expand sidebar`.
- Collapsed Learning floating submenu opens at the sidebar edge with dark navy surface, all 5 links and visible Lucide icons.
- Expanded Learning, Exams & Practice and Account & Billing submenus render visible icons for every child.
- Routes verified from rendered links: `/student/account` (Profile), `/student/billing` (Subscriptions), `/student/invoices` (Invoices), plus all existing learning, exam, performance and course routes.
- Search for `Testinf` filters to `CFA II`; clear restores `CFA II` and `CFA I`.
- Clicking the featured card navigates to `/student/learn/cmlth7223008hm6r9w6zgytyg`.
- Mobile 390px drawer opens with dark navy surface, identity card, close button and expandable Learning icons; no horizontal overflow.
- No Continue Learning buttons, Open buttons, Certificate buttons, progress bars, raw `LEVEL1/2/3` labels or `GraduationCap` icons are rendered on My Courses.
- The only observed console warning was the pre-existing local `/api/settings` 403 network response, unrelated to the redesigned UI.

## Tests and build

- Frontend tests: **198 passed** (`npm test` in `apps/web`).
- Server tests: **153 passed, 8 skipped, 0 failed** (`npm test` in `apps/server`).
- Production build: **passed** (`npm run build` in `apps/web`).
- Existing mock exam compact spacing remains scoped separately; My Courses padding mode applies only to `/student/courses`.

## Screenshots

Before:

- `before/before-1920x1080.png`
- `before/before-1440x900.png`
- `before/before-1366x768.png`
- `before/before-1024x768.png`
- `before/before-768x1024.png`
- `before/before-390x844.png`
- `before/before-360x800.png`
- `before/before-full-1440x900.png`
- `before/before-full-390x844.png`
- `before/before-drawer-390x844.png`

After:

- `after/after-1920x1080.png`
- `after/after-1440x900.png`
- `after/after-1366x768.png`
- `after/after-1024x768.png`
- `after/after-768x1024.png`
- `after/after-390x844.png`
- `after/after-360x800.png`
- `after/after-full-1440x900.png`
- `after/after-full-390x844.png`
- `after/after-drawer-390x844.png`

Sidebar/submenu verification captures and raw results:

- `verification/expanded-submenus-1440.png`
- `verification/collapsed-1440.png`
- `verification/collapsed-learning-popup-1440.png`
- `verification/mobile-drawer-learning-390.png`
- `verification/verification.json`
- `before/before-metrics.json`, `after/after-metrics.json`

Reproduction scripts: `capture.mjs`, `verify.mjs`.
