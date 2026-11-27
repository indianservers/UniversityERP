# Reuse-first architecture rule

This ERP must evolve by upgrading canonical modules. New code is allowed only when the current system has no suitable capability after a repository search.

## Required decision order

Before adding a page, router, table, endpoint, service or notification path:

1. Search the repository for the existing capability and its frontend entry points.
2. Identify the canonical implementation and extend it in place.
3. Reuse its authentication, tenant scope, permissions, validation, audit, file handling, notification and error conventions.
4. Add only additive migrations and compatibility fields/routes where existing clients require them.
5. Add tests for the upgraded behavior and confirm existing consumers still work.

Do not create a second implementation for the same business capability merely because a new name or workflow is requested.

## Current canonical capability map

| Capability | Canonical implementation | Extension rule |
|---|---|---|
| Authentication and tenant routing | `backend/AuthRouter.py`, tenant/request context modules | Extend claims/permissions; do not create a second login/session system. |
| Database repair and additive schema | `backend/database.py`, `backend/SetupRouter.py`, startup bootstrap in `backend/main.py` | Register one repair function and never drop or reset live data. |
| General notifications | `backend/AdminNotificationsRouter.py`, `StudentNotificationsRouter.py`, notification tables | Upgrade targeting/read state; do not create parallel notice tables without a proven gap. |
| Multi-channel communication | `backend/MegaCommunicationRouter.py`, `frontend/MegaCommunication.html`, `frontend/MegaCommunication.js`, shared communication modules | Extend the existing queue, templates, channels and attachment metadata. |
| University communication workflow | `backend/UniversityCommunicationRouter.py` | Keep only university thread/request/approval state; delegate delivery to Mega Communication. |
| COE scanning and answer PDFs | `backend/COEScansRouter.py`, `coe_scripts` | Extend metadata, storage and security in the existing scan lifecycle. |
| Manual evaluation and moderation | `backend/COEEvaluationRouter.py`, COE frontend workspace | Add AI suggestions and quality controls to the existing evaluation record. |
| Marks and result publication | `backend/COEMarksRouter.py`, `CollegeExamWorkspaceRouter.py` | Reuse existing assessment rules, approval and publication flow. |
| Audit history | Existing COE audit and module audit helpers | Add events to the applicable existing audit stream. |
| Shared frontend API/auth/theme | `frontend/common/common.js` and common UI modules | Reuse `apiClient`, session handling, theme and menu conventions. |

## Acceptance gate

A feature is not complete if it introduces duplicate authentication, tenant routing, notification delivery, communication queue, PDF repository, marks publication path or frontend API helper without documenting why the canonical implementation cannot support it.
