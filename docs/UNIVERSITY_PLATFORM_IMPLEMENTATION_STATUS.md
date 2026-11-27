# University platform implementation status

This is a living evidence map for the active university-platform goal. It prevents a partially implemented feature from being reported as complete.

## Implemented or upgraded in the current foundation

- Reuse-first architecture rule: `docs/REUSE_FIRST_ARCHITECTURE.md`.
- University domain ownership audit: `docs/UNIVERSITY_MODULE_COVERAGE_AUDIT.md`.
- Existing tenant-aware authentication and college onboarding are reused.
- Canonical multi-channel delivery remains `MegaCommunicationRouter.py` and `MegaCommunication.html`.
- MegaCommunication now records durable per-channel delivery receipts and provider outcomes, queryable from the existing queue API; delivery remains centralized rather than duplicated in University Communication.
- MegaCommunication now accepts normalized, tenant-resolved provider delivery callbacks at `/api/mega-communication/provider/webhook`, protected by HMAC-SHA256 `X-ERP-Signature` and `ERP_COMMUNICATION_WEBHOOK_SECRET`; callbacks update the existing receipt ledger only and cannot publish application or academic data.
- Existing SMS bridge acknowledgements and signed WhatsApp provider webhooks now reconcile those receipts by provider/message ID, while preserving the existing bridge and inbox event history.
- SMTP delivery now records the generated `Message-ID` as an accepted email receipt in the same queue ledger; true delivered/bounced reconciliation still depends on the configured email provider's webhook/event feed.
- Administrators can query receipt counts and the latest failures through the existing MegaCommunication queue API for operational delivery monitoring.
- MegaCommunication now renders those shared receipt counts and recent-failure presence in its existing Channel Readiness workspace; no duplicate delivery dashboard or channel implementation was added.
- Canonical university workflow remains `UniversityCommunicationRouter.py` and `StrongCommunication.html`.
- University workflow supports scoped messages, requests, inbox filtering, threads, replies, read receipts, decisions, attachment metadata and audit rows.
- Strong Communication now uploads optional composer attachments through the existing private Drive document service and stores the resulting document reference in the canonical message row; no second file store is introduced.
- Existing COE scan lifecycle stores PDFs in `coe_scripts` and now retains immutable entries in `coe_script_versions`.
- Script withdrawal is reversible and preserves answer-sheet history.
- Approved answer sheets are sealed, retention dates can be set by the Controller, and every PDF view/download is recorded in the canonical COE access-audit table.
- The canonical COE file endpoint can issue five-minute, user-bound signed access tokens for embedded/download workflows while retaining normal session authorization.
- COE now provides a Controller-only retention preview/apply operation that purges expired PDF content only when no active evaluation is pending, while retaining hashes, version metadata and audit history; purged content is no longer served.
- COE uploads support AES-GCM content-at-rest encryption through the deployment key, with plaintext digests retained for integrity/deduplication and backward-compatible reads for older rows.
- COE now has an additive S3-compatible storage adapter (`backend/COEStorage.py`): configured deployments write encrypted blobs and prefer object reads, while the existing database blob remains the recovery fallback; key rotation updates both stores and readiness reports dependency status.
- COE provides bounded, Controller-only AES-GCM key rotation using an old-key environment variable, dry-run previews, and audit events for each re-encrypted script/version set.
- COE intake, faculty evaluation, Controller monitoring, and AI text extraction all use the same decrypt-and-serve path, so encrypted scans are not bypassed by a secondary endpoint.
- Controller storage health reports encryption coverage, OCR tool availability, expired-content backlog and access-token policy without exposing answer-sheet content.
- Controller storage health also reports whether the configured external S3-compatible bucket/endpoint is ready, while clearly identifying the database fallback; credentials are never returned.
- The existing backup scheduler now invokes bounded COE retention maintenance, records success/failure in the backup audit ledger, and exposes the result in the scheduler cycle response; the Controller preview/apply endpoint remains available for controlled operations.
- The existing admin `/api/admin/system-health` endpoint is the canonical operational readiness surface for database reachability, backup scheduler state, disk capacity, logs, snapshots and restore evidence; no duplicate monitoring endpoint was added.
- That health response now derives actionable alerts for database outages, backup-cycle failures, high disk usage and recent application errors, while retaining the underlying evidence for operator review.
- System-health alert derivation is covered by dedicated regression tests alongside backup/Drive backup tests.
- System health also warns administrators when `ERP_AUTH_SECRET` is absent or shorter than 32 characters; it does not expose the secret value.
- Existing authentication now supports optional per-user TOTP MFA through `/api/auth/mfa/setup`, `/api/auth/mfa/enable` and `/api/auth/mfa/disable`; enabled users must provide `mfa_code` on the existing login request, while session and tenant validation remain unchanged.
- Remembered parent-device login now also requires a valid TOTP code when that parent account has MFA enabled, closing the passwordless-device bypass while preserving the existing device-token flow for accounts without MFA.
- Added `docs/DISASTER_RECOVERY_RUNBOOK.md` documenting the existing verified-backup, isolated test-restore, COE key/storage and post-recovery checks; an actual production drill remains deployment evidence.
- Existing manual COE evaluation remains authoritative for marks, moderation, second evaluation, revaluation and publication.
- Existing paper setup now carries validated sub-question blueprints, choices and learning-outcome mappings alongside question-wise maximum marks and rubrics; evaluation continues to score through the same question-wise API.
- Paper setup validation also rejects non-positive sub-question maxima before a blueprint can be saved.
- Paper setup validation also requires choices and learning-outcome labels to be non-blank and unique within each question.
- COE now exposes normalized Controller analytics at `/api/coe/papers/{offering_id}/analytics`, aggregating question attempts/averages/percentages and learning-outcome performance from approved, non-withdrawn evaluations without changing the authoritative marks path.
- AI assistance is queued in `coe_ai_evaluations`, uses a provider boundary, masks supported identifiers, records model/prompt/rubric/input/response/confidence/usage data and cannot publish marks.
- AI results below `OPENAI_EVALUATION_CONFIDENCE_THRESHOLD` (default `0.70`) are explicitly routed to `manual_review`; the existing faculty decision endpoint remains required for every suggestion.
- The existing COE evaluator AI panel now displays provider explanations and review flags beside question-wise suggestions before the faculty decision is recorded.
- AI usage controls now enforce an optional daily request limit and a bounded completion-token budget through deployment configuration, while retaining provider usage in the existing AI evaluation ledger.
- Faculty Profile 360 research records now persist the existing editor's full publication data: authors, book/chapter editors, DOI, ISBN/ISSN, publication date, volume/pages, indexing, URL, keywords and abstract, alongside books, chapters, patents and research projects.
- Faculty research-project records now also persist research area/theme, funding agency, grant reference, project status, collaborators and grant amount through the same publication editor/table owner.
- AI requests fail closed when OpenAI configuration or local PDF extraction is unavailable.
- Additive schema repair is registered through existing startup, workspace and setup repair flows.
- Alumni coverage now has a tenant-scoped `AlumniRouter.py` for profile/contact and engagement attributes, referencing existing student IDs and supporting authorized self-service updates without duplicating student records.
- Alumni coverage also includes tenant-scoped events and registrations, with institutional event creation and alumni self-service response updates.
- Alumni profile, event and registration changes now write to an additive tenant-scoped alumni audit ledger.
- Alumni schema repair is also registered in the existing startup bootstrap, not deferred to a first user request.
- Alumni schema repair is registered in the explicit Setup/Repair flow as well as installation, so additive migrations remain consistent across deployment paths.
- `frontend/AlumniManagement.html` and `AlumniManagement.js` provide the authenticated alumni profile search and event view through the existing shared frontend client and navigation.
- Alumni engagement now includes tenant-scoped mentorship requests and donation pledges, reusing existing alumni profiles and student IDs, with role checks and audit records; the UI supports creating and reviewing both workflows.
- Alumni self-service profile listing is owner-scoped; institutional managers retain tenant-wide search while alumni users cannot enumerate other alumni profiles.
- Alumni profile and mentorship references validate against the existing `studfulldetails` student register when present, preserving reuse-first identity integrity without creating a second student table.
- Alumni donation submission is limited to `pledged`; institutional managers retain control of received, refunded and cancelled status transitions.
- Alumni donations now have a manager-only tenant-scoped reconciliation endpoint for status and payment-reference updates, with audit records.
- `UniversityOrganizationRouter.py` adds one tenant-scoped, additive hierarchy for institution, college, campus, department, programme and batch metadata, with admin-managed CRUD, active filtering and an audit ledger; it reuses existing tenant authentication and does not duplicate student, faculty or login records.
- The same organization module now stores audited user-to-node access grants and exposes grant/list/revoke APIs, providing a reusable scope source for college-wise permissions without duplicating login identities.
- Downstream modules can reuse `user_has_node_access()`; a grant on a parent organization node covers active descendants, centralizing scope authorization instead of repeating hierarchy SQL.
- University Communication now accepts an optional `organization_node_id` on messages/requests and validates the sender through that shared scope helper, persisting the scope on the existing thread rather than creating a parallel college-communication store.
- Scoped communication visibility now applies the same grant check when listing, opening, replying to or marking threads, preventing organization-bound threads from falling through to broad university visibility.
- Direct-recipient inboxes now resolve through the existing recipient ledger, while request decisions re-check thread/organization visibility and append a decision audit event before committing the status change.

## Evidence completed

- COE regression suite: 20 tests passed.
- Communication, SMS and WhatsApp regression tests: 35 tests passed.
- AI provider and answer-sheet encryption/key-rotation tests: 6 tests passed.
- Faculty academic/research profile tests: 8 tests passed, including full publication metadata validation.
- Consolidated regression set across COE, AI, MFA, research, alumni, organization, communication, SMS and WhatsApp: 113 tests passed, 1 skipped (environmental/deprecation-only).
- Frontend production build passed.
- Updated backend modules compile successfully.
- The repeatable regression runner now includes an OpenAPI route-contract check for canonical university and mobile-ready APIs, including auth, organization, communication, COE analytics, Alumni, faculty HR/research and provider callbacks.
- COE lifecycle controls compile successfully and the 20-test COE regression suite remains green after the sealing/retention/access-audit upgrade.

## Remaining work before the full goal can be marked complete

- Production hardening and multilingual OCR operations (the provider now has a bounded local `pdftoppm` + `tesseract` fallback for image-only scans).
- Complete document/object-storage migration for large PDFs, managed secret storage/key custody and external signed URLs. The canonical database path now has optional AES-GCM encryption, bounded key rotation, sealing, retention metadata, access audit controls, short-lived signed access tokens, an explicit retention worker endpoint and backup-scheduler wiring.
- Faculty-facing AI comparison UI is present in the existing COE evaluator workspace with suggested question marks, confidence display, explicit accept/override/reject decisions, and manual-review routing; browser-level verification remains outstanding.
- Further normalized question/sub-question warehouse reporting may still be added for institution-scale BI; the operational question and learning-outcome analytics endpoint is implemented.
- Relationship adoption by every legacy student/faculty record and a richer hierarchy administration UI remain deployment/product rollout work; the canonical tenant-scoped hierarchy API and schema are now present.
- Push-provider adapters and provider-specific payload adapters remain deployment work; normalized signed webhook reconciliation is implemented for configured providers through the existing channel receipt ledger.
- University-wide admissions, registration, timetable, research, placements and mobile API completeness audit; alumni profiles, events, registrations, mentoring and donation workflows are implemented, while broader engagement and deployment-specific integrations remain to be audited.
- Operational alerting, disaster recovery drills and production tenant-specific verification remain deployment evidence. MFA implementation is present; institutional rollout still requires administrators to enroll protected accounts and configure their authenticator policy.

The goal must remain active until these remaining areas have implementation evidence or an explicitly approved scope decision.
