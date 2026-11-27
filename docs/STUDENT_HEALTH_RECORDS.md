# Shared student health records

Open Students → Student Health Records, select an existing student, and use the Health Records tab. This supports both day scholars and hostellers.

The page retains the central health profile, allergies, medications, vaccinations and sick-room visits. Dated health notes add a category, observation date, optional follow-up date, author and recorded timestamp. Existing notes remain in an append-only history with pagination. Blank notes, future observation dates, invalid categories and follow-up dates before the observation are rejected.

Notes refer to the canonical student ID; no student identity is duplicated. Hostel medical and emergency notes are displayed read-only from the existing hostel profile. The Hostel health list links to this shared student page. Access follows the existing administrator-only student wellbeing API permissions.

Switching students clears and disables the previous health form until the newly selected student's records load. Responses from an earlier selection cannot replace the current student's note history.

## Deployment

Apply `backend/migrations/20261106_student_health_notes.sql` explicitly for production. Production-safe mode does not create wellbeing tables at request time. This migration adds only the student health notes table; existing wellbeing tables must already be installed.

## Verification

Four dedicated unit checks cover blank notes, date ordering, unknown students and production-safe schema behavior. Fourteen QA API checks passed; the canonical student count remained 72. Browser testing saved a note for a day scholar and verified its author/history. The final cache-busted page was rechecked after the loading guards were added.

Evidence: `artifacts/student-health-notes-qa.json` and `artifacts/student-health-notes-browser.jpg`.

### Browser end-to-end retest — 2026-11-07

Used synthetic QA School 02 students C6B01 (day scholar) and C6A03 (hosteller). Added and reloaded a day-scholar note with follow-up. Followed Hostel → Health records for C6A03, added a dated note, then verified it in Students. Added another note and saved the central health profile from Students, reopened through Hostel, and verified both notes and the same profile value. Existing Hostel medical/emergency notes also appeared. Switching back to C6B01 showed only that student's history and hid Hostel notes.

Blank and invalid-chronology submissions did not add records. Improved the form to explain these errors before submission. Fixed stale browser caching of the Hostel script that previously hid the new health links; advanced both affected page script versions.

Screenshots: `artifacts/health-e2e-hostel-shared.jpg` and `artifacts/health-e2e-day-scholar.jpg`. Production frontend build and 17 relevant backend tests passed after the fixes.
