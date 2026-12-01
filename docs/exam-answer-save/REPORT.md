# Mock-Exam Answer Save Fix

## Status

Verified locally on branch `fix/exam-answer-save`. Production remains on `3f71a8a` until this branch is committed, pushed, and deployed.

## Root Causes

1. Answer save returned `402 Payment Required` for exam attempts whose subscription check was not applied when the attempt was started.
   - `POST /api/exams/attempts/:attemptId/answers` used `maybeRequireSubscription(prisma)`.
   - Mock-exam start uses `requireAuth()` only.
   - The frontend received no saved answer, but retained the optimistic radio selection.

2. Answer save and submit used inconsistent access rules.
   - `POST /api/exams/attempts/:attemptId/submit` also required an active subscription.
   - A student could enter the exam but could not save or submit.

3. The UI showed `Answered` and progress from optimistic selection rather than confirmed persistence.
   - Failed saves left the selected option checked.
   - The progress count could advance even when the POST failed.
   - There was no visible failed-save status or retry action.

4. Constructed-response drafts were never posted.
   - `ExamTake` passed `onBlur` to `RichTextEditor`, but `RichTextEditor` did not accept or call an `onBlur` prop.
   - The editor emitted `onChange` only, so losing focus never invoked the answer-save handler.

5. Constructed-draft submission guard was broken.
   - `saveAllConstructedDrafts()` did not return a boolean.
   - `submit()` checked `if (!draftsSaved)`, so the guard always treated a successful draft save as a failure.

## Changes

### Backend

`apps/server/src/routes/exams.js:794`
- `POST /api/exams/attempts/:attemptId/answers` now requires authentication only.
- Attempt ownership is still enforced with `attempt.userId !== req.user.id` returning `404`.

`apps/server/src/routes/exams.js:902`
- `POST /api/exams/attempts/:attemptId/submit` now requires authentication only.
- Scoring, question ordering, timers, ownership, and attempt state remain unchanged.

This is limited to saving answers and submitting existing attempts. Creating and starting direct practice exams still use the existing subscription checks.

### Frontend

`apps/web/src/pages/ExamTake.jsx`
- Added per-question `saving`, `saved`, and `error` states.
- Added visible `Saving...`, `Save failed`, and `Retry` controls.
- Kept the selected option or constructed draft visible after failure.
- Exposed progress and `Answered` only after confirmed persistence.
- Added sequence guards so rapid answer changes settle on the latest selection.
- Added `retryAnswerSave` for MCQ and constructed answers.
- Removed the extra GET after each answer save; the POST response updates local attempt state.
- Made vignette group `Answered` require every child answer to be confirmed.
- Waits for in-flight answer saves before submission.
- Blocks submission when any answer save is still failed.
- Saves constructed-response drafts before submission and timed auto-submission.
- Returns `true`/`false` from `saveAllConstructedDrafts()`.

`apps/web/src/components/RichTextEditor.jsx`
- Added optional `onBlur` support.
- Calls `onBlur` with the current editor HTML, including the latest typed value.
- Preserves existing `onChange` behavior for all other editor users.

## Endpoint Evidence

### Before the fix

```http
POST /api/exams/attempts/:attemptId/answers
Authorization: Bearer <student token>
Content-Type: application/json
```

```json
{
  "questionId": "cmq5jt0tb03qkcee6hmm0em6y",
  "selectedOptionId": "cmq5jt0te03qmcee61v8wh19g"
}
```

Response:

```http
402 Payment Required
{"error":"Subscription required"}
```

### After the fix

MCQ payload:

```json
{
  "questionId": "cmpwu6k7d009brjhxyc3decyp",
  "selectedOptionId": "cmpwu6k7g009drjhx4kd70pdh"
}
```

Constructed payload:

```json
{
  "questionId": "cmqgiqf8g073tn3rqd7qfoam3",
  "textAnswer": "<p>Constructed draft persisted across failure and refresh.</p>"
}
```

Vignette child payload:

```json
{
  "questionId": "cmqxlu2b2000iijjzg8do4kti",
  "selectedOptionId": "cmqxlu2b5000jijjzwdwa7xma"
}
```

Verified responses: `200` with the saved answer; refresh reads the same selected option or text back.

Ownership check: another authenticated student posting to the same attempt receives `404 {"error":"Attempt not found"}`.

Submit:

```http
POST /api/exams/attempts/:attemptId/submit
Authorization: Bearer <student token>
```

Verified: `200`; result modal opened and no subscription was present.

## Browser Verification

- MCQ save: `2/6` to `3/6`; failed save did not advance progress; retry advanced to `5/6`; refresh preserved `6/6`.
- Rapid MCQ changes: final selected option persisted; earlier request did not overwrite it.
- Submit guard: blocked while a save was failed and sent no `/submit` request; after retry, `/submit` returned `200`.
- Vignette: four-child item set stayed `0/1` until every child was confirmed, then `1/1`; child failure showed Retry and preserved the selected option across refresh.
- Constructed response: failed save retained the editor text, Retry persisted it, and refresh restored it.
- Timed auto-submit: an unsaved constructed draft was POSTed first, then `/submit` returned `200`; the database showed `SUBMITTED` with the draft text stored.
- Mobile `390x844`: failed constructed save showed the retained draft and Retry with no horizontal overflow.

## Tests

- Web: `54 passed`, `0 failed`.
- Server: `153 passed`, `8 skipped`, `0 failed`.
- Production build: `index-Be5tIC_B.js` `4,296.44 kB` (`1,257.20 kB` gzip), `index-DxceA-3e.css` `172.13 kB` (`33.56 kB` gzip).

New regression coverage:

- `apps/server/test/examAnswerSave.integration.test.mjs`
  - Saves an answer with no subscription.
  - Confirms the selected option is persisted.
  - Confirms another user cannot save to the attempt.
  - Confirms submit succeeds with no subscription.
- `apps/web/test/examAnswerSave.test.mjs`
  - Confirms confirmed-only answering and retry controls.
  - Confirms constructed-draft return values and submission guards.
  - Confirms save/submit routes no longer use subscription middleware.

## Screenshots

### MCQ

![MCQ save failed](mcq-save-failed-desktop.png)

![MCQ save confirmed](mcq-save-confirmed-desktop.png)

### Vignette

![Vignette save failed](vignette-save-failed-desktop.png)

![Vignette save confirmed](vignette-save-confirmed-desktop.png)

### Constructed Response

![Constructed save failed](constructed-save-failed-desktop.png)

![Constructed save confirmed](constructed-save-confirmed-desktop.png)

### Mobile

![Constructed save failed on mobile](constructed-save-failed-mobile.png)

## Test Data

Local E2E exams and attempts used for verification were removed after testing. Temporary test tokens and screenshots remain only under the local temp folder and this report folder.
