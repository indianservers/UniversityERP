# Attendance Intelligence delivery status

Entry: `frontend/AttendanceIntelligence.html`. Navigation is available from Attendance Analysis and shared attendance menus. All six views are distinct: Overview, Intelligence, Attendance Analysis, Student Intelligence, Students and Attendance Audit.

## Implemented backend workflows

- `AttendanceIntelligenceRouter.py` is included under the existing student attendance router at `/api/student-attendance/intelligence`.
- Tenant connections and authentication use existing ERP services. Administrators can see their institution; faculty see only explicit academic-year/class/section grants. Parent and unrelated roles are rejected. A class grant also grants the page through `ERP_User_Page_Access`; revoking a class immediately removes its data access.
- Institution risk thresholds persist with optimistic versions and audited changes.
- Follow-ups are append-only records with status, note, authorized assignee and due date. Complete history uses cursor pagination. No messages are sent automatically.
- Period correction requests preserve original/requested marks and a fingerprint of the locked class register and roster. A different administrator approves or rejects with a required review note. Approval invokes the existing class save in one transaction with monthly recalculation, review status and immutable event evidence. Stale, duplicate-reviewed, self-reviewed, ambiguous legacy-year or malformed source records are rejected.
- Existing class saves append before/after evidence when workflows are provisioned. Audit-storage failure rolls the attendance transaction back. The shared settings row serializes MAX(id)+1 legacy register writers to protect concurrent corrections.
- Explicit class/date calendar masks support holidays, short days and cancelled periods without inventing schedules. Coverage counts only explicitly configured dates before today in India. The administrator calendar interface lists configured expectations and records reasons for changes.
- Current subject labels are reused from the existing attendance subject configuration and labeled as current, not historical assignments.

## Calculations and interface

The scoped snapshot reuses the existing attendance summary and register tables. Its strict computation includes saved class/date configurations only, applies admission and withdrawal dates and explicit calendar exclusions, and preserves exact missed periods. Basic inactive/withdrawn roster history is included; historical class transfers cannot be reconstructed.

The shared frontend model computes weighted totals, class/section matrices, weekday and monthly patterns, period anomalies, repeated-period absences, recorded consecutive misses and deterioration across equal counts of recorded dates. All charts, risk lists and student grids use that same model. Monthly day totals remain separate and require whole-month boundaries for date filters. Unrecorded cells never become absence.

The six reference-inspired views include compact pastel KPI cards, navy navigation, a campus banner, blue tabs, ring/area/bar charts, risk badges, progress bars, class/period heatmaps, evidence drill-downs, a student period matrix, follow-up and correction forms, and an audit review workspace. AG Grid supplies search, sorting, multi-column sort with Shift, filtering, selection, pagination, resizing, reordering and column visibility. CSV and Excel exports respect the current filtered grid. Global filters are shareable in the URL; saved preferences are scoped to account and institution on the local device. Student filters persist across tabs. Mobile layout, keyboard tabs, skeletons, error retry and dark contrast are covered by browser tests.

## Deployment

The additive schema is included in `attendance_intelligence_schema.sql` and the existing schema catalogs. Existing school databases need initialization once; no production database was migrated during this task.

For a development installation with schema changes enabled, an administrator can use **Initialize attendance workflows** in the dashboard. Production safe mode deliberately rejects request-time DDL. Use company maintenance credentials and the existing deployment environment:

```powershell
.venv/Scripts/python scripts/migrate-attendance-intelligence.py --database SCHOOL_DB
```

The migration creates six workflow extension tables, seeds risk defaults, provisions the existing legacy academic-year columns and adds attendance lookup indexes only when equivalent indexes are absent. It does not copy attendance into a second register. MySQL DDL is not transactional; schedule schema maintenance appropriately. Then grant faculty classes from **Manage > Staff class access**, configure authoritative date expectations where submission coverage is needed, and review risk policy.

Administrators retain institution-wide access. Existing legacy attendance pages retain their existing authorization behavior; the stricter class-grant policy applies to the new intelligence endpoints. The original register save remains available for normal attendance entry, and its changes are audited rather than forced through the correction-request workflow.

## Validation

- 25 new backend tests use disposable real MySQL databases, including rollback, concurrency, approvals/rejections, self-review rejection, parent/faculty authorization, class grants, tenant separation, follow-up pagination, withdrawal/admission boundaries, calendar exclusions, ambiguous legacy records, settings conflicts and monthly missing data.
- Combined targeted backend regression: 36 passing tests, including existing period rollups, saved precision and parent attendance dates.
- Combined frontend calculation regression: 20 passing tests, including 13 intelligence cases for partial attendance, repeated P5, P1/P3 transitions, enrollment/calendar masks, missing data, zero denominators, thresholds, deterioration and export escaping.
- `scripts/run-attendance-intelligence-qa.py` serves the compiled frontend with real workflow endpoints against a disposable MySQL database. Auth identity and school reference metadata are test fixtures; attendance, corrections, settings, scopes, follow-ups and audits use real SQL transactions.
- `scripts/test-attendance-intelligence.cjs` checks all six desktop/mobile tabs, correction approval, faculty submission, follow-up persistence and escaping, policy updates, class authorization, CSV/Excel export, source switching, retained/shareable/saved filters, API failure/retry, stale-request handling, dark contrast, page overflow and uncaught browser errors.
- `npm run build` passes; repository-wide vendor-script and chunk-size warnings remain.
- Screenshots and exported QA files are in `artifacts/attendance-intelligence`. No QA data is embedded in production code or inserted into a real school database.

Run the compiled-browser suite by building the frontend, starting `.venv/Scripts/python scripts/run-attendance-intelligence-qa.py`, and then running `node scripts/test-attendance-intelligence.cjs` in a second terminal. The default QA address is loopback port 8247. Post to the loopback-only `/api/qa/shutdown` endpoint to stop the QA server gracefully and remove its isolated database.

## Genuine source limitations

The ERP does not provide an independent day-status dataset, historical placement intervals, recorded absence reasons, arrival timestamps, historical subject/teacher assignments or leave-weighting rules. These are disclosed, not fabricated. Monthly aggregates cannot supply daily calendars or individual absence dates. Expected submissions require an explicit calendar; current timetables are not projected backwards. PDF export and message sending are not added. Production deployment and a tenant-specific smoke test remain operational steps after migration.
