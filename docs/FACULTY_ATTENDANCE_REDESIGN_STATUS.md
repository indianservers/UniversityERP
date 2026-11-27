# Faculty Attendance production implementation

Implemented 10 November 2026. Existing unrelated working-tree changes were preserved; no commit, remote deployment, or institution attendance/payroll data rewrite was performed.

## Local rollout completed — 10 November 2026

- Applied the additive attendance migration and missing shared leave/audit/roster prerequisites to **31 registered local school databases**. The prerequisite path uses only CREATE TABLE IF NOT EXISTS; it does not seed leave entitlements or alter existing columns/values. Eighteen unregistered, sample, orphan or restore schemas were excluded.
- Fingerprinted all existing faculty, attendance, biometric, period, monthly, leave, policy, holiday and salary rows before migration and after verification. Every fingerprint matched. No school attendance, payroll, role or password record was changed.
- Restarted the verified school ERP backend on **127.0.0.1:8001**, with production-safe schema behavior and background reminder dispatch disabled. Unrelated applications on ports 8000 and 5174 were left running.
- Verified existing datasets in all 31 databases through daily, period, month aggregate, summary, trend, late-register, correction and enrollment services. Fifteen databases have faculty records. The one existing saved attendance row was reconciled against its stored status; existing salary records were retained.
- Verified the actual running LOCAL app: **11 authenticated HTTP checks returned 200**, all five page workspaces opened, no JavaScript errors, and no overflow at desktop/tablet/mobile sizes. The browser check used a single short-lived maintenance session for the existing administrator through the normal AuthRouter session factory; endpoint authentication dependencies remained active. The session was revoked immediately after the check, with no password or role changes.
- LOCAL (`management_software`) currently contains **zero faculty records**, so its dashboard correctly shows zero. Populated school datasets were verified separately through database-scoped services; no example attendance or employees were inserted.
- Frontend: `http://127.0.0.1:5218/FacultyAttendance.html?apiOrigin=http%3A%2F%2F127.0.0.1%3A8001`. The explicit API origin points this page at the restarted ERP backend without changing another application's configuration.

Local rollout evidence:

- `artifacts/faculty-attendance/local-migration-results.json`
- `artifacts/faculty-attendance/local-existing-data-service-checks.json`
- `artifacts/faculty-attendance/local-existing-data-browser.json`
- `artifacts/faculty-attendance/local-existing-data-desktop.png`
- `artifacts/faculty-attendance/local-existing-data-mobile.png`
- `logs/faculty-attendance-backend-local.out.log` / `.err.log`

Reusable local maintenance scripts: `scripts/apply-local-faculty-attendance-migrations.py --apply`, `scripts/verify-local-faculty-attendance-data.py`, and `scripts/verify-local-faculty-attendance.py` (the latter invokes the read-only browser checker).

## Populated read-only review — 10 November 2026

Open `http://faculty-review.localhost:8002/review` to review the actual Faculty Attendance page with **8 pre-existing faculty records** from **Local Approval Regression Academy** (`college_0ae1f060e5ca735b7d8752d4`). These records already existed before this task; no new sample faculty or attendance was inserted. This school was selected because its academic-year setup is already complete.

The review runs as a separate loopback process using the built frontend and real API handlers, with a process-local connection mapping to that single database. It does not change the LOCAL/master database configuration or restart the normal backend on 8001. The separate `.localhost` hostname keeps its maintenance authentication cookie separate from the normal local app.

Attendance marking is disabled in the page. All state-changing HTTP methods are rejected, and the connection wrapper rejects business writes and schema changes. Legacy CREATE TABLE IF NOT EXISTS calls are satisfied by checking that the table already exists, without executing DDL. Only the temporary existing-administrator review session and its normal authentication heartbeat are written; the session is revoked on graceful shutdown. Endpoint authentication dependencies remain active.

Verified all five workspaces, the eight displayed faculty rows, disabled editing, a rejected save request, no JavaScript or API failures, and no page overflow at 1672/768/390 pixels. Fingerprints of faculty, attendance, leave, punches, policy, holiday and payroll data still match their originals.

Evidence: `artifacts/faculty-attendance/populated-review-results.json`, `populated-review-data-integrity.json`, `populated-review-desktop.png` and `populated-review-mobile.png`. Launcher: `scripts/serve-faculty-attendance-review.py`; browser validation: `scripts/test-faculty-attendance-review.cjs`.

## Compact tabbed layout — 10 November 2026

The page now opens on Overview, with eight focused top-level tabs: Overview, Daily, Period Wise, Month Wise, Face Attendance, Biometric & Late, Insights and Corrections. Only the selected panel is visible. The KPI/analytics overview no longer stacks above the attendance register; insights and the correction queue each have their own panel. Monthly Calendar and Monthly Totals are separate sub-tabs.

Shared filters and register options are collapsed initially. Department, designation and status filters remain shared across panels. Existing DOM controls are moved rather than cloned, retaining handlers, selected filters and drafts. Long registers and mobile card lists scroll within bounded containers. KPI drilldowns open the Daily tab.

Updated `frontend/faculty-attendance-workspace.mjs` and `FacultyAttendance.css`, and added `frontend/faculty-attendance-layout.mjs`. The production frontend build passes. Live tab checks passed at 1672/768/390 pixels with no JavaScript errors or horizontal page overflow. The initial desktop overview measured 1513px in the browser check, compared with the prior 3261px full-page review capture. The updated 24-check editable workflow run passed in an isolated QA database, including independent correction approval, failed-save recovery and draft preservation across the new tabs. The populated read-only review remains on port 8002 with its existing eight faculty; no school data was altered.

Evidence: `artifacts/faculty-attendance/tabbed-layout-results.json`, `tabbed-overview-desktop.png`, `tabbed-overview-mobile.png`, and `tabbed-daily-desktop.png`. Validation scripts: `scripts/test-faculty-attendance-tabs.cjs`, the updated read-only review checker and production workflow checker.

## Delivered

- All five existing workspaces remain operational: daily, period presence, legacy monthly aggregates plus a dated calendar, face attendance, and biometric/late records.
- Premium responsive dashboard, institution frame, existing HRM links, working filters, confirmed-only KPIs, distribution, historical trend, audit activity, evidence-based insights and department comparisons.
- Missing records are Unmarked. Unsaved drafts never inflate confirmed counts. Approved leave and holidays remain distinct from absence; overlapping leave/manual marks remain visible conflicts.
- Daily selection, inline editing, pagination, keyboard/multiple-column sorting, column visibility, shared column resizing, CSV/print, mobile cards and a correction dialog. Daily auto-refresh runs every 30 seconds only while visible, on today's register, with no draft or active load.
- Existing HRM per-faculty start/end/grace settings drive lateness. Dated, authorized schedule exceptions support alternate shifts, half-day schedules, working/non-working days and approved late exemptions. Unknown half-day sessions require schedule review instead of inventing lateness. Overnight checkout punches on the following calendar date reconcile to the preceding shift. Invalid/duplicate/missing punches are reviewable; checkout is overdue only after shift end. Seconds beyond grace count as a positive late duration.
- Actual face enrollment/device-health summary with no templates, embeddings or hashes exposed. Failed sync records cannot mark faculty present; reapplication is idempotent. Existing face enrollment, unrecognized-scan and sync-audit workspaces remain linked. Scan-pair reports are explicitly analysis estimates, separate from official attendance/payroll.
- Saved attendance changes become correction requests, with original/revised status, times, period marks, remarks, reason, requester, independent reviewer, revision and timestamps. A different administrator must approve. Rejection preserves the original. Status-only corrections never freeze subsequent device punches. Raw device records are never overwritten by corrections.
- Correction and attendance events append to the existing `faculty_leave_audit` in the same transaction as each change. No duplicate audit system or duplicate faculty/attendance table was introduced.
- Required, scope-bound revision tokens protect daily, period, face-application and monthly saves. Sorted faculty locks coordinate with existing leave/payroll writers; an attendance coordinator also protects legacy numeric ID allocation across dates. Partial daily updates preserve omitted faculty; period edits preserve sessions beyond the displayed range. Conflicts return HTTP 409; a missing revision returns HTTP 428.
- Finalized salary records remain unchanged. Approved attendance corrections flag controlled payroll reconciliation. Pending corrections or unresolved approved payroll reviews block salary generation. Reconciliation records the finance outcome/reference and actor; it never silently alters a paid slip. Existing payroll deduction formulas remain in place; their late-time inputs now share the attendance policy calculation.
- Backend permissions restrict marking, schedule changes, decisions and payroll reconciliation to administrators. Faculty can read their own attendance and request their own corrections. Tenant isolation continues through the existing connection/authentication architecture.

## Files changed

Existing files updated:

- `backend/FacultyHRMRouter.py`: existing routes delegate to the transactional attendance service; policy-based late-register/payroll inputs; attendance-scoped metadata; payroll readiness guard; additive setup integration.
- `backend/management_software_schema.sql`: appended additive workflow schema; existing SQL retained.
- `backend/test_faculty_leave_overlap.py`: updated attendance test dependencies for the extracted service; leave behavior assertions retained.
- `frontend/FacultyAttendance.html`, `FacultyAttendance.js`, `FacultyAttendance.css`: page design and working controls.
- `frontend/faculty-attendance-usability.mjs`: Unmarked mobile status, permissions, filters and preserved draft behavior.
- `frontend/faculty-attendance-domain.mjs`, `faculty-attendance-domain.test.mjs`: confirmed-status calculations and coverage.
- `frontend/FaceAttendanceViewer.js`: existing face-apply caller now supplies a revision, handles offline queuing and reports pending correction conflicts.

New supporting files:

- `backend/faculty_attendance_domain.py`
- `backend/faculty_attendance_service.py`
- `backend/FacultyAttendanceWorkflowRouter.py`
- `backend/faculty_attendance_schema.sql`
- `backend/faculty_attendance_migrations.py`
- `backend/test_faculty_attendance_workflows.py`
- `frontend/faculty-attendance-workspace.mjs`
- `scripts/migrate-faculty-attendance.py`
- `scripts/serve-faculty-attendance-qa.py`
- `scripts/test-faculty-attendance-production.cjs`

The earlier static layout smoke script remains available, but the live browser test supersedes its validation evidence.

## Database and API compatibility

Existing attendance, biometric, leave, timetable, HR policy and salary tables remain authoritative. New tables contain workflow metadata only:

- `faculty_attendance_write_lock`: transaction coordinator for legacy ID allocation and attendance writers.
- `faculty_attendance_corrections`: review state, original/proposed data and payroll reconciliation metadata.
- `faculty_attendance_schedule_overrides`: dated exceptions supplementing existing `faculty_hr_policies`.

Existing route paths remain unchanged. Daily, period and monthly reads now return `revision`; writes must return it as `expected_revision`. The existing Face Attendance Viewer caller was updated too. Android `/face-attendance` sync contracts and tokens are unchanged. Daily writes now merge supplied faculty instead of deleting the entire date. A saved-status change queues review rather than bypassing correction approval. The face-apply response retains the `updated` count and adds explicit `written` / `correction_ids`.

New routes are under `/api/faculty-hrm/attendance`: `corrections`, `corrections/{id}/decision`, `corrections/{id}/payroll-review`, `schedule`, `intelligence` and `face-health`.

## Deployment

Deploy the backend and updated frontend together. For each existing institution database, provision the additive metadata with company maintenance credentials before enabling the new workspace:

```powershell
.venv\Scripts\python scripts\migrate-faculty-attendance.py --database SCHOOL_DB
```

The migration is idempotent and does not rewrite attendance, punches, leave or salary records. New-school schema/setup includes it. School runtime accounts perform no DDL in production safe mode. Restart the application workers after deployment and confirm that the day endpoint returns a 64-character revision. Older write clients without a revision will receive HTTP 428 and must be updated; this precondition is deliberate concurrency protection.

The migration was exercised twice on a disposable real MySQL database while verifying that saved attendance and paid salary values remained intact. It was not applied to an external production institution in this session.

## Validation

- **216 backend tests passed** across attendance workflows, leave workflows/overlaps, face-token contracts, face-registry removal and safe-mode reads. These include real MySQL transactions in generated disposable databases, parallel writers, rollback on audit failure, retry idempotence, independent approvals, finalized-payroll review, salary-generation guards, failed/repeated face applications, policy grace, half-day schedules, next-calendar-date overnight checkout, academic-year/month-end scope and tenant-scoped authorization.
- **52 JavaScript tests passed**, including default-Unmarked normalization, confirmed/draft separation, status reconciliation, scan coverage and payload handling.
- **23 live browser checks passed** using the built frontend, a running FastAPI server and real MySQL writes in a disposable tenant. No attendance API response was mocked; only the deliberate network-failure test injected a 503. QA identities are supplied by the isolated harness, while the normal role checks run on the endpoints.
- Live browser checks exercised correction submission, approval by a second administrator, save/reload persistence, stale-save draft retention, network failure/retry, duplicate-click protection, lazy tab loading, real trends/calendar, CSV export, navigation targets, teacher read scope/write denial and all five workspaces.
- No JavaScript page errors. No page overflow at **1672, 768 or 390 pixels**. Desktop and mobile screenshots were generated and visually inspected.
- Production frontend build and encoding check pass. Existing large-bundle warnings remain.

Reproduce backend tests from `backend`:

```powershell
..\.venv\Scripts\python -m unittest test_faculty_attendance_workflows test_faculty_leave_workflows test_faculty_leave_overlap test_face_attendance_token_only test_face_attendance_registry_removal test_auth_safe_mode_reads -q
```

Reproduce the live browser run from the repository root (start the QA server in one terminal, run the browser test in another):

```powershell
.venv\Scripts\python scripts\serve-faculty-attendance-qa.py
node scripts/test-faculty-attendance-production.cjs
```

The QA server binds loopback port 8251 and owns only a generated `erp_leave_test_<random>` database. Its shutdown endpoint disposes of that database. It never writes test attendance into an institution database.

Evidence:

- `artifacts/faculty-attendance/production-results.json`
- `artifacts/faculty-attendance/production-desktop.png`
- `artifacts/faculty-attendance/production-mobile.png`
- `logs/faculty-attendance-backend-tests.log`
- `logs/faculty-attendance-build.log`

## Data and verification limits

- Physical Android/scanner hardware was not operated. Existing token/registry contracts and server/database workflows were tested; production device connectivity still depends on the institution's devices and configuration.
- Working-day percentages require a configured calendar/weekly-off policy or dated working-day overrides. Unknown calendar dates remain explicitly unknown. Payable days are not inferred from unknown dates or scan counts.
- The existing timetable stores assigned teacher/class/subject slots, not substitute or teaching-completion events. Those unsupported facts are not fabricated; period attendance continues to mean faculty presence, including during free teaching periods.
- Raw biometric rows contain calendar date/time without a reliable in/out direction field. Valid earliest/latest evidence is shown, with duplicate, invalid, missing and overdue-punch exceptions. Face scan pairing remains an analysis estimate.
- Historical department moves or policy versions absent from the source data are not reconstructed. Existing effective HR policy settings and audited dated exceptions are used. Legacy monthly manual totals remain a separate register from dated calendar totals, with reconciliation information.
- Audit history is append-only through the application service and API. No claim is made that a database administrator cannot alter database contents.
