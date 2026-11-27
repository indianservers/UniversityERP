# School WhatsApp onboarding

Each tenant uses its own database and encrypted account credentials. Install
`migrations/whatsapp_onboarding.sql` explicitly in each database before enabling
the feature. Requests do not create tables.

Configure these server environment variables (never commit their values):

- `ERP_WHATSAPP_APP_ID`, `ERP_WHATSAPP_APP_SECRET`, `ERP_WHATSAPP_CONFIG_ID`
- `ERP_WHATSAPP_API_VERSION` (currently `v26.0`)
- `ERP_WHATSAPP_TOKEN_KEY` (Fernet key; retain it when restoring databases)
- `ERP_WHATSAPP_VERIFY_TOKEN`
- `ERP_WHATSAPP_PUBLIC_ORIGIN` (stable HTTPS host for signed tenant webhooks)
- `ERP_WHATSAPP_ONBOARDING_ORIGIN` (central HTTPS signup host)

With `ERP_WHATSAPP_ONBOARDING_ORIGIN=https://edu.indianservers.com`, school
dashboards open `/WhatsAppConnect.html` on that origin. Only the central domain
needs Meta's JavaScript SDK allowlist. New school domains do not need separate
Meta configuration. The originating school must already exist in the tenant
registry and its administrator must remain signed in.

The school issues a ten-minute signed launch ticket containing an opaque state,
return origin, and expiry. The central page removes it from the address bar,
validates it through the database-free bootstrap endpoint, and launches Meta.
Authorization results return only to the exact school origin. The school checks
the popup source, central origin and state, then completes the exchange using
its authenticated API. Durable one-use state additionally binds the actor,
tenant, school and host. Access tokens are exchanged and encrypted server-side.

Serve the central HTML and built assets over HTTPS. Proxy only
`/api/integrations/whatsapp/onboarding/bootstrap` to the backend, preserving the
central Host header. This exact route is exempt from tenant resolution and has
no database access. Other school API routes still require registered hosts.
Do not apply a Cross-Origin-Opener-Policy that severs the school popup's opener.

Normal connections establish an app subscription and a signed tenant webhook.
An explicitly configured demonstration exception can preserve an existing
Business Suite subscription using `ERP_WHATSAPP_SHARED_WABA_ID` and
`ERP_WHATSAPP_SHARED_CALLBACK_URL`. That exception requires the app subscription
to exist and performs no subscription mutation. Delivery callbacks for that
shared sender remain with Business Suite, so the exception is not a complete
school delivery-webhook demonstration. Independent customers use normal routing.

Do not disconnect a live number merely to film onboarding. Meta may reject an
already registered sender with error 2655122. A Meta virtual-number option can
require business/display-name review before messaging; do not describe it as
ready to send until Meta confirms it.

Validation:

```powershell
# From backend
..\.venv\Scripts\python.exe -m unittest test_whatsapp_onboarding test_whatsapp_fees
# From repository root
node frontend/whatsapp-onboarding.test.js
node frontend/whatsapp-connect-central.test.js
```

These tests mock Meta. A review video additionally needs a real completed
authorization and, where relevant to requested permissions, verified message
delivery. A successful SDK popup launch alone does not establish those results.
