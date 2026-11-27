# College signup and trials

Public page: `/CollegeSignup.html` (linked from Login). Company owner review page:
`/CollegeApprovals.html` (linked from Company Admin). Signup is for authorized college
representatives; students use their institute's existing login.

Applications are stored centrally in `backend/college_signups.sqlite3`, outside the
web root. Override with `ERP_SIGNUP_DB` on durable local storage. Back up this file
with the tenant registry. It contains contact details; restrict filesystem access
to the backend service account. There is no public application-list or lookup API.
The company password is kept in memory by the approval page, never browser storage.

## Deploying the shared backend

- Enable `MULTI_TENANT_MODE=true`. Approval refuses standalone mode.
- Configure `ERP_DB_HOST`, `ERP_DB_PORT`, `ERP_DB_USER`, `ERP_DB_PASSWORD`; trial
  provisioning and subsequent tenant connections use these same credentials.
  Provisioning requires CREATE DATABASE/schema privileges. It refuses
  `PRODUCTION_SAFE_MODE=true` before creating anything. Use the owner's controlled
  provisioning window for schema maintenance.
- Host frontend and `/api` together on the public signup/company domain. Proxy
  `/api` to this backend. Those central onboarding APIs do not require a tenant.
- Before approval, configure the proposed college hostname with HTTPS and serve
  the same frontend and backend. Preserve the original Host header at the reverse
  proxy; do not accept arbitrary forwarded hosts. Each college needs its own
  hostname even though the application and backend are shared. The Vite development
  proxy changes Host; use the deployment proxy for real multi-host verification.
- The company owner verifies the contact, then approves with that hostname and
  trial length (1–90 days; default 14). The backend generates the institute ID and
  database name; neither can be supplied by applicants. It uses CREATE DATABASE
  without IF NOT EXISTS, initializes schema without copying existing students/HR,
  removes bootstrap accounts, and creates the college's single `admin` account.
  This existing application role is the college's Super Admin, not company owner.
- A failed schema verification does not register a hostname or grant access. An
  unregistered empty/partial database can remain after provisioning failure; the
  owner should inspect and clean it up. Retrying generates another unique DB.
- Successful approval shows random credentials once. Deliver them securely to
  the verified representative. No email is sent automatically. Existing Company
  Admin controls can reset access if credentials are lost.
- Trial expiry is evaluated on every tenant resolution and session check. Use
  **Record purchase / remove trial expiry** after payment is confirmed to remove
  the trial deadline. This records a purchase; it does not charge a payment method.
  Existing company tenant controls can suspend or revoke access. Trial expiry
  retains data and does not charge or delete anything automatically.

## Isolation boundary

One backend, one separate MySQL database per institute. Host resolution chooses
the database; signed sessions contain `school_id`, which must equal that host's
tenant ID. Requests with another institute's valid cookie are rejected before
route execution. Missing tenant context refuses local database fallback. This
does not retrofit row-level institute IDs into every table/query.

Legacy shared-server log viewing/deletion, installation/diagnostics, file-based
backup/snapshot operations, and Google Drive backups are disabled in multi-tenant
mode because their files/configuration are shared across the process. Ordinary
database-scoped data import/export remains available. Company management APIs
continue to require the separate company-owner password.

This change tests central routing and session boundaries, not every existing API
and file feature. Run the existing multi-tenant verification suite with two real
staging institutes before opening production signups, including student/HR reads,
writes, document downloads, and forged record identifiers. No production database
was provisioned as part of implementation.

## Checks

`python -m unittest discover -s backend -p test_college_signup.py`

`node scripts/build-college-pages.mjs` builds affected entrypoints into
`artifacts/college-signup-build`. `npm run build` from `frontend` builds the full app.
