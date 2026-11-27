# Platform onboarding and customer management

This extends the existing School Management repository. Public signup remains at
`/CollegeSignup.html`. Platform staff use `/platform/login.html` and
`/platform/index.html`; the existing `CompanyAdmin.html` remains the owner's
deployment/maintenance portal and links application reviews into the new workspace.
Platform controls have been removed from the shared school navigation.

Per-school traffic, performance and resource statistics are available in the platform
navigation and each directory row. See [School statistics](SCHOOL_STATISTICS.md).

## Existing implementation reused

- FastAPI, standalone frontend pages and the existing institution signup route.
- Company HttpOnly, SameSite=Strict, revocable owner sessions and login throttling.
- Separate company-access and application SQLite ledgers, outside school MySQL databases.
- Tenant registry, one isolated MySQL database per tenant, schema repair and password hashing.
- Existing subscription suspension, resumption, trial extension and runtime tenant rejection.
- Existing company lifecycle audit ledger. Its events now appear in the platform audit and school history.

The original application flow had seven contact fields and pending/approved/rejected
states. It provisioned a random database and returned a generated administrator
password. Those legacy approval/rejection/purchase endpoints now return 410 after
owner authorization, preventing bypass of the enhanced checklist and reason controls.

## Access and secure bootstrap

Use the existing owner email `saisatish@indianservers.com` and the independently
configured `ERP_COMPANY_ADMIN_PASSWORD`, or the existing server-generated
`backend/.company_admin_secret`. This document does not contain that secret.
There is no public platform registration. Configure the secret through the server's
protected environment before first use; rotating it invalidates existing sessions.

Use HTTPS, set `ERP_COMPANY_COOKIE_SECURE=true` behind TLS termination, and retain
the existing CORS and company-origin protections. The platform should have its own
central hostname. In multi-tenant mode, platform API requests made on a registered
school hostname are denied, including requests with a platform cookie. Deploy
frontend and API on the same central origin or explicitly configure the existing
company origin allowlist; never add school origins to that allowlist.

Platform roles are independent of `ERP_Users`, school admin/superuser flags and
school tokens. Every new platform endpoint checks the separate company session.
The legacy company-secret header cannot authorize these new endpoints.

- Owner: reporting, review, exports, lifecycle, settings, audit and platform staff.
- Reviewer: reporting, request review, private link previews and reminder previews.
- Support: reporting, school lifecycle, invitation resend/revoke and entitlement changes.
- Analyst: reporting and record details only; no exports, review, outbox, team or settings.

Only an owner can add/update staff; passwords are PBKDF2 hashed and password changes,
role changes and disablement revoke that staff member's existing sessions. The
bootstrap owner cannot be disabled or demoted, preserving an active owner. Legacy
deployment tools remain owner-only.

## Signup, review and provisioning

Signup collects institution type, curriculum (including Other), primary business
contact, designation, location/address, student/staff estimates, branch estimate,
requested plan/modules, optional website/source/requirements and required
authorization, terms/privacy acceptance and contact consent. It collects no
student-level records. Module choices come from implemented product routes,
including admissions, students, attendance, exams/academics, fees/cashbook,
transport, library, staff, parent portal, hostel, inventory, communications,
campus events/visitors and documents.

Server validation enforces catalogue membership, sizes, counts, phone country code,
email/website formats, consent and a honeypot. There are five valid submission
attempts per direct peer per hour, including duplicates. New and duplicate email
submissions receive the same public response. No session, tenant or private link
is returned by public signup. A development outbox preview holds the private link
for the intended contact; it is never a claim of delivery.

Review transitions are pending → under review → awaiting information → under review
→ approved/rejected. Open requests can be withdrawn; final decisions cannot be
arbitrarily reopened. Rejection/information requests require applicant-facing
messages. Internal notes stay exclusively in platform history. Metadata includes
reviewer, priority, tags and follow-up date. Mutations require the current version;
stale writes return 409. Bulk actions have preview, confirmation and per-record
outcomes. Assignment preserves existing priority, tags and follow-up dates.

Approval requires institution identity, duplicate, module and plan checks. It freezes
configuration and reserves a random tenant/database identity before external work.
The provisioner verifies a per-application MySQL ownership marker before reusing
any partially created database. Retries use that same identity and configuration.
Registry writes in this workflow serialize with subscription changes. Repeated
completed approval returns the same tenant without creating another invitation.
Provisioning failures retain their reservation and safe error state. An owner can
recover an interrupted running job after 15 minutes; recovery uses the provisioner
lock and requires a reason.

Approval does not activate the school. Its registry entry blocks all school access
until a three-day, one-use invitation sets the administrator password using the
existing PBKDF2 school-admin setup helper. A school administrator has only the
school `admin` role. No plaintext password is returned, emailed or audited.
Invitation resend invalidates the old link; revoke blocks unaccepted invitation use.

Private status, correction and invitation links have separate purposes. Tokens are
hashed in the access ledger, sent in POST bodies, removed from the browser URL on
load, and excluded from logs/audits/exports. Links use a fragment, with no-referrer
on the applicant page. Corrections require the current request version and work
once. Staff can reissue a status link without exposing it publicly. Existing legacy
applications are retained; missing profile/consent data must be supplied through a
private correction before approval.

## Reporting and school controls

The request workspace supports search, server-side filtering, status/date/location/
type/plan/module/source/reviewer filters, sorting, pagination, duplicate warnings,
validated edits, history and archive/restore. CSV export requires owner permission,
respects filters and prefixes formula-like cells, including values with leading
whitespace. Archive/restore never invokes provisioning.

Dashboard cohort metrics use submission date in UTC, include archived records and
show current statuses. They include a previous equal-length period, daily trend,
module/plan/country/type/source breakdowns, approval/rejection rates, review durations
and signup → approval → activation funnel. No final decisions means rates and review
durations are unavailable, not zero. New today/week/month and fleet trial/suspension/
invitation/failure metrics are current totals; definitions are shown in the UI.

The school directory includes tenant ID, primary contact, activation state, plan,
trial expiry, modules, limits and history. Student/staff usage uses aggregate COUNT
queries only, never operational records. Unavailable databases produce unavailable
counts. Each registry tenant represents one campus; current approval/configuration
therefore allows one campus per tenant, while signup can describe a larger requirement.

Suspension preserves records and denies subsequent school HTTP/WebSocket routing.
Trial expiry also denies access. Resume does not silently extend an expired trial.
Plan/module/limit changes require a reason. Managed subscriptions enforce module
permissions at the API boundary, using real registered routers and explicit route
families; unclassified APIs fail closed. Shared authentication and core configuration
remain available. Unrestricted database import APIs are blocked for managed tenants
so they cannot bypass subscription quotas. Existing legacy tenants retain their
previous runtime policy until explicitly migrated.

Student creation/bulk imports and student restore, staff creation/imports and staff
restore use a shared MySQL row lock and current locking count. This prevents
concurrent requests from exceeding student/staff limits. Reducing a limit preserves
existing records and blocks further growth. Campus allocation beyond one tenant and
storage quotas are not advertised as enforced features.

Settings include trial defaults, review SLA, signup availability and supported
plain-text notification templates. Applicant-facing rejection/information messages
remain explicit per review, and cannot be replaced by a generic template.

## Migration and local setup

No new package dependencies are required. Existing backend requirements and frontend
Vite setup apply. Persist the central ledger paths and tenant registry on the server:

- `ERP_SIGNUP_DB`: defaults to `backend/college_signups.sqlite3`.
- `ERP_COMPANY_ACCESS_DB`: defaults to `backend/company_access.sqlite3`.
- `TENANT_REGISTRY_PATH`: existing registry configuration.
- Existing MySQL credentials and `MULTI_TENANT_MODE=true` for school provisioning.
- Schema maintenance must be permitted during new tenant creation.

Run the additive migration from the repository root:

```powershell
.venv/Scripts/python.exe backend/migrations/20261106_platform_onboarding.py
```

The same idempotent migration is applied on first ledger access. It adds profile,
version, assignment, archive, configuration, provisioning and activation columns,
plus history, expiring links, outbox, settings, throttle tables and indexes. Platform
staff live in the existing company-access database. It does not drop/reset school
tables or add platform identities to school repair. Default central ledgers are
excluded from copied school deployments as well as Git.

Main implementation files are `backend/PlatformOnboarding.py`,
`backend/CollegeSignupRouter.py`, `backend/company_access.py`,
`backend/CoreAdminRouter.py`, `backend/subscription_policy.py`,
`backend/tenant_config.py` and the request boundary in `backend/main.py`.
Quota hooks are in `AddStudent.py`, `EditStudent.py` and `FacultyHRMRouter.py`.
Frontend files are `CollegeSignup.*`, `college-signup.css`, `SignupStatus.*`,
`SignupTerms.html`, `platform/*`, the old `company-operations.js` application link,
and the removal of the owner link in `common/common.js`.

## Verification and repeatable checks

From `backend/`:

```powershell
../.venv/Scripts/python.exe -m unittest test_platform_onboarding test_company_operations test_college_signup test_usage_meter test_tenant_config -q
```

47 tests passed after implementation, including every new platform endpoint denying
school credentials, staff permission boundaries, duplicate response privacy, invalid
signup, legacy migration/consent, private correction/expiry/withdrawal, legal transitions,
stale versions, bulk previews, metadata preservation, CSV protection and retry identity.
The existing tenant isolation, company lifecycle and usage tests also pass.

Disposable live environment, from the repository root:

```powershell
.venv/Scripts/python.exe scripts/serve-platform-qa.py
# Separate terminal, frontend directory:
$env:VITE_API_TARGET='http://127.0.0.1:8016'
npm run dev -- --host 127.0.0.1 --port 5186 --strictPort
# Separate terminal, repository root:
.venv/Scripts/python.exe scripts/qa-platform-onboarding.py
.venv/Scripts/python.exe scripts/qa-platform-capacity.py
```

The server permits only local MySQL, isolates all registry/access/signup/usage state
under ignored `artifacts/platform-onboarding-qa`, disables existing schedulers, and
uses explicitly disposable QA credentials. Do not deploy that runner. Initial live
testing passed 65 HTTP checks with two new MySQL tenants; a later replay passed 42
checks without duplicating tenants. The real concurrency test allowed one student
insert and denied the second at a one-student limit, then removed its synthetic row
and restored the prior limit. It caught and fixed a repeatable-read snapshot race.

CUA browser automation visibly verified required-field validation, valid signup,
owner login, dashboard counts, filters, request review, request information, private
correction and school approval. Browser approval created a third isolated tenant;
the directory showed approval separately from activation. The captured platform tab
reported no console warnings/errors. Screenshots are under
`artifacts/platform-onboarding-qa/screenshots/` for signup, dashboard, review and directory.

`scripts/platform-browser-checks.mjs` contains reusable CUA browser regression checks
for the same critical UI sequence; it is syntax-checked, not separately executed as
a complete runner. Actual invitation/password activation and token replay were tested
through live HTTP, not by browser password submission. Mobile viewport control and
its reset timed out in the browser tool, so mobile layout verification is incomplete.
The UI has responsive styles, but no mobile-pass claim is made. Network failures
were checked through HTTP assertions; no complete browser network trace was captured.

Final live replay again passed 42 HTTP checks, followed by the real capacity test. Additional live checks verified measured zero student/staff counts, unavailable storage, school lifecycle history, owner audit and invalid date rejection. The additive migration also ran successfully against the isolated QA ledgers. QA fixtures are retained under ignored artifacts for replay; the owned QA servers are stopped after verification.

The production frontend build and UTF-8 check passed, with existing classic-script
and large-chunk warnings. Unrelated concurrent inventory/library/hostel/communication
work in the checkout is preserved and not presented as part of this implementation.

## Remaining integrations and operational limits

- All platform notifications are explicitly development previews. No SMTP, SMS,
  payment, SSO or real delivery integration has been added. School-level notification
  providers remain in their school boundary; this does not borrow school credentials
  for platform mail. Reminder generation is an idempotent operator action, not an
  installed scheduled delivery job. Preview state is never reported as queued/sent.
- Cross-campus grouping, aggregate storage metering and storage enforcement are
  unavailable. One campus is provisioned per tenant. Additional campuses need
  separate onboarding using the existing tenant architecture.
- SQLite and the filesystem tenant registry require a persistent central host.
  New workspace actions serialize locally, but external legacy registry writers
  still need operational coordination. This is not a distributed provisioning queue.
  Registry, SQLite and MySQL cannot share one atomic transaction; reservations and
  ownership checks make ordinary retries safe, while ambiguous failures fail closed.
  A crash between database creation and ownership-marker creation requires manual
  inspection of that exact reserved database; it is never silently attached.
- Existing open WebSockets are not proactively disconnected on suspension. New
  routing rejects them. Legacy tenant entitlement migration remains explicit.
- Request filtering uses indexed SQL predicates, but matching request rows and fleet
  directory aggregates are collected in process. Very large fleets will need DB-side
  aggregate/pagination optimization and asynchronous health/usage collection.
