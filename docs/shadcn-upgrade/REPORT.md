# Milven shadcn/ui Modernisation Report

Branch: `feature/shadcn-ui-modernisation`

Status: Implemented and tested locally. Not merged or deployed.

## 1. Stack Verified

| Library | Version |
| --- | --- |
| React | 19.3.1 |
| React DOM | 19.3.1 |
| Vite | 6.4.6 |
| React Router DOM | 7.18.7 |
| Ant Design | 5.29.3 |
| Tailwind CSS | 3.4.19 |
| Framer Motion | 11.18.2 |
| Lucide React | 0.525.0 |
| Chart.js / React Chart.js 2 | 4.6.2 / 5.3.1 |
| KaTeX | 0.19.1 |
| PDF.js | 4.10.38 |

No core library downgrade was made.

## 2. shadcn/ui Components Installed

Actual shadcn components added under `apps/web/src/components/ui`:

- Button
- Card
- Badge
- Input
- Skeleton
- Toggle
- Toggle Group
- Tooltip

Supporting dependencies:

- `@radix-ui/react-slot`
- `@radix-ui/react-toggle`
- `@radix-ui/react-toggle-group`
- `@radix-ui/react-tooltip`
- `class-variance-authority`
- `clsx`
- `tailwind-merge`
- `tailwindcss-animate`

Unused generated components and unused Radix dependencies were removed.

## 3. Theme Mapping

`apps/web/tailwind.config.cjs` now maps semantic tokens to Milven's existing values, including:

- `background`
- `foreground`
- `card`
- `popover`
- `primary`
- `secondary`
- `muted`
- `accent`
- `destructive`
- `border`
- `input`
- `ring`
- `sidebar`

The exact existing Milven values remain in use:

- Navy: `#102540`
- Gold: `#d4a72c`
- Blue: `#2563eb`
- Page tint: `#f4f7fb`
- Text: `#142238`
- Muted: `#64748b`
- Border: `#e2e8f0`

No replacement palette, dark mode or generic shadcn blue theme was introduced.

## 4. Integrated Components

Pages now actually render shadcn components:

| Surface | shadcn components used |
| --- | --- |
| Shared page headers | Card, Badge |
| Admin metrics | Card, Skeleton |
| Admin section headers | Shared Milven section presentation |
| Admin chart cards | Card, Skeleton |
| Admin search | Input, Button and Lucide icons |
| Admin user drawer | Card, CardTitle |
| Resource hero | Input, Button, Toggle Group, Toggle Group Item, Tooltip |
| Resource statistics | Card |
| Resource grid cards | Card, Button |
| Resource sidebar | Input, Badge |
| Learning Center cards | Card |
| Student Dashboard header | Card, Badge |
| My Courses header | Card, Badge |
| Public header actions | Button |

Ant Design remains in use for complex tables, selects, TreeSelect, modals, drawers, uploads, date pickers, complex forms, existing file workflows and advanced admin interactions.

## 5. Wieldy Cleanup

Removed `apps/web/src/components/wieldy` entirely:

- WieldyPageTitle
- WieldySectionHeader
- WieldySmartStatsCard
- WieldyChartCard
- WieldySearchInput
- WieldySpinner
- WieldyUserCard
- Wieldy stylesheet and barrel

No Wieldy demo dependencies were present in the final application.

## 6. Visible Presentation Changes

- Admin Dashboard now uses shadcn Card/Badge page hierarchy, refreshed metric cards, section headers and chart cards.
- Admin Candidates and Users now use shadcn search controls and elevated cards.
- Admin user detail drawer uses a shadcn Card profile panel.
- Resource pages now use shadcn Input, Toggle Group and Tooltip for the hero controls.
- Resource stats cards are larger, with stronger hierarchy and hover elevation.
- Resource cards now have larger radii, stronger shadows, improved hover elevation and shadcn View buttons.
- Learning Center category cards now use shadcn Card components.
- Student Dashboard and My Courses use the new shadcn-based page header.
- Public header actions use shadcn Buttons.
- Existing branded landscape covers, navy/gold gradients and resource illustrations are preserved.

## 7. Wieldy vs shadcn Removal Evidence

The previous Wieldy-specific folder no longer exists. Admin pages contain no Wieldy imports. Tests assert that Wieldy code and its demo dependencies are absent.

## 8. Responsive and Functional Checks

Verified locally at 1440px and 390px:

- Public homepage
- Login
- Student Dashboard
- My Courses
- Learning Center
- Milven Notes
- Milven Slides
- Milven Summary Sheets
- Milven Formula Book
- Admin Dashboard
- Admin Candidates
- Admin Users and detail drawer

Checks completed:

- No horizontal overflow on tested desktop and mobile pages.
- Resource pages default to Grid View.
- Table View toggles correctly.
- Notes search returns 18 results for `return`.
- Formula search returns 2 results for `ratio`.
- Slides content search returned 24 results and 575 matches for `bond` in the interactive check.
- Resource search, selected course, filters and view toggle continue to work.
- Slide and PDF preview paths remain unchanged.
- Admin drawer opens with the shadcn Card profile presentation.
- No unexpected application console errors were observed.

Summary Sheets currently shows the local dataset's real empty state because there are no published summary sheets in the local data.

## 9. Automated Tests

- Frontend tests: 50 passed, 0 failed.
- Production build: passed.
- Frontend audit: 0 vulnerabilities.
- Single React installation verified; no duplicate React or Radix trees.
- Backend source and database files: unchanged.

## 10. Bundle Comparison

| Asset | Before | After | Change |
| --- | --- | --- | --- |
| Main JS | 4,135.44 kB | 4,242.04 kB | +106.60 kB (+2.58%) |
| Main JS gzip | 1,204.93 kB | 1,240.78 kB | +35.85 kB (+2.98%) |
| CSS | 158.80 kB | 166.16 kB | +7.36 kB (+4.63%) |
| CSS gzip | 31.03 kB | 32.74 kB | +1.71 kB (+5.51%) |

The increase is from accessible Radix-backed controls and the shadcn component layer. No duplicate chart library, state library, UI framework or unused generated component was added.

## 11. Runtime Performance Smoke Test

Final local production build, Chrome, cache not disabled, JavaScript heap measured after garbage collection:

| Route | Load | DCL | Heap |
| --- | --- | --- | --- |
| Public home | 219 ms | 219 ms | 23.7 MB |
| Student Dashboard | 114 ms | 110 ms | 15.3 MB |
| Learning Center | 633 ms | 633 ms | 12.4 MB |
| Milven Notes | 435 ms | 435 ms | 13.8 MB |
| Admin Dashboard | 173 ms | 167 ms | 14.6 MB |
| Admin Candidates | 556 ms | 555 ms | 17.0 MB |

Route timings vary with local API and asset-cache conditions; no consistent load-time regression or memory leak was observed.

## 12. Accessibility

- Toggle controls use Radix Toggle Group with radio semantics and visible focus states.
- Tooltips are Radix Tooltip primitives with keyboard/focus support.
- Buttons and inputs use shadcn focus-visible ring treatment.
- Resource cards retain keyboard-focusable title and View actions.
- Existing aria labels on resource search, view controls, sidebar search and navigation were preserved.
- Automated axe testing was not available in this environment; keyboard and semantic behaviour was checked manually.

## 13. Files Modified

- `apps/web/components.json`
- `apps/web/jsconfig.json`
- `apps/web/vite.config.js`
- `apps/web/tailwind.config.cjs`
- `apps/web/src/index.css`
- `apps/web/src/lib/utils.js`
- `apps/web/src/components/ui/*` shadcn files
- `apps/web/src/components/ui/MilvenUI.jsx`
- `apps/web/src/components/ui/milven-ui.css`
- `apps/web/src/components/learning-explorer/LearningExplorer.jsx`
- `apps/web/src/components/learning-explorer/LearningResourceCard.jsx`
- `apps/web/src/components/learning-explorer/learning-explorer.css`
- `apps/web/src/components/learning-center/LearningCenter.jsx`
- `apps/web/src/components/learning-center/learning-center.css`
- `apps/web/src/components/resources/StudentResourceSidebar.jsx`
- `apps/web/src/pages/admin/AdminDashboard.jsx`
- `apps/web/src/pages/admin/AdminStudents.jsx`
- `apps/web/src/pages/admin/AdminUsers.jsx`
- `apps/web/src/pages/student/StudentDashboard.jsx`
- `apps/web/src/pages/student/StudentCourses.jsx`
- `apps/web/src/pages/student/StudentModuleNotes.jsx`
- `apps/web/src/pages/student/StudentSlides.jsx`
- `apps/web/src/pages/student/StudentSummarySheets.jsx`
- `apps/web/src/pages/student/StudentFormulaBook.jsx`
- `apps/web/src/App.jsx`
- `apps/web/test/learningCenter.test.mjs`
- `apps/web/test/learningExplorer.test.mjs`
- `apps/web/test/uiModernisation.test.mjs`
- `apps/web/package.json`
- `package-lock.json`
- Deleted `apps/web/src/components/wieldy/*`

## 14. Screenshots

Before: `docs/shadcn-upgrade/before/`  
After: `docs/shadcn-upgrade/after/`

Captured pages include public home, login, Student Dashboard, My Courses, Learning Center, all four learning resource pages, Admin Dashboard, Admin Candidates, Admin Users, admin drawer and mobile views.

## 15. Frontend-Only Deployment

Existing workflow `.github/workflows/deploy.yml` is already frontend-only:

```bash
docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps frontend
```

It does not build the API, restart PostgreSQL or run Prisma migrations.

No deployment has been performed because production approval has not been given.

## 16. Rollback

Frontend-only rollback uses the saved image tag:

```bash
cd /path/to/milven
TAG=$(cat .frontend-rollback-tag)
FRONTEND_IMAGE=$(docker inspect -f '{{.Config.Image}}' milven_frontend)
docker tag "$TAG" "$FRONTEND_IMAGE"
docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate frontend
```

## 17. Remaining Limitations

- The upgrade focused on shared presentation and high-impact student/admin surfaces. Complex Question Bank, examination, MCP, billing and upload workflows continue to use Ant Design by design.
- The full Admin and Student sidebars retain their existing navigation logic and were polished through the shared CSS layer rather than replaced with the shadcn Sidebar primitive, to avoid destabilising the previously fixed collapsed-menu behaviour.
- No automated visual-diff or axe runner was available; screenshots and manual keyboard/responsive checks were used.
- Summary Sheets shows a real empty state because the local dataset contains no published summary sheets.
