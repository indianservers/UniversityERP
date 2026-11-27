# University ERP Production Handoff

This checklist covers evidence that cannot be produced from the local source tree alone. It complements the implementation matrix and does not replace the existing modules or APIs.

## Before deployment

- [ ] Apply the additive `backend/migrations/20261128_coe_object_storage.sql` migration per tenant, then provision managed object storage for COE answer sheets; configure the tenant-specific bucket/container and authenticated private access. Set `ERP_COE_STORAGE_BUCKET`, optional `ERP_COE_STORAGE_ENDPOINT`/`ERP_COE_STORAGE_REGION`, and either the standard cloud credential chain or `ERP_COE_STORAGE_ACCESS_KEY`/`ERP_COE_STORAGE_SECRET_KEY`; keep `ERP_COE_STORAGE_SSE` at the provider-approved server-side encryption mode.
- [ ] Store `ERP_AUTH_SECRET`, `ERP_COE_DOCUMENT_KEY`, `ERP_COMMUNICATION_WEBHOOK_SECRET`, database credentials and provider credentials in managed secret custody. Do not place them in Git or the database.
- [ ] Configure `OPENAI_API_KEY`, model, daily request limit and completion-token cap only when the institution approves external AI processing; for an OpenAI-compatible provider, set `COE_AI_PROVIDER_ENDPOINT` and request it with provider `openai_compatible`.
- [ ] Configure email/SMS/WhatsApp provider callback URLs to `/api/mega-communication/provider/webhook` and sign the exact JSON body with the tenant webhook secret.
- [ ] Configure the production domain, TLS, CORS allow-list, secure cookies, backup destination and log rotation.

## Tenant and security verification

- [ ] Run the repository regression command: `scripts/run-university-platform-regression.ps1`.
- [ ] For browser-level COE smoke verification, provision the QA Node runtime with the repository's Playwright module (`PLAYWRIGHT_MODULE`, default `playwright`) and its managed Chromium browser before running the existing browser scripts; record the browser version and screenshots in the acceptance record.
- [ ] Run the existing tenant isolation checks from `scripts/qa-school-isolation.py` and record results for at least two tenants.
- [ ] Enroll administrator, Controller, evaluator and college-manager accounts through `SecurityMFA.html`; verify login rejects missing/invalid `mfa_code`.
- [ ] Create institution/college/campus/department/programme/batch nodes and grant scoped access through `UniversityOrganization.html`.
- [ ] Send a scoped communication and verify an ungranted user cannot list, open, reply to or mark the thread read.

## COE and communications smoke checks

- [ ] Upload one answer-sheet PDF for a test examination/attempt; verify hash, immutable version, encrypted content, access audit and retention metadata.
- [ ] Confirm `/api/coe/storage-health` reports `object_storage.ready=true`, retrieve the PDF through intake/evaluator/reviewer/AI extraction paths, and test the encrypted database fallback by temporarily making the object unavailable.
- [ ] View, evaluate, moderate, approve and publish test marks; verify AI suggestions cannot publish without human decision.
- [ ] Execute one signed provider callback and verify the existing delivery receipt ledger updates.
- [ ] Verify attachment access remains authenticated and tenant-scoped.

## Backup and disaster recovery evidence

- [ ] Complete a verified backup and hash/manifests check.
- [ ] Restore into an isolated database/storage namespace using `docs/DISASTER_RECOVERY_RUNBOOK.md`.
- [ ] Re-run system health, COE storage health, tenant isolation, MFA and communication checks after restore.
- [ ] Record RPO/RTO, restore duration, operator, tenant, backup ID and evidence paths. Repeat at least quarterly and after material storage/database changes.

## Acceptance record

Record the deployment environment, commit SHA, schema-repair output, test output, screenshots or API transcripts, provider callback IDs, backup ID, restore result and approver. The local implementation must not be marked production-complete until this record exists.
