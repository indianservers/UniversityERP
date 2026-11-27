# University ERP Requirements Evidence Matrix

This matrix is the completion checklist for the university-platform goal. It names the canonical implementation so future work extends an existing module instead of creating a duplicate.

| Requirement | Canonical implementation | Evidence | Current state |
|---|---|---|---|
| Answer-sheet PDFs, immutable originals, hashes, retention, access audit | `backend/COEScansRouter.py`, `backend/COEStorage.py`, `backend/migrations/20261128_coe_object_storage.sql` | COE regression suite; `docs/COE_AI_EVALUATION.md` | Implemented with encrypted database fallback and optional configured S3-compatible object storage; production bucket provisioning remains deployment work |
| Paper blueprint, subquestions, choices, rubrics, learning outcomes | `backend/COERouter.py`, `frontend/coe.js` | COE regression suite | Implemented with additive validation |
| Manual question-wise evaluation and approvals | `backend/COEEvaluationRouter.py`, `frontend/coe-evaluation.js` | COE regression suite | Implemented; browser-level evaluator verification remains |
| AI-assisted evaluation with human approval | `backend/coe_ai_provider.py`, `backend/COEEvaluationRouter.py` | AI/COE regression tests | Implemented; never publishes directly |
| Institution-to-batch organization hierarchy | `backend/UniversityOrganizationRouter.py`, `frontend/UniversityOrganization.*` | Organization regression tests | Implemented with nested tree, CRUD, audited access grants and scope helper |
| College-wise communication and scoped visibility | `backend/UniversityCommunicationRouter.py`, `frontend/StrongCommunication.*` | Communication regression tests | Implemented with organization scope binding and access enforcement |
| Delivery receipts and provider callbacks | `backend/MegaCommunicationRouter.py` | SMS/WhatsApp/communication regression tests | Implemented through signed normalized webhook; provider-specific deployment adapters remain |
| Faculty research papers and book publications | `backend/FacultyHRMRouter.py`, existing Faculty Profile 360 | Faculty academic/research tests | Implemented by enhancing the existing publication editor and tables |
| Alumni profiles and engagement | `backend/AlumniRouter.py`, `frontend/AlumniManagement.*` | Alumni regression tests | Profiles, events, registrations, tenant-scoped mentoring requests and donation pledges implemented; broader engagement can extend these canonical records |
| MFA and tenant-aware authentication | `backend/AuthRouter.py`, `frontend/SecurityMFA.*` | MFA and consolidated regression tests | TOTP setup/enable/disable and login enforcement implemented |
| Admissions, academics, registration, timetable, HR, fees, hostel, transport, library, placements, certificates, grievances, dashboards | Existing canonical routers listed in `docs/UNIVERSITY_MODULE_COVERAGE_AUDIT.md` | Module-specific suites, coverage audit and OpenAPI route-contract test | Existing modules reused; full university-wide browser/mobile device audit remains |
| Backups, monitoring, DR and privacy | `backend/AdminRouter.py`, `docs/DISASTER_RECOVERY_RUNBOOK.md` | Health/backup regression tests | Readiness and runbook implemented; production drill and managed secret/key custody remain operational evidence |

## Verification snapshot

The latest focused regression run covered COE, AI, MFA, research, alumni, organization, communication, SMS/WhatsApp, backup and Drive flows. Reproduce it with `scripts/run-university-platform-regression.ps1`; the frontend production build is also part of the verification. Any skip is an existing environment/deprecation condition, not a feature assertion.

## Non-claim boundary

This matrix does not claim that production object storage, external provider webhooks, MFA enrollment for every institution, tenant-specific DR drills, or complete mobile/browser coverage have occurred. Those require deployment credentials, provider accounts, or production-like environments and remain explicit handoff tasks.
