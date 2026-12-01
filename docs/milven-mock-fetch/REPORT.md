# Milven Mock Exams Fetch Fix

## Status

Implemented on branch `fix/milven-mock-fetch`, based on production `main` at `18e0223`.

## Confirmed Root Cause

The frontend request was correct. The failure was caused by an invalid Prisma selection in the backend student endpoint.

- Endpoint: `GET /api/exams/mock/me/scheduled`
- Authentication: `Authorization: Bearer <student JWT>`
- Student scope: `req.user.id`
- HTTP status before fix: `500`
- Sanitised response:

```json
{
  "error": "Failed to fetch scheduled mock exams",
  "detail": "Invalid prisma.mockExam.findMany() invocation: Unknown field `name` for select statement on model `User`."
}
```

The query selected:

```js
scheduledBy: { select: { name: true } }
```

The `User` model has `id`, `email`, `firstName` and `lastName`, but no `name` field. Prisma rejected the query before reading rows, so the request failed even when the student had no assignments. The frontend then displayed the error toast and fell through to the empty state because `mockExams` remained `[]`.

## Backend Fix

`apps/server/src/routes/exams.js`

Changed the scheduled-by selection to real User fields:

```js
scheduledBy: { select: { id: true, email: true, firstName: true, lastName: true } }
```

No schema, migration, assignment, attempt, question, scoring or API contract changes were made.

## Frontend Fix

`apps/web/src/pages/student/StudentMilvenMocks.jsx`

- Preserved the existing `/api/exams/mock/me/scheduled` request and response shape (`data.mockExams`).
- Added distinct loading, success, empty and error states.
- Added skeleton cards using the existing shadcn `Card` and `Skeleton`.
- Added a shadcn-styled error Alert containing:
  - `Unable to load mock exams`
  - `We couldn't retrieve your assigned mock examinations. Please try again.`
  - Retry button.
- Empty state now renders only after a successful request with zero exams.
- Failed requests do not clear previously retrieved data.
- Retry reuses the existing retrieval operation.
- Initial requests are deduplicated through a shared in-flight request so React StrictMode does not issue duplicate GET calls.
- Mounted-state guards prevent stale responses from updating an unmounted page.
- Displayed administrator name falls back to email when first/last name are unavailable.

New component:

- `apps/web/src/components/ui/alert.jsx` using the existing shadcn/CVA/`cn` architecture. No new UI library was introduced.

## Administrator Assignment Verification

- Admin endpoint `GET /api/exams/mock/scheduled` returned `200`.
- Existing scheduled records were returned with course, session exams and the scheduler relation.
- No existing assignments were changed.
- Course-based assignments remain stored against the assigned student and CFA course.
- Unauthorized detail access with a different student returned:

```json
404 {"error":"Mock exam not found"}
```

## Student Retrieval Verification

The corrected endpoint returned `200` for assigned students:

- Assigned student retrieved `Mock Exam Level 1`.
- Scheduler displayed as `admin@milven.finance`.
- Expired exam showed the existing expiry notice and the Start button was disabled.
- Isolated fixtures verified upcoming, available, missed/expired and completed states.
- Available exam start endpoint returned `200` and created the attempt according to existing rules.
- Completed fixture displayed session scores `72%`, `78%` and overall `75%`.
- Temporary fixtures were removed after testing.

## UI State Verification

- Loading: 20 skeleton elements rendered with `aria-busy="true"`.
- Success: assigned mock displayed using the existing card layout.
- Empty: correct empty copy shown only after a successful empty response.
- Error: error panel shown with no empty-state message.
- Retry: after unblocking the API, the Retry request returned `200` and restored the assigned mock list.

## API Request Behaviour

- One real GET for `/api/exams/mock/me/scheduled` on initial load.
- One CORS preflight `OPTIONS`.
- No repeated initial GET from React StrictMode after the deduplication fix.
- No polling introduced.
- No rate limits or security checks disabled.

## Tests

- Web tests: `58 passed`, `0 failed`.
- Server tests: `152 passed`, `8 skipped`, `0 failed`.
- Production build passed:
  - `index-2-4aapAv.js` `4,297.56 kB` (`1,257.84 kB` gzip)
  - `index-DHJZJbQ4.css` `173.66 kB` (`33.91 kB` gzip)

New regression test:

- `apps/web/test/milvenMocks.test.mjs`
  - Valid administrator fields are selected.
  - Loading, empty, success and error states are distinct.
  - Retry is present.
  - Initial request deduplication and data preservation are enforced.

## Files

- `apps/server/src/routes/exams.js`
- `apps/web/src/pages/student/StudentMilvenMocks.jsx`
- `apps/web/src/components/ui/alert.jsx`
- `apps/web/test/milvenMocks.test.mjs`
- `docs/milven-mock-fetch/`

## Screenshots

### Assigned exams retrieved

![Assigned exams](assigned-success.png)

### Loading state

![Loading state](loading-state.png)

### Empty state

![Empty state](empty-state.png)

### Failed request

![Failed request](error-state.png)

### Retry success

![Retry success](retry-success.png)

### Availability states

![Availability states](availability-states.png)
