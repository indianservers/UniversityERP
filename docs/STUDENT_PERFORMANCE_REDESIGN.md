# Student performance intelligence

## Completed workspace

`StudentPerformance.html` provides seven linked views with one student, academic year and selected assessment set. Multi-exam selection supports search, select all, clear, removal, explicit comparison order and tab persistence. Previous/next student controls invalidate stale analysis. All legacy charts, Subject Battles, Marks Table, Growth Engine, Benchmarks, Risk Matrix and Deep Insights remain in the advanced analysis library.

The workspace uses actual subject maximum marks. Each assessment is normalized independently. Selected-exam mean is descriptive and unweighted; percentage changes use percentage points. Explicit missing/absent/exempt state is hydrated from the existing marks workspace before analysis. Numeric zero remains a genuine mark. Partial results are labeled and cannot produce overall grades or forecasts. Topic mastery and validated prediction confidence are not inferred from subject marks.

## Files changed in this completion

- `frontend/StudentPerformance.html`, `StudentPerformance.js`, `StudentPerformance.css`: cohort KPIs, validation errors, goal/communication dialogs and print styling.
- `frontend/student-performance-workspace.mjs`, `student-performance-domain.mjs`: shared cohort/context calculations and integration.
- `frontend/student-performance-followup.mjs`: structured goals, task editing and confirmed parent communication.
- `frontend/student-performance-report.mjs`: paginated export using the existing html2pdf runtime.
- `backend/ExamsMarksRouter.py`: hydrate explicit marks-entry state for single-student analysis.
- `backend/FacultyHRMRouter.py`, `student_performance_plan.py`: typed plan validation, scoped task reads, persistence and role boundaries.
- `backend/MegaCommunicationRouter.py`: exact-student preview, registered contact verification and confirmation guard.
- `backend/migrations/20261110_student_performance_plan.sql`: one additive existing-task-table column.
- `frontend/student-performance-domain.test.mjs`, `backend/test_student_performance_followup.py`, `scripts/test-student-performance.cjs`, `scripts/test-student-performance-live.cjs`, `scripts/student-performance-live-data.py`: regression and live validation coverage.

## Cohort comparisons

Existing `/marks/class-browser` supplies each selected exam's cohort once. The domain module computes class and section rank, percentile, averages, top-decile means, subject rank and subject benchmarks. Rank progression follows selected assessment order.

Eligibility requires a complete present result (Pass or Fail) and an identical subject/maximum-mark signature. Missing, absent, exempt, structurally different and incomplete results are excluded. Competition rank uses 1, 1, 3 tie handling. Percentile is the midrank empirical distribution: `100 * (count below + half of equal scores) / eligible count`. A single eligible student therefore has percentile 50. No cohort rank is invented for an ineligible result.

Historical comparisons use the **current active roster**, which is identified in the UI and PDF. Historical enrollment snapshots are not supplied by the existing service.

## Structured goals and interventions

The existing Faculty HR workflow task is the persistence unit. Its additive `PerformancePlanJSON` column stores a validated, versioned plan; there is no separate task table or task API.

Structured fields include student/year/class/section, overall and subject targets, baseline examination and score, target examination, responsible teacher (existing task owner), start date, target date, review date/frequency and completion evidence. The page supports save/edit, restoration after reload, task status updates, owner/priority/due-date/notes/evidence editing, completed/pending/overdue/upcoming-review counts, and subject goal achievement. Before/after evaluation uses the chosen baseline and target assessment, not an arbitrary latest result. It does not claim causal attribution.

`GET /faculty-hrm/workflow/board?source=...` returns the complete source-scoped task list, avoiding the unrelated global board's 80-task limit. Existing short source keys are retained; long identifiers use a bounded SHA-256-derived scope. `POST/PUT /workflow/tasks` accept optional `performance_plan`; generic task edits preserve stored plan metadata. Structured tasks cannot be reassigned across students/years. The server verifies the student's active class/section association, date ordering and target bounds.

Admin/faculty access remains available. Exam managers may read source-scoped student tasks and create/update validated student plans, but cannot access the unrestricted HR board or alter unrelated HR tasks. Existing server role checks remain in force.

### Migration

The additive column is provisioned through `ensure_faculty_hrm_tables` / `database._ensure_columns`. Production-safe mode performs no runtime DDL. Before deploying to such an installation, run the normal company schema repair/provisioning workflow, or apply `backend/migrations/20261110_student_performance_plan.sql` once with maintenance credentials. Initial implementation validation applied the additive column only in QA. The subsequent user-authorized local deployment also applied it to the configured application database, `management_software`, with the original student, marks and task row counts preserved.

## Parent communication

The page calls the existing Mega Communication examination-result preview with a **student ID filter**. It shows that student's registered parent contact, a choice of portal/WhatsApp/SMS/email and an editable performance/plan summary. A required confirmation checkbox precedes queuing; Cancel creates no communication row.

The existing `/mega-communication/queue` handles persistence and downstream delivery. A performance-source request requires explicit confirmation, exactly one parent recipient and one supported channel. The server revalidates the registered contact for that student/examination and channel. The UI says queued, rather than claiming delivery. Communication permissions remain admin-only; unavailable channels or permission failures are visible.

No WhatsApp, SMS, email or portal notification was dispatched during validation. A uniquely tagged **draft** was persisted to the real QA queue, verified directly in MySQL, then deleted through the existing queue service. The browser confirmation/queue flow was additionally exercised with fixture APIs.

## PDF export

The detailed export still uses the existing local html2pdf runtime. All ten legacy charts are rendered at a fixed print size, with readable print colors, then restored to their screen layout. The new paginated renderer includes selected-exam totals, normalized subject comparisons, class/section ranks, percentile policy, review priorities, persisted goals/interventions and completion evidence.

Report tables are partitioned along both axes for long journeys. Page headers/footers and explicit chart pages prevent clipped tables or split chart panels. Shared table/grid embellishments are disabled for report content. Actual single- and multi-exam downloads were generated, inspected with Poppler and visually reviewed after correcting the inherited clipping and low-contrast issues.

## Validation results

Production build, UTF-8 source checks, Python compilation and changed-file whitespace checks pass. Vite retains its existing classic-script and large-chunk warnings. Both real PDFs were rendered with Poppler and all 23 pages were reviewed for pagination, chart contrast and clipping.

- **15 Node domain tests pass**: selection/normalization, missing/absent/exempt/unpublished records, zero, different structures/maxima, growth/volatility, regression prerequisites, scenario mathematics, competition rank/ties, percentile, cohort exclusions, and goal achievement against the correct target exam.
- **15 Python tests pass** across student analysis, structured follow-up, existing cohort missing-mark regression and communication workspace tests. Coverage includes Unicode plan round-trip, date/target validation, scope compatibility, role restrictions, confirmation rejection, invalid-recipient rejection before insertion and existing-queue draft creation.
- **Fixture browser acceptance passes**: seven tabs; 1/2/5 exams; select/remove/clear; student/year changes; tasks; canceled versus explicitly confirmed parent communication; CSV; PDF assembly; mobile/tablet; themes; zero browser exceptions.
- **12 live acceptance checkpoints pass** with real cookie authentication and HTTP requests through Vite -> FastAPI -> the existing synthetic QA MySQL tenant. No API routes, authentication or PDF exporter were mocked. Checks reconcile every selected assessment's obtained/maximum/percentage with a direct DB read, compare eligible cohorts, save/read structured goals, persist intervention completion/evidence, restore after reload, load registered parent preview, persist/verify a draft queue item, enforce role/confirmation boundaries, download real single/multi PDFs, and inspect desktop/tablet/mobile layouts.
- Only temporary workflow tasks and a draft queue item were created for live acceptance; they were removed by their exact returned IDs. Existing marks, students and parents were not modified.
- Live evidence: `artifacts/student-performance-live/results.json`, `persisted-plans.json`, `persisted-draft-queue.json`, viewport screenshots and rendered PDF review pages. QA-only PDFs: `output/pdf/student-performance-single-live.pdf` and `student-performance-multi-live.pdf`.

### Repeatable checks

```powershell
node --test frontend/student-performance-domain.test.mjs
# From backend with the project virtual environment:
../.venv/Scripts/python.exe -m unittest test_student_performance_followup test_student_performance test_cohort_missing_marks test_communication_workspace
# Fixture browser test requires Playwright and a running Vite server:
node scripts/test-student-performance.cjs
```

The guarded live helper uses only the already provisioned synthetic tenant (`settings.test_only=true` on loopback MySQL):

```powershell
.venv/Scripts/python.exe scripts/student-performance-live-data.py migrate
.venv/Scripts/python.exe scripts/student-performance-live-data.py fixture
# Run scripts/serve-inventory-cash-qa.py on 8012 and Vite with VITE_API_TARGET=http://127.0.0.1:8012.
# Set STUDENT_PERFORMANCE_URL to that Vite origin (the recorded run used port 5244).
node scripts/test-student-performance-live.cjs
```

`PLAYWRIGHT_MODULE` can specify the installed Playwright module. The live script reads the existing local QA manifest without printing passwords. It never calls queue process/send. Tests must not be repointed to a production school.

## Genuine data/service limits

- Exam dates/categories, assessment weightages and grade-policy version histories are not exposed by the reused endpoints. Sequence stays explicitly user-controlled; no official weighted aggregate is invented. Duplicate exam names cannot be distinguished by APIs that identify assessments by name.
- Current active enrollment is available; historical cohort membership is not. Rank labels explain this limit.
- Topic/question mapping, validated predictive probabilities, extended photo/profile fields and connected attendance evidence remain outside the supplied analysis response. These are not fabricated.
- The existing staff analysis endpoints authorize admin/exam-manager review; they do not expose a distinct parent-publication flag. Parent communication remains an explicit admin-reviewed action through the existing queue.
- Live provider delivery to real parents was intentionally not tested. Delivery depends on the school's existing configured providers and workers; the queue and its status remain the source of truth.

Unrelated working-tree changes were preserved.


## Application deployment verification — 10 November 2026

The workflow migration is now applied to **the configured local application database `management_software`**, not just the synthetic QA tenant. `PerformancePlanJSON` is verified as nullable `MEDIUMTEXT` with `utf8mb4`. Evidence and the pre-migration table definition are under `artifacts/student-performance-application/`.

The running school frontend is **http://127.0.0.1:5173/StudentPerformance.html**, connected to the school backend on **127.0.0.1:8001**. Port 8000 belongs to a different RTC application and was left untouched; port 5174 belongs to another project's frontend and was also left untouched. The Vite default target and `scripts/start-local.ps1` now use the correct school ports. `start-local.ps1 -Restart` checks process ownership before stopping a listener, handles the Windows virtual-environment parent/child launcher, starts hidden processes, waits for readiness and verifies the school marks endpoint. Local automatic homework/leave messaging is disabled in this launcher; verification never dispatches messages.

After the user authorized local account setup, verification created one randomly credentialed temporary admin account in the existing authentication system. It signed in through the real Login UI with school code `LOCAL`, without authentication overrides. The existing admin login was not reset. All temporary verification accounts, their sessions and their workflow tasks were removed afterward.

The application flow passed **12 real checks**: authenticated UI login; reconciliation with stored marks/maxima; real single-exam PDF; all seven tabs; structured overall/subject goal and fortnightly review persistence; completed intervention/evidence DB readback; reload recovery; actual cohort comparisons; parent preview/cancel without queue/send; selected-exam report with saved plans; desktop/tablet/mobile fit; zero browser exceptions or HTTP 5xx. Fingerprints before/after match for original student, marks, absence/state, parent mapping, queue, task and user rows. The current application has one recorded assessment per student and another configured but unentered assessment; unavailable results remain explicit. No historical marks or parent links were fabricated to expand coverage.

Both application PDFs were downloaded and rendered: 10 pages for the single-exam report, 15 pages for the selected-exam report with temporary plans. All pages were visually reviewed for clipping/pagination. Reports contain the application's own records and remain local validation artifacts.

Evidence: `artifacts/student-performance-application/migration.json`, `verification.json`, `integrity.json`, `persisted-plans.json`, PDF files and review images. Repeat with `scripts/test-student-performance-application.cjs` only after explicit authorization: it provisions and removes a temporary local verification account and temporary workflow tasks. The helper refuses remote hosts and databases other than `management_software`.

The StudentPerformance-only production build passes. A full-repository build attempted during this follow-up is blocked by an unrelated missing `frontend/faculty-attendance-workspace.mjs` import from `FacultyAttendance.js`; those concurrent changes were left untouched. See `build.log` and `student-entry-build.log` in the application evidence directory.
