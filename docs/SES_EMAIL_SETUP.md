# Amazon SES email

BestSchool uses Python's standard-library SMTP and MIME implementation in
`backend/email_service.py`. Its server-owned identity is
`BestSchool <info@bestschool.app>` and its canonical links use
`https://bestschool.app`, including requests received through trusted deployment
aliases. Request Host, tenant branding and client From fields cannot select a
different sender. Reply-To is not invented.

Set `ERP_EMAIL_ENABLED=true`, `SES_SMTP_USERNAME` and `SES_SMTP_PASSWORD` in
`/etc/bestschool/erp.env` on the BestSchool server. Merge these values into the
existing private file; the example in `deploy/env/ses.env.example` contains only
placeholders. SMTP endpoint is fixed to `email-smtp.us-east-1.amazonaws.com:587`.
STARTTLS and certificate validation are mandatory; connections time out after
20 seconds. These SMTP credentials are not AWS API access keys.

The parent forgot-password flow sends only to the registered parent address in
the resolved school's database. It persists the hashed reset token before
provider I/O, preserves the existing 30-minute expiry and consumption rules,
escapes the HTML alternative, retains plain text, URL-encodes query parameters,
and limits token issuance to five requests per IP per school per hour. A lookup
miss never sends. Provider failure returns a generic error and does not claim
success. There is no automatic resend after an ambiguous outcome.

This rollout does not dispatch historical queue entries or enable bulk email.
Mobile-only reset requests retain the existing queue behavior; SMS is still not
connected. Other onboarding notifications remain development previews. No new
campaigns, tables, arbitrary-recipient HTTP API or DNS changes are introduced.

## Deployment

`scripts/deploy-school-ses.py HOST SMTP_CSV` prompts for the existing SSH password,
checks the known host key, authenticates SMTP without sending mail, backs up the
existing environment and router under a root-only `/etc/bestschool/ses-rollback-*`
directory, patches only the reviewed password-reset function, compiles the code
and restarts only `bestschool-erp`. It restores the prior router/environment on
a failed health check. It requires Paramiko on the operator's computer. Keep all
credentials in the private environment/secret store; do not commit a filled
example or credential CSV. Changes to other live source are preserved.

BestERP is implemented in the adjacent BusinessSuite repository's existing
`suite_email_transport.py`, configured with `EMAIL_SITE=besterp`,
`FRONTEND_PUBLIC_URL=https://besterp.app`, and `SITE_SES_SMTP_SERVER`,
`SITE_SES_SMTP_PORT`, `SITE_SES_SMTP_USERNAME`, `SITE_SES_SMTP_PASSWORD`. Its existing
SES provider and legacy credentials remain separate for explicitly selected
IndianServers/Interns Hub messages. Refer to that repository's deployment
instructions for its rollout. Do not deploy the school service into BestERP.

## Verification

Run `python -m unittest discover -s backend -p 'test_email*.py' -v` and the existing
`test_auth_safe_mode_reads.py` suite. Focused tests mock SMTP/provider calls and
cover branding, escaped multipart content, canonical links, sender isolation,
tenant lookup misses, committed token issuance, rate limiting and surfaced
provider rejection. No frontend or schema changes require a separate build.

Authentication alone does not verify IAM sender permissions, provider acceptance
or inbox delivery. With explicit live-test authorization, send at most one
labeled message per site to `saisatish@indianservers.com`; never use customers as
test recipients. No test emails are sent by the deployment script.

Deployment on 10 November 2026: BestSchool's running service environment was
verified with `ERP_EMAIL_ENABLED=true`; SMTP authentication succeeded from the
production host, and server-rendered From/HTML/plain-text checks passed. Eight
focused email tests and three existing authentication tests passed locally;
Python compilation and diff whitespace checks passed. No live test messages were
sent. The first startup timeout triggered rollback; the successful rollout's
rollback files are `/etc/bestschool/ses-rollback-20261110113951`. The running
service was active with zero automatic restarts after the successful rollout.
