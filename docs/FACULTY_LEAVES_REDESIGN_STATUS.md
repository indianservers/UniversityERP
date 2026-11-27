# Faculty Leaves — backend and workflow implementation report

## Implemented

The four-tab module now uses the existing tenant-local faculty, leave applications, leave settings, special allotments, holidays, attendance and payroll services. New tables store workflow metadata, immutable policy versions, adjustment events, audit events, account bindings, delegations, in-app notifications and payroll reconciliation reviews. They do not store competing faculty, attendance, salary or leave application records.

- Applications: server-side search, department/designation/type/status/date/year filters, deterministic sorting, pagination and filtered totals. The page and CSV export consume the paged API. Faculty balance records also have server-side filters and pagination with aggregate summaries calculated before pagination.
- Calculation: server preview and submission share the policy/calendar calculation. Inclusive ranges, a final half day, holidays, weekly off days and explicit working-day overrides are supported. Each new application freezes its charged dates, classification, policy, approval route and academic year. Fiscal starts other than June and YYYY-YY / YYYY-YYYY labels are supported. Existing HR holiday records supply the calendar.
- Policies: effective-dated immutable versions scoped to leave type, department and designation; annual/monthly entitlement, eligibility/service period, notice, duration, half-day eligibility, holiday/weekend treatment, pending reservations, negative-balance rules, classification, carry-forward limits/expiry, approval levels, self-approval, overrides, cancellation, bulk permission, SLA and notification preferences. New versions cannot be backdated. Existing application snapshots are not recalculated when a policy changes.
- Approvals: named users and admin approval levels, delegated users with dates and department scope, timed escalation, clarification and applicant responses, approval/rejection/cancellation, required reasons and individually validated bulk decisions. Only the last required level produces Approved status. Account-to-faculty bindings are explicit and audited; unbound faculty access fails closed. The HRM workflow board now supplies revision numbers too.
- Atomicity: faculty-first locking serializes overlaps, adjustments, balance checks, decisions and salary generation. Decision revisions reject stale writes. Read-committed transactions ensure validation sees another writer's commit after waiting for a faculty lock. Retry keys and unique constraints prevent duplicate applications/adjustments; lock conflicts return 409. Mutation, audit and in-app notification writes commit or roll back together.
- Balances: a batch aggregation combines existing quotas and valid special allotments with accrual, approved consumption, policy-based pending reservations, and adjustment events. Paid consumption uses the application's frozen classification. Unpaid and attendance-only requests do not reduce paid entitlements. Opening/grant/correction/carry-forward events require admin permission and reasons. Reversals negate a specific original event and cannot be repeated. Unused expiring credit expires; credit already consumed by approved leave is retained in reconciliation.
- Audit: application submission, each approval level, clarification, response, cancellation, administrative override, policy versions, type edits, special allotments, holidays, delegation, identity linking, adjustments/reversals and payroll-review resolutions record actor, timestamp, reference, reason and before/after values where available. Before changing legacy type metadata, known old metadata is frozen without inventing a historical submission actor. Original records keep their known last decision; missing historical events are not fabricated.
- Attendance/payroll: reconciliation reads frozen charged dates and never overwrites biometric or manual attendance. Payroll derives its attendance interpretation separately, avoids double-counting approved leave and absence, assigns half-day consumption to its actual date across month boundaries, recognizes custom unpaid classifications, and uses the leave entitlement aggregation. Paid quota excess is no longer independently converted into a lifetime-based payroll deduction. Existing payroll calculation and salary-slip generation remain responsible for money.
- Locked periods: approvals/cancellations affecting existing salary slips create auditable payroll reviews. Locked, approved and paid slips are not silently regenerated. Authorized administrators regenerate unlocked drafts through Faculty Payroll or record a controlled compensating adjustment, then record the review resolution.
- Notifications: transactional, recipient-scoped in-app notifications for submissions, decisions, clarification and exhaustion; upcoming start/end and overdue reminders reuse the existing ERP tenant-resolved reminder worker, with idempotent delivery keys. Policy switches control events. ERP_FACULTY_LEAVE_REMINDERS_DISABLED disables leave reminders independently of the homework-reminder setting. No external email/SMS/WhatsApp messages were sent during implementation or tests.
- UI: server calculations, paged registers/export, academic-year selection, audit/decision context, balance history, adjustments/reversals, policy-route forms, account linking, delegation/revocation, notifications and payroll-review controls are connected to the APIs. The institutional header, ERP navigation and shell remain mounted.

## Deployment

Run the additive migration against each intended school database with the existing company provisioning credentials before serving the updated backend/frontend:

```powershell
.venv\Scripts\python.exe scripts\migrate-faculty-leaves.py --database SCHOOL_DATABASE --host DATABASE_HOST --port 3306
```

The CLI reads the existing provisioning credential configuration and does not print credentials. It ensures missing legacy leave metadata tables, adds workflow tables, preserves configured type rows, and widens the latest approver reference to accommodate 50-character Unicode ERP usernames. Re-running it is supported. New-school schema snapshots, SQL provisioning and the existing privileged HRM setup/repair path include the extension. School runtime endpoints do not perform the migration.

Link faculty ERP accounts in Configuration before enabling faculty self-service or named approval routes. Create the institution's policy versions and approval routes using actual usernames. Default new-request approval is an administrator decision; self approval is denied. Legacy pending records retain their original calendar-day calculation and unenforced-entitlement policy when adopted, while new server-side authorization checks apply.

Existing databases were not migrated or populated with test leave. Production rollout and real provider delivery were not performed. The new notification inbox is in-app; external channel delivery is outside the tested implementation. Existing interfaces expose Full Day and Half Day; arbitrary custom sessions, supporting-document/substitute workflows, encashment, and synthetic reconstruction of missing historical audit events are not introduced.

## Verification

Final verification passed: 159 backend/regression tests, 103 frontend calculation/aggregation tests, 30 browser checks, production build, Python compilation and diff whitespace checks. The build retains existing repository warnings about classic vendor scripts and large chunks. No institutional leave, attendance or payroll records were written during verification.

The test commands are recorded below. Database tests create uniquely named erp_leave_test_* databases and remove only those databases afterward. They include real MySQL transactions, forced concurrency barriers, independent tenant databases, API authorization/validation, balance expiry/reversals, policy snapshots, year boundaries, payroll classification, and locked periods. Calendar/accrual matrices supplement these workflow tests; test count is not a claim of production certification.

```powershell
# From backend
..\.venv\Scripts\python.exe -m unittest test_faculty_leave_workflows test_faculty_leave_overlap test_approved_leave_reconciliation test_faculty_monthly_reconciliation test_faculty_lifecycle test_faculty_delete_cleanup test_faculty_academic test_faculty_readiness_api test_homework_reminders -q

# From repository root
node --test frontend/faculty-leaves-workspace.test.mjs frontend/faculty-leaves-usability.test.mjs
node scripts/test-faculty-leaves-workspace.cjs

# From frontend
npm run build
```

The browser suite starts its own static server, uses isolated API fixtures and performs no institutional writes. It checks desktop, tablet and mobile widths, paged navigation/search, scoped queue parameters, revision decisions, server preview, audit history, adjustment and policy forms, export, overflow and runtime errors.
