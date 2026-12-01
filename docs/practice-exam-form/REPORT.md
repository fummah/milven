# Simplify Create Practice Exam Form

## Status

Implemented on branch `feature/simplify-practice-exam-form-final`, based on production `main` at `18e0223`.

Only the student-facing Create Practice Exam dialog was changed. Backend, database, API contract, scheduling, timers, question generation, permissions and the other examination forms were not modified.

## Form Changes

- Removed Learning Module(s).
- Removed Topics (optional filter).
- Removed the related labels, dropdowns, placeholders and spacing.
- Removed stale module/topic form values from the dialog initialisation and course change.
- Renamed `No of Questions` to `Number of Questions`.
- Set the dialog width to `560`.
- Added scoped compact spacing only to `practice-exam-modal`.

Final layout:

1. Course - full width
2. Volume(s) - full width
3. Question Type | Difficulty
4. Number of Questions | Time Limit (min)
5. Exam Start Time - full width
6. Footer: Cancel | Create Exam

## Generation Behaviour

- No volume selected: no `topicIds` are sent, preserving course-wide question selection.
- One or more volumes selected: all topics belonging to those volumes are derived from the loaded course data and sent as `topicIds`.
- Module filters are no longer sent.
- Topic filters are no longer sent directly.
- The existing `POST /api/exams/custom` contract remains unchanged.
- Question type, difficulty, number of questions, time limit, start time and course selection continue using the existing values.

## Verification

Browser verification used the real student Create Practice Exam dialog and inspected the network request payloads.

| Scenario | Result | Payload evidence |
| --- | --- | --- |
| Entire course, Easy MCQ, Level I | `201` created | No `topicIds`; `difficulties: ["EASY"]`; `questionType: "MCQ"` |
| Single Volume, Medium MCQ, Level I | `201` created | `topicIds` contained all 37 topics in Quantitative Methods |
| Multiple Volumes, Hard MCQ, Level I | `201` created | `topicIds` contained all 67 topics across Quantitative Methods and Economics |
| Vignette MCQ, Medium, Level II | `201` created | `questionType: "VIGNETTE_MCQ"`; no volume/topic filter |
| Constructed Response, Level III | `201` created | `questionType: "CONSTRUCTED_RESPONSE"`; no volume/topic filter |

Additional checks:

- No Learning Module or Topics labels were present in the modal.
- No hidden module/topic values appeared in the request.
- No validation errors were caused by the removed fields.
- Desktop modal width: `560px`; no horizontal overflow.
- Mobile `390x844`: seven fields stacked correctly, footer remained visible, no horizontal overflow.
- All test exams and the temporary Level II test user were removed after verification.

The existing CFA III question pool has no `LEVEL3` Vignette MCQ questions, so Vignette MCQ creation was verified with a temporary Level II student. Constructed Response was verified on Level III.

## Tests

- Web tests: `55 passed`, `0 failed`.
- Production build passed: `index-BRJQzGpp.js` `4,292.30 kB` (`1,256.10 kB` gzip), `index-DvlMdVvt.css` `172.26 kB` (`33.59 kB` gzip).

New regression test:

- `apps/web/test/practiceExamForm.test.mjs`
  - Hidden module/topic fields remain absent.
  - The compact field order and labels remain present.
  - Volume selections still derive eligible topic IDs for the API.
  - Hidden values are not read from the form payload.

## Files

- `apps/web/src/pages/student/StudentExams.jsx`
- `apps/web/src/index.css`
- `apps/web/test/practiceExamForm.test.mjs`
- `docs/practice-exam-form/`

## Screenshots

### Verified active Create Practice Exam dialog

![Create Practice Exam final](create-practice-exam-final.png)

### Additional responsive evidence

![Create Practice Exam desktop](create-practice-exam-desktop.png)

![Create Practice Exam mobile](create-practice-exam-mobile.png)
