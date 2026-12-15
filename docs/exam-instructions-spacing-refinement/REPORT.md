# Exam Instructions Spacing and Visual Balance Refinement

Baseline: commit `65d9d5b` (previous compact visual refinement).  
After: this commit.

## Scope

Refined spacing, heading hierarchy, bullets, statistics strip, session information rows, warning spacing, guidance spacing, table rows and footer padding in the shared `ExamInstructions` component. Structure, exam data, wording, colours, header layout, start gate, timer behaviour and API contracts are unchanged.

## Changes

### Overall spacing and cards

- Major section gap increased consistently to **16px** (header → conditions → configured exam → guidance/distribution → footer).
- Shared card padding increased to **16px** mobile and **16px 18px** desktop.
- Main section heading bottom spacing increased to **12px**; heading/icon gap kept at **8px**; main headings set to 16px/600.

### Conditions, format and bullets

- Subsection headings set to 15px with **10px** bottom spacing; Conditions and Format remain in the two-column desktop layout with the existing vertical divider.
- Bullets retained the gold 4.5px dots:
  - Bullet-to-text spacing is now **9.5px** (14px text offset).
  - Item gap is **6px**.
  - Line-height is **1.6**.
  - Font size remains 14px.
- Statistics strip:
  - Vertical padding **10px**, horizontal padding **12px**.
  - Gap between value and label **2px**.
  - Gap after strip **12px**; gap below subsection heading **10px**.
  - Values remain 21px desktop / 20px mobile and labels 11.5px / 11px.
  - All Level I, II and III figures and general format bullets are unchanged.

### Configured examination

- Session card padding **12px 14px** desktop (`12px` mobile).
- Session heading bottom spacing **10px**.
- Information rows use 34px minimum height with 6px vertical padding and centered label/value alignment.
- Session card gap **12px**; fact column gap **14px** desktop / **12px** mobile.
- Current-session gold border, status pills, session values, neutral other-session cards and responsive behavior preserved.

### Break warning

- Separation from session cards: **12px**.
- Internal padding: **10px 12px**.
- Icon, gold-tinted surface, bold label and complete break rule text preserved.

### Examination Guidance

- Gap below heading: **12px**.
- Vertical gap between guidance items: **12px** (14px horizontal).
- Heading-to-description gap: **4px**.
- Icon-to-text gap: **8px**.
- Description line-height: **1.5**; guidance headings now 15px/600.
- Responsive two-column layout at ≥640px preserved; five items and all explanations remain unchanged.

### Question Distribution table

- Row height **34px** with **6px** vertical cell padding (long names wrap naturally and expand beyond the minimum height).
- Table header height **24px**; specific table heading bottom spacing **10px**.
- Right-aligned weight and estimated columns, subtle row separators and gold estimate pills preserved.
- Table minimum width increased to 520px so desktop columns align cleanly and mobile can scroll horizontally without page overflow.
- All distribution rows and values unchanged.

### Header and sticky footer

- Navy header height unchanged: **75px** desktop, **89.8px** mobile.
- Footer padding increased to **8px 14px** desktop / **8px 10px** mobile with a subtle top border.
- Timer message remains vertically centred with the 36px/40px **Begin Exam** button.
- Content clearance at maximum scroll is now **16px**; overlap with the final card remains **0px**.

## Before / after measurements

Same Chromium browser, same read-only fixture (Level III Milven mock, 6 Session 1 / 5 Session 2 case studies, 12 points per case study, 132-minute sessions, 30-minute break), same viewport sizes.

| Viewport | Document `scrollHeight` before → after | Change | Header height | Card heights after (conditions / sessions / guidance+table) | Table row height | Footer height | Max-scroll clearance |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1920×1080 | 1190px → **1190px** | 0.0% | 75 → 75px | 251.1 / 247.5 / 296px | 34px | 44 → **54px** | 16px |
| 1440×900 | 1010px → **1122px** | **+11.1%** | 75 → 75px | 251.1 / 247.5 / 296px | 34px | 44 → **54px** | 16px |
| 1366×768 | 917px → **1135px** | +23.8% | 75 → 75px | 251.1 / 247.5 / 309.3px | 34px | 44 → **54px** | 16px |
| 768×1024 | 1175px → **1441px** | +22.6% | 75 → 75px | 287.9 / 326.8 / 503.3px | 34px | 44 → **54px** | 16px |
| 390×844 | 1697px → **2037px** | +20.0% | 89.8 → 89.8px | 483.4 / 540.6 / 664.3px | 34px (long names wrap) | 62.5 → **64.5px** | 16px |

At 1440×900 the document height increase is **+11.1%**, within the requested 10–15% breathing-room target. The desktop layout remains about 21% shorter than the original spacious layout (1418px at 1440×900). Narrower/stacked layouts grow more because the specified spacing values apply vertically to stacked sections.

## Functional verification

- No horizontal page overflow at any tested viewport.
- **Begin Exam** visible before start; instructions do not auto-start.
- Clicking **Begin Exam** reveals the existing examination workspace, toolbar and running timer at every viewport.
- Footer remains sticky and leaves 16px clearance above the final distribution card at maximum scroll; max-scroll overlap **0px**.
- Header dimensions, start gate, timer, session rules and warning consequences unchanged.

## Screenshots

Top viewport captures:

- `before-1920.png` / `after-1920.png`
- `before-1440.png` / `after-1440.png`
- `before-1366.png` / `after-1366.png`
- `before-768.png` / `after-768.png`
- `before-390.png` / `after-390.png`

Full-page captures:

- `before-full-1440.png` / `after-full-1440.png`
- `before-full-1366.png` / `after-full-1366.png`
- `before-full-390.png` / `after-full-390.png`

Raw metrics: `before-metrics.json`, `after-metrics.json`.

## Tests and build

- Frontend unit tests: **118 passed**
- Production build: **passed**
- Deployed through the existing frontend-only CI/CD workflow.
