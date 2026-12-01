# Mobile Global Header — Verification Report

Date: 2026-12-01
Scope: shared Milven `PublicHeader` (all public pages + Student Portal shell) and the Student Portal navigation label.
Status: implemented, verified locally, committed and deployed.
Commit: `3786a87`. Deploy run: [46711025149](https://github.com/fummah/milven/actions/runs/46711025149).

## Problem

On the deployed build (`92ee1e3`) the shared header was not usable on phones:

- The Milven logo disappeared below the desktop breakpoint.
- `Get Mobile App` kept its full text label.
- The `Account` control ran past the right edge of the viewport (measured right edge `389px` at a `360px` viewport), so it was clipped and partly untappable.
- The header overflowed its own row instead of compressing.

Evidence (production, before the change):

| Screenshot | Viewport | Observed |
| --- | --- | --- |
| `before-360.png` | 360 x 844 | no logo; full-width app button; Account clipped at right edge |
| `before-390.png` | 390 x 844 | no logo; Account still clipped |

## What changed

### `apps/web/src/App.jsx`

- Restructured the header into a fixed logo plus a `milven-header-actions` control cluster.
- Restored the Milven logo on mobile via `milven-header-logo-image`, keeping the home link and aspect ratio (1100 x 240 source).
- Replaced the Ant `MenuOutlined` with Lucide `Menu` (`MenuIcon`), `Smartphone`, and `UserRound`; no new UI dependency was added.
- Mobile `Get Mobile App` is now icon-only (same gradient, 40 x 40 target) with `aria-label="Get Mobile App"` and a tooltip.
- Mobile `Account` is a compact `UserRound` button with `aria-label="Account menu"` and `title="Account"`, still driven by the existing Ant `Dropdown` (same `accountMenuItems`, auth and logout).
- The mobile drawer keeps `Get Mobile App` inside the list and opens the existing app modal through `handleMobileMenuClick`.
- Mobile drawer destinations: My Home, CFA, Explore Courses, Claim Your Certificates, Find Jobs & Careers, Get Mobile App, Continue Learning (and Login/Register when logged out).
- Desktop markup/behaviour is unchanged (same nav dropdowns, app button, account menu, Continue Learning).

### `apps/web/src/index.css`

- Added the `milven-global-header` layout rules (64px height, 50px desktop padding, 14px mobile padding).
- Compact 40 x 40 controls and hidden labels/chevron below `767.98px`.
- Logo clamps to `clamp(100px, 31vw, 125px)` on phones, which yields 100px at 320, 112px at 360 and 121px at 390.
- Account dropdown gets `max-width: calc(100vw - 16px)` and right-edge placement so it always stays inside the viewport.
- Continue Learning header button is shown from `1024px`; below that it stays available in the drawer.
- The old `max-width: 1399px` breakpoint was corrected to `1399.98px` to avoid a 1px gap at fractional widths. Desktop nav still hides below 1400px exactly as before.

### `apps/web/src/pages/student/StudentLayout.jsx`

- Sidebar label `Milven Summary Sheets` → `Milven Summary` for the `/student/summary-sheets` route; icon, colour, active state and route are unchanged. The full `Milven Summary Sheets` title remains on the resource page and the Learning Center card.
- `isMobile` now uses Ant's `lg` breakpoint (`!screens.lg`) instead of `md`. At 768–991px the Student Portal previously kept a 290px sidebar, leaving too little room for the dashboard cards (the Quick Access buttons overflowed to `843px` at a `768px` viewport). Those tablet widths now use the existing Candidate Menu drawer. Desktop (≥992px) keeps the 290px sidebar; mobile keeps the sidebar drawer.

### `apps/web/src/pages/student/StudentDashboard.jsx`

- The Resume Learning buttons now wrap (`flexWrap: 'wrap'`, `flex: 1 1 140px`) instead of overflowing on narrow cards.

### Tests

- Added `apps/web/test/mobileHeader.test.mjs` covering the compact controls, all drawer destinations, responsive CSS, the `Milven Summary` label, and the drawer breakpoint.
- Updated `apps/web/test/learningCenter.test.mjs` for the shortened label.

## Verification

Browser: headless Chrome over CDP at `http://localhost:5173` (Vite) against the local API, logged in as the LEVEL1 test student. Device metrics emulated with DPR 2.

### Header geometry, every required width

`logo` / `app` / `account` / `menu` are viewport-relative `left→right` edges. `inside` means every control stays inside the viewport.

| Width | Logo width | App | Account | Menu | Overlap | H-overflow | Inside |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 320 | 100 | 220→260 | 266→306 | 174→214 | no | no | yes |
| 360 | 112 | 260→300 | 306→346 | 214→254 | no | no | yes |
| 375 | 116 | 275→315 | 321→361 | 229→269 | no | no | yes |
| 390 | 121 | 290→330 | 336→376 | 244→284 | no | no | yes |
| 414 | 125 | 314→354 | 360→400 | 268→308 | no | no | yes |
| 430 | 125 | 330→370 | 376→416 | 284→324 | no | no | yes |
| 480 | 125 | 380→420 | 426→466 | 334→374 | no | no | yes |
| 768 | 128 | 493→624 | 634→754 | 429→469 | no | no | yes |
| 900 | 128 | 556→721 | 730→850 | 493→533 | no | no | yes |
| 992 | 128 | 648→813 | 822→942 | 585→625 | no | no | yes |
| 1024 | 128 | 492→656 | 665→785 | 428→468 | no | no | yes |
| 1200 | 128 | 669→831 | 841→961 | 604→644 | no | no | yes |
| 1440 | 128 | 976→1109 | 1117→1237 | hidden (desktop nav shown) | no | no | yes |

At 360 and 390 the app and account labels/chevron are hidden, controls are 40 x 40, and the logo is 112px / 121px.

### Interaction checks

- Mobile drawer opens and contains My Home, CFA, Explore Courses, Claim Your Certificates, Find Jobs & Careers, Get Mobile App and Continue Learning.
- Account dropdown opens right-aligned: `140→346` at 360px, fully inside the viewport, z-index `1100`, shows My Profile, the student email and Logout.
- Get Mobile App modal opens with Android and iOS links.
- Student Portal Candidate Menu opens; expanding Learning shows `Milven Summary` (not `Milven Summary Sheets`).
- Desktop sidebar (1440px, 290px wide) shows `Milven Summary`.
- No console errors during the full run.

### Student Portal layout after the breakpoint change

| Width | Sidebar | Candidate Menu button | H-overflow |
| --- | --- | --- | --- |
| 1440 | 290px | no | no |
| 1024 | 290px | no | no |
| 768 | drawer | yes | no |
| 900 | drawer | yes | no |

## Screenshots

- `header-360.png` — final 360px header
- `header-390.png` — final 390px header
- `header-320.png` — 320px edge case
- `header-360-navigation-drawer.png` — mobile nav drawer
- `header-360-account-menu.png` — account dropdown
- `header-360-mobile-app.png` — Get Mobile App modal
- `header-360-student-portal-menu.png` — Candidate Menu with `Milven Summary`
- `header-1440-desktop.png` — unchanged desktop header
- `before-360.png`, `before-390.png` — production before the change
- `deployed-360.png`, `deployed-390.png` — live production after deploy
- `verification.json` — raw metrics for every width and interaction

## Tests and build

- `npm test` (apps/web): **73 passed, 0 failed**
- `npm run build` (apps/web): passed
  - `dist/assets/index-D1Ju54CS.js` — 4,311.21 kB (1,262.24 kB gzip)
  - `dist/assets/index-V8XSDJD_.css` — 192.70 kB (37.43 kB gzip)

## Deployment verification

The frontend workflow (`Test & Build` → `Deploy Frontend`) passed and deployed `3786a87` to `https://dev.milven.zbsburial.com`.

- Production serves the new CSS hash `assets/index-V8XSDJD_.css`; the JS hash is `assets/index-CMFX6CHq.js` because CI builds with `VITE_API_URL`, so it differs from the local hash by design.
- Live header measured after deploy:

| Width | Logo | App | Account | Menu | Desktop nav | Overflow | Inside |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 360 | 112px, `14→126` | `260→300` | `306→346` | `214→254` | hidden | no | yes |
| 390 | 121px, `14→135` | `290→330` | `336→376` | `244→284` | hidden | no | yes |
| 1440 | 128px, `50→178` | `1096→1261` | `1270→1390` | hidden | shown | no | yes |

- Accessible names are live: `Get Mobile App`, `Account menu`, `Open navigation menu`.

## Notes

- No backend, database, API, auth or route changes.
- No new UI library or dependency.
- The local `mutingwende.sql` was not touched.
- Only the frontend workflow ran; the API was not redeployed.
