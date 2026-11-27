# API Reference

## Purpose

This is a practical reference, not a formal OpenAPI export. It helps humans and AI agents find the right router fast.

## Global Notes

- Most endpoints are served under `/api`.
- Auth/session handling is centralized in `backend/AuthRouter.py`.
- Router registration happens in `backend/main.py`.
- Many pages rely on `frontend/common/common.js` `apiClient` helpers.

## Authentication

### `backend/AuthRouter.py`

- `POST /api/auth/login`
  Login using username, password, and school code.

- `GET /api/auth/verify`
  Validate current session and return role/user context.

- Session tokens are signed with HMAC using `ERP_AUTH_SECRET`.

## Setup and install

### `backend/SetupRouter.py`

- setup status endpoints
- install/reinstall endpoints
- safe readiness checks
- default school code and name resolution

Primary use:

- `frontend/Install.js`
- `frontend/Reinstall.js`
- `frontend/Login.js`
- `frontend/common/common.js`

## Student admission and edit

### `backend/AddStudent.py`

- `GET /api/addStudent/config`
  Load dropdown/master config for admission form.

- `POST /api/addStudent/save`
  Save a new student, academic rows, image, and seeded fee structure rows.

- import preview/save endpoints exist for spreadsheet-based student bulk import.

### `backend/EditStudent.py`

- `GET /api/editStudent/search`
  Search student by ID or name.

- `GET /api/editStudent/get/{stud_id}`
  Get editable student record.

- `PUT /api/editStudent/update/{stud_id}`
  Save student edits.

- `DELETE /api/editStudent/delete/{stud_id}`
  Archive-delete student.

- `POST /api/editStudent/restore/{archive_id}`
  Restore archived delete.

## Student search and views

### `backend/SearchStudentRouter.py`

- search filter metadata
- advanced student search results

Used by:

- `frontend/SearchStudent.js`

### `backend/ClasswiseViewRouter.py`

- classwise filters
- classwise student list

Used by:

- `frontend/ClasswiseView.js`

### `backend/StudentDetailedViewRouter.py`

- filter data for detailed view
- student list for selected class/section
- full profile payload for selected student

Used by:

- `frontend/StudentDetailedView.js`

## Statistics

### `backend/StatisticsRouter.py`

- `GET /api/stats/dashboard`
  Overall counts, last student/admission IDs, fee realized, category/subcategory/seat/religion/course distributions.

- `GET /api/stats/course-section`
  Segment drilldown by course and optional section.

- `GET /api/stats/birthdays`
  Birthday finder by date.

- `POST /api/stats/age-wise-matrix`
  Age-by-course matrix.

Used by:

- `frontend/Statistics.js`
- `frontend/AcademicIntelligence3D.js`

## Exams and marks

### `backend/ExamsMarksRouter.py`

Main responsibilities:

- courses and sections for exams
- student list for marks entry
- exam list for a course and academic year
- exam add/rename/delete
- paper configuration
- total papers
- marks list provisioning
- student all-exam analysis endpoints
- classwise analysis endpoints

Used by:

- `frontend/ExamsMarks.js`
- `frontend/MasteringExams.js`
- `frontend/MasteringMarks.js`
- `frontend/MasteringGrades.js`
- `frontend/StudentDetailedView.js`
- `frontend/AcademicIntelligence3D.js`

## Attendance

### `backend/StudentAttendanceRouter.py`

Main responsibilities:

- attendance meta
- attendance day load/save
- monthly roll-up maintenance
- absence summary
- class and student attendance analytics

Used by:

- `frontend/StudentAttendance.js`
- attendance-related reports and analytics pages

### `backend/FaceAttendanceRouter.py`

Main responsibilities:

- face attendance sync
- face attendance viewer data

## Progress report

### `backend/ProgressReportRouter.py`

Main responsibilities:

- exams for progress report
- combined marks + attendance report generation

Used by:

- `frontend/ProgressReport.js`

## Fees and finance

### `backend/FeePaymentRouter.py`

Major areas:

- student lookup for fee payment
- fee summary
- receipt fetch
- payment processing
- student fee structure listing and mutation
- concession add
- fine calculation and fine rules
- transactions list/edit/delete
- refund processing
- misc collection groups/subgroups
- fee audit logs

Used by:

- `frontend/FeePayment.js`
- `frontend/FeeMastering.js`
- `frontend/FeeAuditLog.js`

### `backend/main.py`

Responsibilities:

- FastAPI app startup
- router registration
- startup schema bootstrap
- fee report endpoints

## Templates and communication

### `backend/TemplateRouter.py`

- certificate template persistence
- message template persistence

### `backend/AdminNotificationsRouter.py`

- notification targeting metadata
- create/update notification workflows
- list recent notifications

### `backend/MegaCommunicationRouter.py`

- larger communication workflows and broadcast actions

### `backend/SmsBridgeRouter.py`

- SMS bridge device and queue operations

### `backend/IntegrationSettingsRouter.py`

- SMS settings
- WhatsApp settings
- related integration configuration endpoints

## Admin settings and transfer

### `backend/AdminRouter.py`

Admin settings:

- school profile
- settings catalogs such as courses, sections, categories, languages, banks, etc.
- current academic year

Old transfer:

- `/api/admin/data-transfer/catalog`
- `/api/admin/data-transfer/export`
- `/api/admin/data-transfer/import`

New secure transfer:

- `GET /api/admin/data-transfer/secure-options`
  Returns table catalog plus export presets.

- `POST /api/admin/data-transfer/secure-export`
  Builds a signed ZIP bundle.

- `POST /api/admin/data-transfer/secure-import`
  Imports only signed ERP-created ZIP bundles.

Security checks in secure transfer:

- signed manifest
- per-file SHA-256 hash
- safe ZIP file paths
- allow-listed tables only
- schema-valid columns only
- JSON-only simple value shapes
- parameterized inserts

## Parent, faculty, transport

### `backend/ParentRouter.py`

- parent mappings
- parent admin management
- parent-linked student access

### `backend/FacultyHRMRouter.py`

- faculty HRM features
- attendance
- leave
- payroll

### `backend/TransportRouter.py`

- meta
- routes
- stops
- buses
- student transport assignments

Used by:

- `frontend/TransportManagement.js`

## Logs and diagnostics

### `backend/SystemLogsRouter.py`

- backend and frontend log visibility
- application diagnostics

## Shared frontend helper APIs

### `frontend/common/common.js`

Important behaviors:

- authenticated `apiClient`
- response parsing
- setup redirect checks
- role routing checks
- school profile cache
- theme switching
- global school frame injection

When debugging a frontend request, check this file before assuming page code is wrong.

## University communication and delivery

### Authentication MFA

- `POST /api/auth/mfa/setup`
  Generate a per-user TOTP enrollment secret and `otpauth://` URI; does not enable MFA.
- `GET /api/auth/mfa/status`
  Return the current user's MFA enrollment state without exposing the secret.
- `POST /api/auth/mfa/enable`
  Confirm the authenticator code and enable MFA for the current user.
- `POST /api/auth/mfa/disable`
  Disable MFA after confirming the current authenticator code.

Enabled users provide `mfa_code` in the existing `/api/auth/login` payload. No alternate login or session store is introduced.

### `backend/UniversityOrganizationRouter.py`

- `GET /api/university-organization/nodes`
  List active tenant-scoped institution, college, campus, department, programme or batch nodes.
- `GET /api/university-organization/tree`
  Return the same active organization data as one nested tree for communication scopes, dashboards and role-aware frontend filters.
- `POST /api/university-organization/{node_type}`
  Create an organization node as an administrator.
- `PATCH /api/university-organization/nodes/{node_id}`
  Update a node and append an audit record.
- `GET /api/university-organization/access/{username}`
  List active organization scopes granted to a user.
- `POST /api/university-organization/access`
  Grant or restore a user-to-node scope without creating another login record.
- `DELETE /api/university-organization/access/{username}/{node_id}`
  Revoke a user's organization scope while preserving the audit history.

### `backend/UniversityCommunicationRouter.py`

- `GET /api/university-communication/threads`
  List scoped university/college/department communication threads.
- `GET /api/university-communication/threads/{thread_id}`
  Read a thread, messages, attachment references and read state.
- `POST /api/university-communication/messages`
  Create a scoped message using the existing communication audit path. Optional `organization_node_id` binds the thread to an organization scope and validates the sender's existing grant.
- `POST /api/university-communication/requests`
  Create a request requiring an approval decision.
- `PUT /api/university-communication/requests/{thread_id}`
  Approve, reject, move to review or close a request after the same tenant, recipient and organization-scope checks used by thread reads; the decision is written to the communication audit ledger.

### `backend/MegaCommunicationRouter.py`

- `GET /api/mega-communication/queue/{queue_id}/receipts`
  Query per-channel delivery receipts for one queued message.
- `GET /api/mega-communication/queue/receipts/summary`
  Return accepted, failed and pending counts plus recent failures for the existing Mega Communication workspace.
- `POST /api/mega-communication/provider/webhook`
  Reconcile a normalized provider delivery event into the existing receipt ledger. The request must carry an HMAC-SHA256 `X-ERP-Signature` generated with the tenant's `ERP_COMMUNICATION_WEBHOOK_SECRET`.

## COE digital valuation and AI assistance

### `backend/COEScansRouter.py`

- `POST /api/coe/scans/batches/{batch_id}/scripts/{script_id}/file-token`
  Issue a short-lived user-bound PDF access token.
- `POST /api/coe/scans/retention/run`
  Controller-only retention preview/apply operation; hashes, metadata and audit records remain after content purge.
- `POST /api/coe/scans/encryption/rotate`
  Controller-only bounded AES-GCM key rotation preview/apply operation.
- `GET /api/coe/storage-health`
  Report encryption coverage, OCR readiness, retention backlog and access policy without exposing PDF content.

### `backend/COEEvaluationRouter.py`

- `POST /api/coe/ai/scripts/{script_id}/request`
  Queue a provider suggestion.
- `POST /api/coe/ai/requests/{request_id}/run`
  Run the configured provider under the daily request and token budgets.
- `POST /api/coe/ai/requests/{request_id}/decision`
  Record the mandatory faculty accept/override/reject decision; this endpoint never publishes marks.

All new endpoints reuse centralized authentication, tenant/workspace authorization, existing COE audit rows and additive schema repair.

## Alumni

### `backend/AlumniRouter.py`

In addition to profiles, events and registrations, the router exposes tenant-scoped engagement endpoints that reuse existing alumni/student identifiers:

- `GET/POST /api/alumni/mentorships` — list or create mentorship requests.
- `PUT /api/alumni/mentorships/{mentorship_id}` — manager-only status/notes update.
- `GET/POST /api/alumni/donations` — list or create donation pledges.
- `PUT /api/alumni/donations/{donation_id}` — manager-only status and payment-reference reconciliation with audit logging.

### `backend/COEEvaluationRouter.py`

- `GET /api/coe/papers/{offering_id}/analytics` — Controller-only normalized question and learning-outcome analytics over approved, verified evaluations.

- `GET /api/alumni/profiles`
  Search tenant-scoped alumni profiles.
- `POST /api/alumni/profiles`
  Create an administrator-managed or self-service alumni profile referencing the existing student ID.
- `PUT /api/alumni/profiles/{profile_id}`
  Update an authorized alumni profile.
- `GET /api/alumni/events`
  List tenant-scoped alumni events.
- `POST /api/alumni/events`
  Create an alumni event for authorized institutional users.
- `POST /api/alumni/events/{event_id}/registrations`
  Register or update an authorized alumni profile's event response.

The alumni table stores engagement/contact attributes only; it does not copy student identity or academic records.
