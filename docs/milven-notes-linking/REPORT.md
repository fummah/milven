# Link Examination Questions to Published Milven Notes

## Summary

Implemented a direct link from reviewed examination questions to the existing published Milven Notes PDF for the question's academic course and volume. This is a frontend-only change; no academic content, document records, migrations, backend endpoints, scoring, timers or authentication rules were changed.

The existing backend endpoints were sufficient:

- Attempt/revision/mistake responses already return each question's `courseId`, `volumeId`, `moduleId`, `topicId`, curriculum reference and parent context.
- Existing `/api/learning/volumes/public`, `/modules/public` and `/topics/public` endpoints restore missing volume/module/topic IDs and the volume name using actual academic IDs.
- Existing `/api/module-note-pdfs?courseId=...&volumeId=...` returns published volume documents with their verified `pageMaps`.
- Existing `GET /api/module-note-pdfs/:id/pdf-access` and signed asset URLs enforce document publication and course access in the viewer.

No backend correction or database migration was required.

## Resolution flow

1. Extract academic context from the individual question, topic, concepts (when provided) and vignette parent fields:
   - CFA level
   - `courseId`
   - `volumeId`
   - `moduleId`
   - `topicId`
   - concept IDs (when present)
   - curriculum reference (`tracePage` / `traceSection`)
2. If scalar hierarchy fields are missing, resolve them through the existing cached public volumes/modules/topics endpoints using IDs, not names.
3. Request published Milven Notes documents for the resolved `courseId` and `volumeId`.
4. Match only documents whose `courseId`, `volumeId` and publication status match. Draft, unrelated-course and unrelated-volume documents are ignored.
5. If multiple published documents exist for the same volume, show a selection modal listing the matching documents.
6. If one verified page map exists in priority order:
   - concept ID
   - topic ID
   - module ID
   - mapped `pageStart` must be within the PDF's valid `pageCount`.
   - Open `/learning/module-notes-pdf/:id?page=<mappedPage>`.
   - The raw curriculum page number is never treated as a PDF page number.
7. If no verified page map exists:
   - Open the correct volume PDF normally at page 1.
   - Add `?q=<topic or curriculum section>` so the existing viewer search runs against the PDF page text.
   - The viewer keeps its existing default **Fit Width** mode.
8. Open in a new browser tab and leave the results/review tab untouched so question position and `scrollY` are preserved.

## Button behavior

Created reusable `MilvenNotesButton`:

- Retains each page's existing button label/styling and adds a Lucide `FileText` document icon.
- Shows Ant Design loading state and disables duplicate clicks; guarded by an in-flight ref.
- Tooltip uses the resolved volume name: `Open Milven Notes for <volume>`.
- Pre-opens a blank tab during the click gesture and directs it to the resolved viewer URL (or closes it if resolution fails), with a fallback direct `window.open`.
- Missing published document: displays exactly `Milven Notes are not yet available for this volume.` and opens no tab.
- Request failure: displays an error modal with **Retry**, not the unavailable message.
- Multiple documents: lets the student choose the matching published document.
- Preserves existing button colours/classes on results, revision, practice review and mistakes.

Applied to:

- `ExamResult.jsx`: standard MCQ reviews, vignette MCQ reviews, self-marked constructed-response reviews (`View Milven Notes & Summary`), and standard results.
- `StudentRevision.jsx`: Revision List.
- `StudentMistakes.jsx`: added the same button beside Quick Practice on My Mistakes cards.
- `ExamTake.jsx`: practice-mode Smart Review only; `SmartReviewPanel` still returns `null` for `mode === 'exam'`, so restricted active examinations do not expose notes.

Removed the old topic-only `ModuleNotesDrawer` usage from all four student result/review entry points. The drawer component remains for admin usage.

## Production evidence

Live read-only checks used the existing production API, the `test3@gmail.com` account and published Milven Notes documents. Raw results are in `e2e-metrics.json` and `levels-evidence.json`.

### Actual results page → viewer

Attempt `cmxp2ru0c1ll0hzixay7ezxvv` (CFA Level III Mock – Session 1):

- Reviewed question topic: **Forecasting Fixed Income Returns**
- Resolved course: `cmlth7223008hm6r9w6zgytyg` (CFA III)
- Resolved volume: `cmn4siluk0014jpby0diwytni` — **Asset Allocation**
- Tooltip: `Open Milven Notes for Asset Allocation`
- Matched published document: `02fbb62d-5508-4adb-aca4-6e019fcd36e8` — **Asset Allocation** (PUBLISHED, 95 pages)
- Opened URL: `/learning/module-notes-pdf/02fbb62d-5508-4adb-aca4-6e019fcd36e8?q=Forecasting+Fixed+Income+Returns`
- Viewer loaded actual PDF: canvas `1170×1655`, page `1 / 95`, search query prefilled, **4 result(s)** returned from the existing PDF text search, Fit Width available/active by default.
- Results tab remained on `/student/exams/result/cmxp2ru0c1ll0hzixay7ezxvv`; `scrollY` stayed `1550 → 1550`.
- Screenshot: `e2e-viewer-opened.png`.

### Actual My Mistakes entry → viewer

Production My Mistakes entry with topic **Financial Risks Faced by Institutional Investors**:

- Resolved volume: `cmn4silv50015jpbyul6iju9q` — **Portfolio Construction**
- Matched published document: `7aa1d952-27df-4d8f-9c69-1a3283736728` — **Portfolio Construction** (PUBLISHED, 123 pages)
- Opened URL: `/learning/module-notes-pdf/7aa1d952-27df-4d8f-9c69-1a3283736728?q=Financial+Risks+Faced+by+Institutional+Investors`
- Viewer loaded actual PDF canvas `876×1239`, page `1 / 123`; fallback PDF search ran.
- My Mistakes stayed at `/student/mistakes`, `scrollY 812 → 812`.
- Production response returned 8 View Milven Notes buttons on the first page of mistakes.
- Screenshot: `e2e-mistakes-viewer.png`.

### CFA Levels I / II / III

From `levels-evidence.json`:

| Level | Actual question | Question course / volume | Resolved document |
| --- | --- | --- | --- |
| CFA I | `cmpxn69dj01pmrjhxs0afxs21` | `cmls1hype0004g9rshicpoozk` / `cmn4shkw7000tjpby39s7hhp5` (Ethical and Professional Standards) | `b8278493-4834-4109-a5af-fa869aaea7ff` — Ethical and Professional Standards |
| CFA II | `cmqxriqpm00c0ijjz1088eddb` | `cmlth4mkt008em6r9xezk347u` / `cmn4si7km000vjpbywy7kpy5q` (Economics) | `e88bdf28-01fa-48fb-bc42-7fe4c4715fb6` — Economics |
| CFA III | `cmqgivl9g074bn3rqtai9zykj` | `cmlth7223008hm6r9w6zgytyg` / `cmn4silvp0017jpbyhtgd0llv` (Derivatives and Risk Management) | `3fe00fb8-c37d-43b0-98d9-c9ccb5b19380` — Derivatives and Risk Management |

Multiple-document volume check: CFA II Portfolio Management (`cmn4si7lm0012jpby8ohcnz61`) returned `status: choose` with both published docs `3583786d-603d-4fdd-ac3e-dfeeb1b10c28` and `1894c4d3-4c91-4875-991b-d7a088842518`.

### Verified page mapping behavior

The currently published production documents returned empty `pageMaps`, so live links correctly used the volume PDF plus topic search fallback. The verified-mapping path was tested with a page-map fixture using the actual CFA III question/topic (`cmn4t58ti01upjpby64dw57au`) and actual document `3fe00fb8-c37d-43b0-98d9-c9ccb5b19380`:

- Verified page map: pages `14–20` mapped to the question topic.
- Resolver output: `/learning/module-notes-pdf/3fe00fb8-c37d-43b0-98d9-c9ccb5b19380?page=14`.

The existing PDF viewer was then opened with a physical mapped page on the actual PDF and verified rendering:

- URL `/learning/module-notes-pdf/3fe00fb8-c37d-43b0-98d9-c9ccb5b19380?page=6`
- Page counter `6 / 87`; canvas `1170×1655`; actual PDF content rendered (not curriculum page number).
- Screenshot: `e2e-verified-page6.png`.

Unit tests also verify concept > topic > module map priority, reject out-of-range maps (including a hypothetical page 318 on an 87-page PDF), and never use the raw curriculum page as the PDF page.

### Missing, error and authorization handling

- Empty document list intercepted for actual question: exact message `Milven Notes are not yet available for this volume.`, no viewer/result tab opened.
- HTTP 500 intercepted: error modal `Unable to load Milven Notes` with error text and **Retry**; clicking Retry after clearing failure opened the correct viewer URL.
- Unauthorised access check: `test3@gmail.com` token requesting the CFA I Quantitative Methods document `1013cc40-1094-4373-b424-86aac032cb0a/pdf-access` returned **HTTP 403**. Existing viewer `pdf-access` authorization remains in force.

## Verification

- Frontend tests: **148 passed**
- Production build: **passed**
- No backend files, Prisma schema, database records, PDFs or academic content were modified.
- Screenshots/metrics: `e2e-result-page.png`, `e2e-viewer-opened.png`, `e2e-verified-page6.png`, `e2e-mistakes-viewer.png`, `e2e-metrics.json`, `levels-evidence.json`.
