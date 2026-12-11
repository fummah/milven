# FAQ Help Centre Redesign

Date: 2026-12-11
Scope: frontend-only redesign of `/faq`.

## Summary

The FAQ page is now a compact Milven Help Centre with a live search, category filters, an accessible single-column accordion and a support banner. All 47 existing FAQs and their answers are preserved.

## Before and after

| Measure | Before | After |
| --- | --- | --- |
| Desktop hero height | 312px | 262px |
| Mobile hero height (390px) | 352px | 254px |
| Desktop FAQ width (1440px) | ~768px | 1328px |
| FAQ search | none | live question + answer search |
| Category filters | none | 7 filters with live counts |
| Accordion | Ant Collapse | Radix Collapsible with plus/minus |
| Support section | light CTA card | navy support banner |

Screenshots:

- `before-faq-1440.png`
- `before-faq-390.png`
- `after-faq-1440.png`
- `after-faq-390.png`
- `after-faq-360.png`
- `after-faq-search-1440.png`
- `after-faq-empty-1440.png`
- `after-faq-open-1440.png`
- `after-faq-support-1440.png`

## What changed

### Hero

- Existing navy gradient retained with subtle gold rings/glow.
- Added “MILVEN HELP CENTRE”, “How can we help you?” and the CFA preparation supporting line.
- Added the prominent search input with Lucide `Search` and clear `X`.
- Hero height reduced to 254–262px.

### Search

- Searches both question and answer text.
- Case-insensitive, partial-word and multi-term matching.
- Highlights matches with a soft gold `mark`.
- Shows the live match count.
- Includes a clear-search button and a Clear Filters action.
- Empty state: “No questions found” with a Clear Filters button.
- No additional API requests.

### Categories

- All Questions, General, CFA Courses, Study Materials, Exams & Practice, Subscriptions & Payments, Technical Support.
- Categories are mapped from actual FAQ content; no questions were invented.
- Category counts update with the search query.
- Selected category uses the Milven navy styling.
- Mobile category controls scroll horizontally without page overflow.

### Accordion

- Single-column Radix `Collapsible` items.
- Category icon, question title, category label, plus/minus indicator.
- All items collapsed by default.
- Accessible `aria-expanded` triggers and `aria-hidden` closed content.
- Lightweight grid/opacity opening and closing transition.
- Inter typography, 16–17px question, 15–16px answer, 1.7 line height.

### Layout and support

- FAQ content container widened to a 1400px maximum; the list renders at 1328px on a 1440px viewport.
- Answer text is capped at 1000px for readability.
- Added “Frequently Asked Questions” heading with the live matching count.
- Added compact support banner: “Still have questions?”, “Our support team is here to help.”, Lucide headset and Contact Support.
- Contact Support uses the existing configured support email default (`support@milven.finance`); no support route existed in the application.

## Responsiveness

Measured with Chrome device emulation at DPR 2:

| Width | Page overflow | Hero height | FAQ item width |
| --- | --- | --- | --- |
| 320 | none | 254px | 264px |
| 360 | none | 254px | 304px |
| 390 | none | 254px | 334px |
| 768 | none | 251px | 672px |
| 1024 | none | 262px | 912px |
| 1440 | none | 262px | 1328px |
| 1920 | none | 262px | 1328px |

## Verification

- `npm test`: **86 passed, 0 failed**
- Production build: passed
  - Main JS: `4,253.88 kB` (`1,254.13 kB` gzip)
  - Main CSS: `207.20 kB` (`40.75 kB` gzip)
- Browser checks: search, category + search combination, highlighted matches, live counts, empty state, Clear Filters, accordion open/close, support link, and no runtime exceptions.

## Scope

No backend, database, Prisma schema, API contract, authentication or FAQ content-management changes. Existing Milven branding, navigation, footer and gradients were preserved.
