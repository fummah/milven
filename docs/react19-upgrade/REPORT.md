# Milven React 19 and Wieldy UI Upgrade Report

Date: 2026-11-29
Branch: `feature/react19-wieldy-upgrade`
Status: Implemented, merged to `main`, and deployed frontend-only to production.

## 1. Library Upgrade

| Library | Before | After |
| --- | --- | --- |
| React | 18.3.1 | 19.3.1 |
| React DOM | 18.3.1 | 19.3.1 |
| Vite | 5.4.21 | 6.4.6 |
| React Router DOM | 6.30.6 | 7.18.7 |
| Ant Design | 5.29.3 | 5.29.3 |
| Ant Design React 19 patch | Not installed | 1.0.3 |
| Vite React SWC plugin | 3.11.0 | 4.3.3 |
| Axios | 1.20.0 | 1.21.1 |
| follow-redirects | 1.16.1 | 1.16.3 |
| jsPDF | 2.5.2 | 4.2.1 |
| KaTeX | 0.17.0 | 0.19.1 |
| React Quill | 2.0.0 | Removed |
| Quill | 1.3.7 | Removed |
| Frontend Docker Node | 20 Alpine | 22 Alpine |
| Web Node engine | >=18 | >=22 |

The root workspace now declares React and React DOM 19.3.1 with matching overrides so there is one React renderer across the workspace. `npm ls react react-dom --all` confirms a single 19.3.1 installation.

## 2. Compatibility Work

- React 19 removes `ReactDOM.findDOMNode`, which React Quill requires. The two Admin Course text editors now use the existing HTML-preserving `RichTextEditor` contentEditable component. `react-quill` and `quill` were removed.
- Ant Design 5 static APIs need the official React 19 compatibility patch. `@ant-design/v5-patch-for-react-19` loads before the application render.
- React Router 7 required no route rewrite because the application only uses the stable `BrowserRouter`, `Routes`, `Route`, `Outlet`, `Navigate`, `Link`, `useNavigate`, `useLocation` and `useSearchParams` APIs.
- Vite 6 accepted the existing configuration. The SWC plugin was upgraded to the Vite 6 compatible release.
- Initial npm resolution left React 18 hoisted for Ant Design peers. Root React 19 dependencies and overrides were added, then the tree was verified to contain one React version only.
- jsPDF, KaTeX and Axios were upgraded to remove the frontend production vulnerabilities. The web workspace now reports 0 vulnerabilities, including dev dependencies.

## 3. Actual Wieldy Components Integrated

The licensed Wieldy v4.2.0 Vite source was inspected. Selected component code was copied into `apps/web/src/components/wieldy` and adapted individually to Milven's React 18-independent stack, existing Ant Design theme and existing dependencies.

| Wieldy source | Milven integration | Used in |
| --- | --- | --- |
| `PageTitle` | `WieldyPageTitle` | Shared `MilvenPageHeader`, used across admin pages |
| `SectionHeader` | `WieldySectionHeader` | Admin Dashboard section headings |
| `SmartStatsCard` | `WieldySmartStatsCard` | Admin Dashboard metric cards |
| `ChartCard` | `WieldyChartCard` | Admin Dashboard signup and subscription charts |
| `SearchInput` | `WieldySearchInput` | Admin Candidates and Users filters |
| `Spinner` | `WieldySpinner` | Admin table loading and user detail drawer |
| `UserCard` | `WieldyUserCard` | Admin Users detail drawer |

The integration keeps Milven navy, gold, typography and card treatments. No Wieldy default theme or global CSS was applied.

Wieldy demo components that depend on amCharts, CKEditor, Draft.js, Google Maps, calendars, `react-i18next`, `react-icons`, `clsx` or mock APIs were not installed. Their dependencies were unnecessary and would have increased bundle size and risk. The Wieldy shell, navigation and authentication demo were not used because Milven's existing navigation, branding and authentication had to remain unchanged.

## 4. Files Modified

- `package.json`
- `package-lock.json`
- `.dockerignore`
- `apps/web/package.json`
- `apps/web/Dockerfile`
- `apps/web/src/main.jsx`
- `apps/web/src/components/ui/MilvenUI.jsx`
- `apps/web/src/pages/admin/AdminDashboard.jsx`
- `apps/web/src/pages/admin/AdminStudents.jsx`
- `apps/web/src/pages/admin/AdminUsers.jsx`
- `apps/web/src/pages/admin/AdminCourseView.jsx`
- `apps/web/src/components/wieldy/WieldyPageTitle.jsx`
- `apps/web/src/components/wieldy/WieldySectionHeader.jsx`
- `apps/web/src/components/wieldy/WieldySmartStatsCard.jsx`
- `apps/web/src/components/wieldy/WieldySearchInput.jsx`
- `apps/web/src/components/wieldy/WieldyChartCard.jsx`
- `apps/web/src/components/wieldy/WieldySpinner.jsx`
- `apps/web/src/components/wieldy/WieldyUserCard.jsx`
- `apps/web/src/components/wieldy/wieldy-milven.css`
- `apps/web/src/components/wieldy/index.js`
- `apps/web/test/uiModernisation.test.mjs`
- `apps/web/test/react19Upgrade.test.mjs`
- `docker-compose.prod.yml`
- `.github/workflows/deploy.yml`
- `.github/workflows/deploy-api.yml`

The unrelated deletion of `mutingwende.sql` was not touched or committed.

## 5. Build and Test Results

Production build:

- Vite 6.4.6 transformed 5,414 modules.
- Build completed in approximately 1 minute 24 seconds.
- Main JavaScript: 4,135.90 kB, gzip 1,205.00 kB.
- CSS: 155.38 kB, gzip 30.50 kB.
- Previous JavaScript: 4,215.74 kB, gzip 1,220.19 kB.
- Previous CSS: 172.64 kB, gzip 33.18 kB.
- Main JavaScript reduced by 79.84 kB; gzip reduced by 15.19 kB.
- CSS reduced by 17.26 kB; gzip reduced by 2.68 kB.

Tests:

- Frontend: 46 passed, 0 failed.
- Server: 152 passed, 8 environment-gated skipped, 0 failed.
- Frontend audit: 0 vulnerabilities, production and full dependency tree.

A clean-room npm workspace install and frontend build using the root lockfile succeeded: 341 packages installed, then 5,414 modules built. This reproduces the Docker build's `npm ci` and build stages.

## 6. Functional and Visual Verification

Browser verification used the production build served locally with the existing API and database read-only.

| Area | Result |
| --- | --- |
| Login screen | Loaded with no console errors |
| Admin Dashboard | 4 Wieldy statistic cards, 2 Wieldy chart cards, no overflow |
| Admin Candidates | 11 rows, Wieldy search, no overflow |
| Admin Users | 12 rows, Wieldy search, Wieldy user card in drawer |
| Admin Course | Loaded, tabs and course data intact |
| Student Learning Center | Milven Notes, Summary Sheets, Formula Book and Slides cards intact |
| Student Notes | 22 rows, `MILVEN NOTES` cover, `Search...`, no overflow |
| Student Summaries | Explorer loaded |
| Student Formula Book | 24 rows, `MILVEN FORMULA BOOK` cover |
| Student Slides | 20 rows, `MILVEN SLIDES` cover, slide viewer opened at 1/96 |
| Student Exams | Practice Questions loaded |
| Student Billing | Billing page loaded |
| Mobile 390 px | Admin Candidates and Student Learning Center have no horizontal overflow |

The only non-successful browser request observed was the existing `/api/settings` 403 for student sessions. The settings provider catches it and the application continues normally. It is not introduced by this upgrade.

Screenshots are in `docs/react19-upgrade/after/`. The matching pre-upgrade admin screenshots remain in `docs/ui-modernisation/before/`.

## 7. Performance Comparison

Measurements compared the previous commit `098b21a` built locally with React 18/Vite 5 against the new build with React 19/Vite 6. Both were served locally from production builds, with cache disabled and JavaScript heap measured after garbage collection.

Median full-page load times:

| Page | Before | After | Change |
| --- | --- | --- | --- |
| Public home | 553 ms | 375 ms | -178 ms, -32% |
| Admin Dashboard | 453 ms | 395 ms | -58 ms, -13% |
| Admin Candidates | 470 ms | 464 ms | -6 ms, -1% |
| Admin Question Bank | 659 ms | 716 ms | +57 ms, +9% |
| Student Notes | 409 ms | 270 ms | -139 ms, -34% |
| Student Slides | 514 ms | 411 ms | -103 ms, -20% |
| Student Exams | 425 ms | 376 ms | -49 ms, -12% |

JavaScript heap after garbage collection:

| Page | Before | After |
| --- | --- | --- |
| Public home | 19.9 MB | 20.2 MB |
| Admin Dashboard | 13.3 MB | 13.1 MB |
| Admin Candidates | 16.6 MB | 16.4 MB |
| Admin Question Bank | 25.6 MB | 25.6 MB |
| Student Notes | 15.7 MB | 15.5 MB |

Network transfer per full page load was approximately 31.7 kB smaller on the new build. The student notes page retained the same eight unique API endpoints. Observed request counts varied between 16 and 18 for the notes route before and after; no new endpoint was added. The Question Bank rendered 20 rows in every run and showed a small 57 ms median load increase, which is within an acceptable range and smaller than the 80 kB main-thread bundle reduction.

## 8. Frontend Docker Build

`apps/web/Dockerfile` now uses Node 22 Alpine, the root `package-lock.json`, and `npm ci`. The Docker context was changed from `./apps/web` to the repository root so the workspace lockfile is available. Only the frontend service uses the new Dockerfile; the API Dockerfile was not changed.

The local environment does not have the Docker CLI, so the image was not built locally. The exact install and build commands were reproduced successfully in a clean temporary directory, and the production Docker image was then built successfully by GitHub Actions.

## 9. Frontend-Only Deployment

`.github/workflows/deploy.yml` now:

- Runs tests and the frontend build.
- On a push to `main`, tags the current frontend image for rollback.
- Builds only `frontend`.
- Recreates only `frontend` with `up -d --no-deps frontend`.
- Does not build, restart or recreate `api` or `db`.
- Does not run Prisma migrations.

The previous full-stack deployment is preserved as manual workflow `.github/workflows/deploy-api.yml`. It does not run on push.

Manual frontend deployment after approval:

```bash
cd /path/to/milven
git fetch --prune origin
git checkout main
git pull --ff-only origin main

CURRENT_FRONTEND_IMAGE=$(docker inspect -f '{{.Image}}' milven_frontend)
ROLLBACK_TAG="milven-frontend:rollback-$(date +%Y%m%d%H%M%S)"
docker tag "$CURRENT_FRONTEND_IMAGE" "$ROLLBACK_TAG"
echo "$ROLLBACK_TAG" > .frontend-rollback-tag

docker compose -f docker-compose.prod.yml build frontend
docker compose -f docker-compose.prod.yml up -d --no-deps frontend

curl --fail --silent --show-error --max-time 30 \
  https://dev.milven.zbsburial.com/ > /dev/null
```

Production deployment was approved and completed. GitHub Actions run `46227357039` succeeded, and the deployment log confirms the API and PostgreSQL were not rebuilt or restarted. The previous frontend image was preserved as `milven-frontend:rollback-20261129070250`.

## 10. Rollback

The deployment stores the previous frontend image tag in `.frontend-rollback-tag`.

```bash
cd /path/to/milven
TAG=$(cat .frontend-rollback-tag)
FRONTEND_IMAGE=$(docker inspect -f '{{.Config.Image}}' milven_frontend)
docker tag "$TAG" "$FRONTEND_IMAGE"
docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate frontend
```

This restores only the frontend container. The API and PostgreSQL are not touched.

## 11. Backend and Database

- No backend source files were changed.
- No Prisma schema or migration files were changed.
- No database reset, seed or migration was run.
- No production database records were modified. Browser verification used the local API read-only; authentication tokens were signed locally for that read-only session.
- The backend Dockerfile and database compose service were not changed.

## 12. Production Deployment Result

- Commit: `b406a2a` (`Upgrade frontend to React 19 and integrate Wieldy UI`)
- GitHub Actions run: `46227357039`
- Test job: passed
- Frontend deployment job: passed
- Production JavaScript asset: `assets/index-P1xmBSXY.js`
- Production CSS asset: `assets/index-D-5cO5Dv.css`
- Rollback image: `milven-frontend:rollback-20261129070250`
- Admin Dashboard: 4 Wieldy statistic cards, 2 Wieldy chart cards, no overflow
- Admin Candidates: Wieldy search and 10 rows, no overflow
- Admin Users: Wieldy search and user card in detail drawer
- Student Learning Center: no overflow
- Student Notes: `MILVEN NOTES` cover, `Search...`, no overflow
- Student Slides: `MILVEN SLIDES` cover, 24 rows
- Student slide viewer: opened at the production route and rendered the presentation
- Production browser console: no unexpected application errors

The deployment log explicitly reports that the API and PostgreSQL were not rebuilt or restarted, and the workflow contains no API build, API recreation or Prisma migration command.

## 13. Remaining Limitations

- Docker CLI is unavailable locally. The Node 22 `npm ci` workspace install and Vite production build were reproduced cleanly, and the production image build succeeded in GitHub Actions.
- A staging environment was not available. Verification used the local production build followed by production smoke tests with the existing API and database read-only.
- Full Wieldy demo components were not installed because they require demo-only dependencies and would conflict with Milven branding and existing functionality.
- The Admin Course rich-text editor route and shared editor wiring were verified; an actual edit-and-save operation was not performed to avoid modifying database records.
- The Admin Question Bank has a small median load-time increase of 57 ms despite the overall bundle reduction. It renders correctly and shows no memory regression.
