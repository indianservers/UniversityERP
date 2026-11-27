# Faculty academic registration

The Faculty menu and the directory's Add Faculty button open `FacultyRegistration.html`. Supplying `?faculty_id=...` selects edit mode; the faculty ID is immutable. `FacultyProfile360.html` uses the same field and collection components with saved inputs disabled. Section links preserve the selected faculty and registration step.

## Shared implementation

- `faculty-profile-model.mjs`: field definitions, eight registration steps, canonical mappings, validation, completion, and experience calculation with overlapping intervals merged.
- `faculty-profile-editor.mjs`: common rendering and interaction for registration, editing and academic Profile 360.
- `faculty-profile-service.mjs`: common API access and browser draft storage.
- `faculty-registration.css`: responsive layout, stepper, profile preview and sticky actions.
- `faculty-academic.js`: directory presentation of the same saved academic records, including photos, skills, credentials and contacts.

The former attendance/payroll Profile 360 is preserved at `FacultyHRMProfile360.html`, linked from the HRM dashboard. No HRMS tables or services were removed.

## Storage and existing APIs

Creation and updates reuse `POST /api/faculty-hrm/manage`, `PUT /api/faculty-hrm/manage/{faculty_id}`, and `GET /api/faculty-hrm/manage/{faculty_id}`. The directory/master selectors use the existing list endpoint. Academic files reuse the authenticated document-vault upload and download endpoints.

The additive schema change is `faculty_profile_extended.AcademicData` (`LONGTEXT`, UTF-8), registered with school schema version `20261108_faculty_academic_v9`. Apply the existing company maintenance migration pipeline before deploying to other schools. School runtime requests do not execute schema changes. The guarded `scripts/migrate-faculty-academic-qa.py` applied this column only to the local synthetic QA school.

Existing identity, education and publication columns remain canonical. Extra academic metadata, skills, credentials, work history, photo and multiple emergency contacts are held in the extended profile. Updates run in the existing transaction. Qualification and publication rows are reconciled individually, preserving unchanged IDs. Omitted fields and collections are retained for compatibility with older clients. A revision token and row lock reject stale editor saves.

Drafts are stored in IndexedDB, scoped by host, signed-in account and faculty ID; they are browser-local, not active faculty records. Selected files remain in the browser draft until Save. Profile persistence and vault uploads are separate existing transactions: if an upload fails, the saved identity remains valid and pending files are retained for retry. Uploaded documents remain in the document vault when an attachment link or academic row is removed.

Credentials remain explicitly unverified; no external verification or citation service is assumed. Emergency contacts require the existing authenticated admin/faculty API roles and are not added to directory exports.

## Verification

- `node --test frontend/faculty-profile-model.test.mjs`
- `.venv/Scripts/python.exe -m unittest discover -s backend -p test_faculty_academic.py`
- `node scripts/test-faculty-registration.cjs` (real synthetic-school API and temporary records; guarded direct cleanup of its own test records after each run)

Browser coverage includes required-field validation, draft recovery, all steps, repeated academic records, photo/file upload, saved Profile 360, edit round trips, unchanged row IDs, stale updates, duplicate IDs, directory integration, unauthenticated access rejection and widths of 1672, 1280 and 390 pixels. Screenshots and the test result are under `artifacts/faculty-redesign/`.

The repository-wide UTF-8 source check and `npm run build` pass. The full build emits existing large-chunk size warnings.
