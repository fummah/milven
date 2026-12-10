# Milven Frontend Modernisation — Report

Date: 2026-12-10
Scope: frontend-only enhancement of the existing React 19 + Vite + React Router application.
Baseline: `0c8e6d4` (the previously deployed build used for the before screenshots).

This was a selective, reference-led modernisation. It does **not** migrate the app to Next.js, does not change the Tailwind major version, and does not change backend, database, API contracts, auth rules, exam scoring, answer persistence or payment flows.

---

## 1. Existing dependency audit

### Already present and actively used

| Area | Dependency | Version | Notes |
| --- | --- | --- | --- |
| Runtime | `react` / `react-dom` | 19.3.1 | Root override pins React 19.3.1 |
| Build | `vite` | 6.4.6 | Existing Vite build retained |
| Routing | `react-router-dom` | 7.18.7 | `BrowserRouter` retained |
| UI | `antd` | 5.29.3 | Existing Ant Design components retained |
| Styling | `tailwindcss` | 3.4.19 | **Not migrated to v4** |
| Styling | `tailwindcss-animate` | 1.0.7 | Existing animation plugin |
| shadcn helpers | `class-variance-authority` | 0.7.1 | Existing |
| shadcn helpers | `clsx` / `tailwind-merge` | 2.1.1 / 3.7.1 | Existing |
| Icons | `lucide-react` | 0.525.0 | Primary icon library |
| Radix | select / toggle / toggle-group / tooltip / collapsible / slot | 1.x–2.x | Existing shadcn primitives |
| Charts | `chart.js` / `react-chartjs-2` | 4.5.1 / 5.3.1 | Existing charts retained |
| Other | axios, dayjs, framer-motion, katex, pdfjs-dist, jspdf | existing | Specialist integrations preserved |

### Existing shadcn/ui components

`button`, `badge`, `alert`, `input`, `card`, `select`, `toggle`, `toggle-group`, `tooltip`, `collapsible`, `skeleton`, plus the Milven wrappers in `MilvenUI.jsx`.

### Not installed before this work

`@tanstack/react-table`, `react-hook-form`, `@hookform/resolvers`, `zod`, `cmdk`, `react-day-picker`, `date-fns`, `apexcharts`, `react-apexcharts`, `sonner`, `nprogress`, and the additional Radix popover/dropdown/checkbox/label primitives.

### Deliberately not installed

| Dependency | Reason |
| --- | --- |
| `next`, `next/font`, `nextjs-toploader`, `next-themes` | Prohibited; app must stay React + Vite |
| `tw-animate-css` | Tailwind 4-oriented; this app is on Tailwind 3.4.19 |
| `@tabler/icons-react` | Lucide already provides every icon used |
| Bootstrap / another full UI framework | Prohibited and unnecessary |
| Tailwind 4 migration | Not approved; compatibility risk |

---

## 2. Installed libraries and versions

All were installed into the existing npm workspace with no `--force` and no `--legacy-peer-deps`:

| Library | Version | Why |
| --- | --- | --- |
| `@tanstack/react-table` | ^8.21.3 | Professional DataTable |
| `react-hook-form` | ^7.54.2 | Form state and validation |
| `@hookform/resolvers` | ^3.10.0 | Zod resolver |
| `zod` | ^3.24.1 | Frontend-only schema validation |
| `cmdk` | ^1.1.1 | Searchable selection |
| `react-day-picker` | ^9.5.1 | Date controls |
| `date-fns` | ^4.1.0 | Date parsing/formatting |
| `apexcharts` | ^4.5.0 | Analytics visualisations |
| `react-apexcharts` | ^1.7.0 | React wrapper |
| `sonner` | ^2.0.1 | Unified toast notifications |
| `nprogress` | ^0.2.0 | Route loading bar |
| `@radix-ui/react-popover` | ^1.1.15 | Searchable select/date picker surface |
| `@radix-ui/react-dropdown-menu` | ^2.1.16 | Column visibility menu |
| `@radix-ui/react-checkbox` | ^1.3.3 | Row selection |
| `@radix-ui/react-label` | ^2.1.7 | Accessible form labels |

### Licensing

`apexcharts` and `react-apexcharts` are MIT-licensed and suitable for commercial use. No paid chart licence is required.

---

## 3. Compatibility verification

- React 19.3.1: every selected version supports React 19 (TanStack Table v8, React Hook Form 7, cmdk 1.x, react-day-picker 9, sonner 2, react-apexcharts 1.7).
- Vite 6.4.6: all libraries are ESM-friendly and build with the existing Vite config.
- Node 22.17.1: satisfies the repo’s `>=22` engine.
- `npm install` completed without peer-dependency overrides.
- `npm ls --depth=0 -w @mutingwende/web` shows the new packages installed.
- Production build completed successfully after the changes.
- No Next.js-only dependency or API was introduced.

---

## 4. Modified and added components

### New shared components

| File | Purpose |
| --- | --- |
| `src/components/ui/data-table.jsx` | TanStack DataTable: sorting, server/client pagination, search, column visibility, row selection, loading, empty/error states, sticky header, toolbar |
| `src/components/ui/searchable-select.jsx` | cmdk + Radix searchable single/multi select with keyboard navigation, clear, loading and empty states |
| `src/components/ui/date-picker.jsx` | react-day-picker + date-fns date control |
| `src/components/ui/milven-chart.jsx` | Lazy ApexCharts wrapper with Milven palette and `Sparkline` |
| `src/components/ui/stat-card.jsx` | Reusable modern KPI card with icon tone, progress and action |
| `src/components/ui/form.jsx` | React Hook Form + shadcn-style field/label/control/message primitives |
| `src/components/ui/popover.jsx` | Radix popover |
| `src/components/ui/dropdown-menu.jsx` | Radix dropdown menu + checkbox items |
| `src/components/ui/checkbox.jsx` | Radix checkbox |
| `src/components/ui/label.jsx` | Radix label |
| `src/components/ui/toaster.jsx` | Sonner Toaster with Milven styling |
| `src/components/NavProgress.jsx` | NProgress tied to React Router location changes |

### Modified

| File | Change |
| --- | --- |
| `src/main.jsx` | Mounts `NavProgress` and `Toaster` inside `BrowserRouter` |
| `src/App.jsx` | Route-level lazy loading for Admin Questions, Student Dashboard and Student Exams; `Suspense` fallback |
| `src/index.css` | NProgress Milven colours, Sonner/day-picker/Apex polish, global style safeguards |
| `src/pages/student/StudentDashboard.jsx` | Modern KPI cards, Apex performance trend, modern topic/quick-access cards, Sonner notifications |
| `src/pages/student/StudentExams.jsx` | Apex score-trend and status charts, date filter, RHF + Zod quick-practice form with cmdk selects, Sonner notifications |
| `src/pages/admin/AdminQuestions.jsx` | TanStack DataTable with toolbar, search, column visibility, row selection, CSV export, sticky header; Sonner notifications |
| `src/pages/student/premium-practice-questions.css` | Date filter styling; existing premium practice design preserved |
| `apps/web/package.json`, `package-lock.json` | Approved dependencies |
| `apps/web/test/frontendModernisation.test.mjs` | Regression coverage for active library usage |

---

## 5. Before-and-after screenshots

All screenshots are in `docs/frontend-modernisation/`.

### Student Dashboard

| Before (`0c8e6d4`) | After |
| --- | --- |
| `before-student-dashboard-1440.png` | `after-student-dashboard-1440.png` |
| — | `after-student-dashboard-360.png`, `after-student-dashboard-390.png` |
| — | `after-student-dashboard-rich-1440.png`, `after-student-dashboard-chart-1440.png` (real data + Apex chart) |

Visible changes: five compact KPI cards with icon tones, progress bars and consistent footers; modernised Topic Performance panel with segmented control and gradient bars; Apex performance-trend card; refreshed Available Exams and Quick Access tiles using Lucide icons.

### Practice Questions

| Before (`0c8e6d4`) | After |
| --- | --- |
| `before-practice-questions-1440.png` | `after-practice-questions-1440.png` |
| — | `after-practice-questions-360.png`, `after-practice-questions-390.png` |
| — | `after-practice-quick-modal-1440.png`, `after-practice-quick-search-1440.png`, `after-practice-date-picker-1440.png` |

Visible changes: new Quick practice action; Apex score-trend and exam-status analytics cards; date filter; RHF + Zod validation; cmdk searchable course/difficulty selectors; Sonner notifications. The existing premium hero, stats, cards, filters, pagination and exam actions are preserved.

### Admin Question Bank

| Before (`0c8e6d4`) | After |
| --- | --- |
| `before-admin-question-bank-1440.png` | `after-admin-question-bank-1440.png` |
| — | `after-admin-question-bank-768.png`, `after-admin-question-bank-360.png` |

Visible changes: professional table shell with search, “Showing … of …”, Columns visibility menu, selectable rows, “Export selected” bulk action, sticky header, full-width question preview, and a responsive horizontal table scroll on mobile. Server-side pagination/filtering remains intact.

The after admin screenshot also shows a Sonner success toast for the CSV export.

---

## 6. Build results

Final local production build:

| Asset | Size | Gzip |
| --- | --- | --- |
| `dist/assets/index-D56XQpHm.js` (main) | 4,218.86 kB | 1,242.78 kB |
| `dist/assets/index-B3KqoM1i.css` | 195.58 kB | 37.48 kB |
| `dist/assets/StudentDashboard-Il7mKWwU.js` | 31.91 kB | 9.19 kB |
| `dist/assets/StudentExams-B17eE6fk.js` | 257.22 kB | 75.74 kB |
| `dist/assets/AdminQuestions-IHe-Qk-o.js` | 201.88 kB | 51.87 kB |
| `dist/assets/react-apexcharts.min-YalHfN_1.js` | 579.66 kB | 157.78 kB |
| `dist/assets/milven-chart-BHpdn6R5.js` | 2.84 kB | 1.34 kB |

Build time: ~2m 38s on the final run (varies with machine load). The build completes with only the existing large-chunk warning, which is expected for this application.

---

## 7. Functional regression results

- `npm test` in `apps/web`: **80 passed, 0 failed, 0 skipped**.
- The existing practice-exam, Learning Center, header, exam, resource and admin tests still pass.
- Browser checks (headless Chrome, real local API):
  - Student Dashboard renders all five KPI cards, topic panel, quick access and empty analytics states without runtime errors.
  - A dashboard with real exam data renders the Apex score trend (blue gradient) and dashed 70% target line (`after-student-dashboard-chart-1440.png`).
  - Practice Questions renders the premium library and the new analytics/date/quick-practice controls.
  - Quick practice validates an empty question count and shows “At least 1 question” inline.
  - cmdk course search opens, filters to “CFA I” and supports keyboard selection.
  - Date picker opens the react-day-picker calendar.
  - Admin Question Bank loads 20 rows, server pagination (“Page 1 of 1021”), selection, column visibility and CSV export.
  - CSV export shows a Sonner toast (“Exported 1 question”).
  - NProgress appears during in-app route changes and is removed after completion.
  - No `Runtime.exceptionThrown` events were recorded on the reference pages.
- Existing specialist features remain untouched: KaTeX, PDF.js viewers, slide viewer, rich-text editor, Axios API layer, exam timers, answer persistence, scoring, MCP import and billing flows.

Note: the local API returns a pre-existing `403` for `/api/settings` in this environment; it is unrelated to this frontend work and does not block the pages.

---

## 8. Mobile responsiveness results

Measured with Chrome device emulation at DPR 2.

| Width | Student Dashboard | Practice Questions | Admin Question Bank |
| --- | --- | --- | --- |
| 320 | no page overflow | no page overflow | table scrolls inside its card; no page overflow |
| 360 | no page overflow | no page overflow | table scrolls inside its card; no page overflow |
| 390 | no page overflow | no page overflow | table scrolls inside its card; no page overflow |
| 414 | no page overflow | no page overflow | table scrolls inside its card; no page overflow |
| 768 | no page overflow | no page overflow | no page overflow |
| 1024 | no page overflow | no page overflow | no page overflow |
| 1440 | no page overflow | no page overflow | no page overflow |

The mobile global header, Student Portal drawer, Admin sidebar drawer, account menu and Get Mobile App modal from the previous work remain intact.

---

## 9. Performance comparison

| Metric | Baseline `0c8e6d4` | After |
| --- | --- | --- |
| Main JS | 4,311.23 kB (1,262.25 kB gzip) | 4,218.86 kB (1,242.78 kB gzip) |
| Main CSS | 192.70 kB (37.43 kB gzip) | 195.58 kB (37.48 kB gzip) |
| Initial main-bundle delta | — | **−92.37 kB raw / −19.47 kB gzip** |
| Route chunks | none | Student Dashboard 31.90 kB, Practice 257.20 kB, Admin Questions 201.88 kB |
| ApexCharts | n/a | 579.66 kB, lazy-loaded only when a chart with data renders |
| API requests | existing set | unchanged; no new endpoints |
| Build | passed | passed |

The main shell is smaller than the baseline. The reference routes now load their own chunks on demand; ApexCharts is additionally deferred and is not fetched when a page shows an empty analytics state. This is the intended trade-off for route isolation and a smaller initial payload.

---

## 10. Deployment instructions

The existing `.github/workflows/deploy.yml` is safe for this frontend-only change:

- Runs server tests, frontend tests and the frontend build.
- Builds and recreates **only** the `frontend` Docker service (`docker compose ... build frontend`, `up -d --no-deps frontend`).
- Does **not** rebuild the API, run Prisma migrations or touch PostgreSQL.
- Keeps a frontend rollback image.

To deploy after approval:

```bash
git add apps/web package-lock.json docs/frontend-modernisation
git commit -m "Modernise Student Dashboard, Practice Questions and Admin Question Bank"
git push origin main
```

Then let the `CI/CD (frontend only)` workflow deploy, or run it manually with `workflow_dispatch`. **Do not run `deploy-api.yml`.**

The API/PostgreSQL containers, schema, records, migrations and `mutingwende.sql` were not modified.

---

## Active library usage map

| Library | Actively used in |
| --- | --- |
| `@tanstack/react-table` | `components/ui/data-table.jsx`; Admin Question Bank |
| `react-hook-form` + `@hookform/resolvers` + `zod` | `components/ui/form.jsx`; Quick practice form in Practice Questions |
| `cmdk` | `components/ui/searchable-select.jsx`; course/difficulty selectors |
| `react-day-picker` + `date-fns` | `components/ui/date-picker.jsx`; Practice Questions date filter |
| `apexcharts` + `react-apexcharts` | `components/ui/milven-chart.jsx`; Student Dashboard and Practice Questions analytics |
| `sonner` | `components/ui/toaster.jsx`; Student Dashboard, Practice Questions, Admin Question Bank |
| `nprogress` | `components/NavProgress.jsx`; app shell |
| Radix popover/dropdown/checkbox/label | DataTable, SearchableSelect, DatePicker, Form |
| Lucide React | Student Dashboard, Practice Questions, DataTable, selectors |

## Scope statement

This implementation deliberately applies the new stack to three reference pages rather than rewriting every Ant Design table and form in one pass. Complex Ant Design tables and forms that would regress under a blind migration were retained, consistent with the brief. The remaining admin and student pages keep their existing working behaviour and design.

No backend files, Prisma schema, database records, migrations, API contracts, auth rules or payment logic were changed.
