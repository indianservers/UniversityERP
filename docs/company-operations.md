# Indian Servers company administration

Open `CompanyAdmin.html`. The default company owner is **saisatish@indianservers.com**. Sign in with this email and the existing company-admin password configured through `ERP_COMPANY_ADMIN_PASSWORD` (or the existing server-generated `.company_admin_secret`). No public default password is introduced and the email alone grants no access. This is a password-authenticated owner identity, not Google/Microsoft SSO or email verification.

The login creates an eight-hour HttpOnly, SameSite=Strict session cookie. Session tokens are hashed with the company secret and stored in the MySQL company master's `company_sessions` table; logout revokes them server-side. Explicit offline/test deployments with `ERP_COMPANY_STORE=sqlite` use `backend/company_access.sqlite3` instead. Rotating the company secret invalidates existing sessions. There are at most ten login attempts per direct peer in fifteen minutes. The existing secret header remains available for deployment tools and older company screens; school ERP accounts cannot use it without the company secret.

Use HTTPS in production, with trusted proxy scheme forwarding configured. Set `ERP_COMPANY_COOKIE_SECURE=true` to explicitly require secure cookies behind TLS termination. Sessions and audit history require a persistent company master database. In the explicit SQLite adapter, `ERP_COMPANY_ACCESS_DB` can override the local ledger path. Do not copy the runtime ledger into school deployments. Independent backend installations need a central control-plane integration for fleet-wide management.

The MySQL company deployment can temporarily serve company administration on an
existing school hostname by setting `ERP_COMPANY_ADMIN_HOSTS` to that exact host
(comma separated if more than one is needed). When set, company APIs are denied
on every other hostname, including unknown hosts. This changes routing only:
company passwords, company sessions and origin checks remain mandatory, and a
school cookie grants no company access. With the setting unset, company APIs
remain unavailable on school hostnames. To move administration later, configure
the new host with TLS and proxy routing, then replace the setting and restart the
shared backend. Do not add a wildcard or change the school's database assignment.

Cookie-authenticated browser requests must originate from the company API host. If the company frontend is hosted separately, explicitly allow its origin through `ERP_COMPANY_ADMIN_ORIGINS` (comma separated), in addition to the normal CORS configuration. Do not include school-client origins in the company allowlist.

The first section of the main page now provides:

- Existing application summaries link to `/platform/index.html` for review. The enhanced workflow requires review, a checklist and explicit limits; it uses expiring administrator invitations and never returns a password. See `PLATFORM_ONBOARDING.md` for migration, access, tests and limitations.
- School list with search and subscription filters; trial expiry, paused reason, pack, monthly allowance, daily/weekly/monthly API counts, server errors, average response time, API response data, and last measured API hour. Usage is sourced from the shared usage ledger, not inferred from login counts.
- Per-school link to Usage & Statistics for charts and pack pricing, and an explicit database-verification action. Unknown database health is labelled “Not checked.”
- Subscription pause, resume, trial extension (1–90 additional days), and manual activation of an ongoing subscription, each requiring a reason. These changes do not collect or record payment.
- Recent subscription audit history recording actor, school, action, reason, and subscription fields before/after.

Pause sets `settings.subscription_status=paused`; it preserves data, deployment status, and the original subscription type. New school HTTP requests and WebSocket connections are denied through tenant routing. Existing open WebSocket connections are not proactively disconnected. Trial clocks continue during pause. Resume removes the pause but does not extend an expired trial or enable an administratively disabled school. Trial extension uses the later of the current expiry or now, and leaves pauses in place. Manual activation removes trial-only expiry checks but also leaves existing pauses/administrative disablement intact. Pack changes are separate in Usage & Statistics.

In the shared MySQL deployment, the company master is the authoritative tenant directory. Directory updates serialize on its revision row and invalidate worker caches through the new revision; subscription changes and operation audit history use the same company store. The explicit offline JSON adapter replaces its registry file atomically. See `DATABASE_ISOLATION.md` for account boundaries, migration and backup procedures.

Run `python -m unittest test_platform_onboarding test_company_operations test_college_signup test_usage_meter test_tenant_config -v` from `backend/` to cover owner login, revocation, rate limits, tenant access, trial lifecycle, company-only operations, approval provisioning, and usage isolation.

For current onboarding acceptance testing, use `scripts/serve-platform-qa.py`, `scripts/qa-platform-onboarding.py`, and `scripts/qa-platform-capacity.py` as described in `PLATFORM_ONBOARDING.md`. The earlier `qa-company-admin-e2e.py` runner used the retired plaintext-password approval endpoint and is superseded for signup approval. No school administrator receives platform privileges.
