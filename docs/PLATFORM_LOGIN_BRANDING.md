# Common-URL login images

BestSchool uses `ERP_PLATFORM_LOGIN_BRANDING_FILE` to keep public login images
under platform control. The deployed value is
`/var/lib/bestschool-login-branding/branding.json`. Its directory is root-owned,
group www-data, mode 0750; the file is root-owned, group www-data, mode 0640.
School upload endpoints cannot write this file. It remains the recovery baseline.

The JSON contains `logo_url`, `login_header_image_url`, `login_left_image_url`
and `login_footer_image_url`, as base64 image data URLs or empty strings. The
current school profile's existing images were copied once during rollout;
school profile records were not changed. An empty platform logo uses a fixed BS
image. Operator changes to the file apply to subsequent login-info requests.

Login and parent login use `/api/school/login-info`. This endpoint reads the
operator images. A missing/invalid configured file fails closed instead of
using school-owned images. The direct login-image endpoint follows the same
policy. `/api/school/info` continues supplying the school-specific internal logo
because internal pages and printed documents use that existing API.

When this environment setting is present, school-profile responses include
`login_images_editable: false`. Setup hides/disables login-image controls and
explains that the internal school logo is still editable. Uploading or clearing
any login-image slot through the API returns 403 before database access. The
ordinary school logo upload remains allowed.

The seven separate production school domains have no setting and were not
redeployed for this change; their existing login-image customization remains.

BestSchool recovery archives and original-file manifests are in
`/var/backups/bestschool-platform-branding-20261109/`. SQL/application archive
checksums were verified before and after deployment. Eight targeted tests and
live API/static-asset checks passed; production school image bytes were checked
against their original snapshot. No schema migration was needed.

## Company-admin image controls

Company Admin has a **BestSchool login images** panel with upload, preview and
reset controls for the login logo, header, left-side image and footer. Only the
existing company owner session or company-admin credential can use
`GET /api/company-admin/login-branding` and
`POST /api/company-admin/login-branding/{slot}`. School cookies and delegated
company-staff roles do not authorize these endpoints. Mutations require the
company UI's custom request header and reject cross-site origins.

`ERP_PLATFORM_LOGIN_BRANDING_OVERRIDES_FILE` is configured as
`/var/lib/bestschool-login-branding-updates/images.json`. The backend owns its
private 0700 directory and writes the file atomically with mode 0600. Login
reads this override when present, otherwise the root-owned baseline. School
profile routes remain unable to change login images. Uploads allow PNG, JPEG
or WebP, up to 2 MB per slot. Revision checks reject stale edits and a process
lock serializes writers. Each save retains `images.previous.json`; a failed
audit write restores the prior configuration. Audit records contain slot,
reset flag and revision, without image bytes. Include both branding directories
in server recovery backups.

Recovery files for this extension are in
`/var/backups/bestschool-company-branding-20261109/`. All 28 company/branding
tests passed on the production server using isolated test fixtures. Live checks
verified company read/save, school-cookie denial, CSRF protection, stale edits,
audit persistence and 37 frontend assets. An already-empty header was saved as
a safe no-op, preserving the visible login appearance and all school images.
