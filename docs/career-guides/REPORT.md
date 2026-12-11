# Career Guide Navigation Redesign

Date: 2026-12-11
Scope: frontend-only redesign of `/careers` and the career guide pages.

## Summary

The right-side career guide drawer has been removed. Each existing career tip card now links to a dedicated, shareable guide page with a compact branded hero, article layout, working copy buttons and related-guide navigation.

## Routes

- `/careers`
- `/careers/build-your-profile`
- `/careers/tailor-your-applications`
- `/careers/network-actively`
- `/careers/prepare-for-interview`

The guide pages share `CareerGuidePage` and the existing guide content in `careers/careerGuides.jsx`.

## Before and after

| Measure | Before | After |
| --- | --- | --- |
| Guide presentation | right-side drawer | dedicated route and article page |
| Drawer title | started at viewport top, under the fixed announcement bar | page content starts below the header |
| Guide hero height | n/a | 200px desktop |
| Back to Careers | none | visible above the hero |
| Guide reading width | narrow drawer | 1080px article inside a 1400px page |
| Copy examples | none | Copy buttons with Sonner confirmation |
| Related guides | none | 3 compact guide cards |
| Career cards | drawer trigger | full-card links with separated Read Guide row |

Screenshots:

- `before-careers-1440.png`
- `before-careers-390.png`
- `before-career-drawer-1440.png`
- `after-careers-1440.png`
- `after-careers-390.png`
- `after-careers-360.png`
- `after-career-build-profile-1440.png`
- `after-career-build-profile-390.png`
- `after-career-build-profile-360.png`
- `after-career-copy-1440.png`
- `after-career-related-1440.png`

## Implementation

### Career cards

- Removed the Ant Design `Drawer` and drawer state from `Careers.jsx`.
- Each card is wrapped in a React Router `Link` to its guide route.
- Cards use a consistent `h-full` flex body, with the Read Guide row pushed to the bottom and separated by a border.
- Added Lucide `ArrowRight` and a subtle hover transition.
- Card titles and descriptions still come from the existing guide data.

### Dedicated guide page

- Added `CareerGuidePage.jsx` using `useParams`, `Link`, `useNavigate` and `useLocation`.
- Added route `/careers/:slug` in `App.jsx`.
- Back to Careers button uses Lucide `ArrowLeft`.
- If the guide was opened from the Careers page, Back uses `navigate(-1)` and restores the saved Careers scroll position.
- If the guide was opened directly from a shared URL, Back navigates to `/careers`.
- Browser back and forward remain real history navigation.
- Opening a guide or moving to a related guide scrolls to the top.
- Unknown slugs show a “Career guide not found” state with a route back to all guides.

### Spacing and layout

- The page relies on the existing header spacer and normal document flow, not z-index changes.
- Content top padding is 16px on mobile and 28px on desktop, measured below the fixed header.
- `Back to Careers` top is 124px with the header bottom at 96px on desktop — 28px of comfortable spacing.
- Hero is 200px on desktop (180–220 range) and adapts to 252px on mobile where content wraps.
- Page maximum width: 1400px.
- Article maximum width: 1080px.
- Desktop padding: 24–32px; mobile padding: 16px.

### Guide hero and content

- Navy gradient with subtle gold ring accents.
- Existing guide icon, `CAREER DEVELOPMENT` label, title and supporting summary.
- Source Serif 4 for the guide title.
- Inter/Plus Jakarta for supporting text and section headings.
- Existing paragraphs, checklists, STAR framework, questions and interview-day lists are preserved.
- Checklists use gold check marks; example blocks use a branded light-blue panel.

### Copy buttons

- Every example block has a Copy button with Lucide `Copy`.
- Copies the exact existing example text.
- Uses the Clipboard API with a focused textarea fallback for browsers where the API is unavailable.
- Confirms success with Sonner: “Copied to clipboard”.
- Verified in the browser with clipboard permission granted.

### Related guides

- Each guide lists the other three existing guides in compact cards.
- Uses the existing guide icons, titles and card descriptions.
- Navigation between guides scrolls back to the top.

## Verification

- Guide cards: 4, all with equal 263px height on desktop.
- No drawer present.
- Back to Careers restored scroll position (tested at 320px).
- Direct URL and refresh: `/careers/network-actively` loaded correctly.
- Browser back/forward: `/careers` ↔ `/careers/tailor-your-applications`.
- Related guide navigation: `/careers/tailor-your-applications` → `/careers/prepare-for-interview`, scroll top 0.
- Mobile 360px and 390px: no horizontal overflow; Back and Copy controls visible.
- Copy button: “Copied to clipboard”.
- `npm test`: **88 passed, 0 failed**.
- Production build: passed — `index-iBJZA73f.js` (`4,260.80 kB` / `1,257.36 kB` gzip) and `index-C72VQ5Ke.css` (`207.70 kB` / `40.83 kB` gzip).

## Scope

No backend, database, Prisma schema, API contract, authentication or external resource links were changed.
