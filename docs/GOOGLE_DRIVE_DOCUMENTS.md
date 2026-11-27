# Private Google Drive school documents

This integration is separate from the existing Google Drive **database backup** integration. It stores file contents in a school's private Google Drive folder and metadata, access rules, releases, versions, retry state and audit events in the school's MySQL database. No legacy files are automatically moved or deleted.

## Administrator setup

1. In Google Cloud, create/select a project and enable **Google Drive API**. Configure the Google Auth Platform branding, audience and consent screen. Declare only `https://www.googleapis.com/auth/drive.file` for this integration. Use an organization-controlled school account, not a teacher's personal account. Google documents `drive.file` as a non-sensitive, per-file scope; it does not authorize browsing all existing Drive files. See [Google's scope guidance](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
2. Create an OAuth client of type **Web application**. Register the exact callback URL. For this local installation it is `http://127.0.0.1:5174/api/drive-documents/oauth/callback`. Production requires `https://YOUR-SCHOOL-HOST/api/drive-documents/oauth/callback`. Keep the frontend and API behind the same origin, with `/api` reverse-proxied to FastAPI. The callback needs the original signed-in administrator session. Do not use the database-backup callback or a central cross-tenant callback. Do not open consent inside an embedded webview; use a normal supported browser. See [Google's web-server OAuth instructions](https://developers.google.com/identity/protocols/oauth2/web-server).
3. If the OAuth application is in testing, add the connecting administrator as a test user. Set the appropriate production audience/publishing status and complete any Google-required brand/domain verification before real deployment. Consent can be denied, expire, or be revoked independently of the ERP.
4. Set the server variables shown in [the environment example](../deploy/env/google-drive-documents.env.example). Generate a separate random token-encryption key using `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep the client secret and encryption key in the deployment secret manager/service environment. Do not commit them, paste them into the UI, put them in `VITE_` variables, or log them. Back up the encryption key separately; losing/changing it makes stored tokens and pending upload sessions unreadable. The application does not automatically load the example file.
5. For multiple tenant hosts in one backend process, configure `GOOGLE_DRIVE_DOCUMENT_REDIRECT_URIS` with each tenant ID and its exact callback URL. Register all of these URLs on the OAuth client. Each callback is checked against the session and resolved tenant; there is no host-isolation exception for this integration.
6. Apply the additive migration **to every school/branch database that will use this feature**. Existing schema bootstrap is intentionally not used for document tables:

   ```powershell
   .\.venv\Scripts\python.exe scripts/migrate_drive_documents.py --school-id 1
   # In multi-tenant mode, use one explicit configured tenant per invocation:
   .\.venv\Scripts\python.exe scripts/migrate_drive_documents.py --tenant-id branch-a
   ```

   The migration is [20261105_drive_documents.sql](../backend/migrations/20261105_drive_documents.sql). Re-running it is safe. It creates new tables and does not migrate legacy documents. The migration has been applied to the local default school database during implementation; other deployment databases still need it.
7. Restart FastAPI so it reads the server environment. Open **Administration → System Defaults → Google Drive documents → Manage Drive integration**, or `GoogleDriveDocuments.html`. Connect the Google account, create a private folder, select it, save the storage settings, then use **Check connection**. The default size limit is 25 MB; administrators can configure 1–50 MB.
8. Bind ERP student/staff usernames to the correct stable student/staff record IDs. Configure exact year/class/section/subject document assignments for teacher/faculty usernames. The legacy ERP does not consistently associate logins with those records; no username-to-ID guess is made. Use the timetable's class/section/subject values. Grant non-admin users access to the appropriate screens through the existing ERP page-access configuration where needed.

## Folder selection and privacy

The administrator selects among **private folders created by this integration for this school**. It deliberately does not request full-Drive scope or expose an access token to a frontend Google Picker. Arbitrary pre-existing folders, externally shared folders and Shared Drives are not supported by this implementation. If selecting those becomes necessary, add an explicit, reviewed Picker/authorization workflow; do not broaden scope silently.

The root folder is locked after the first document. Existing files are never moved automatically. Reconnecting must use the original Google account. Disconnect removes the ERP's encrypted credential and disables storage access; it preserves all Drive files and metadata. It does not globally revoke Google account grants (which could affect another client); the administrator can revoke Google access separately in their account settings.

Each root and file carries a hashed tenant-and-school namespace in Drive `appProperties`. The ERP verifies app ownership, namespace and absence of sharing before use. No `anyone`, domain or public-link permission is created. Downloads and previews are served through an authenticated ERP endpoint, never by redirecting to a Drive sharing URL. Drive IDs in metadata are not access credentials. Google account owners remain a trust boundary: the ERP cannot prevent an owner from sharing files outside the app; it detects sharing and refuses to serve such a resource.

## Organization and associations

- `Students / Admission Year / Student ID / Admission Documents | Certificates | Other Documents`
- `Academics / Academic Year / Class / Section / Student ID / Report Cards`
- `Staff / Staff ID / Employment Documents | Qualifications | Other Documents`
- `Finance / Academic Year / Student ID / Fee Receipts`
- `Learning Materials / Academic Year / Class / Section / Subject`
- `Circulars / Academic Year / Category`

Labels include a short hash of their source IDs, so different IDs that sanitize to the same readable folder name cannot collide. The legacy ERP represents class/section/subject associations by their existing values; student and staff associations use `Stud_ID` and `Facultyid`. Admission year is derived from recorded joining/intake data, with an explicit “not recorded” folder when unavailable, rather than guessing the current year. These values are frozen on the document record. Promoting a student does not move or detach historical files.

Before a student exists, admission forms can be attached to a saved admission lead under an `Admission lead <ID>` folder. They retain the stable lead association. When the existing admissions workflow sets `converted_student_id`, the linked lead files also appear in that student's authorized document list; no file move or automatic migration occurs.

## Integrated screens and generated documents

- Admissions Pipeline and Add Student: a Drive panel for saved lead/student admission forms and related documents.
- Student Detailed View: documents for the selected stable student ID.
- Faculty HRM, Faculty Profile 360 and Faculty Document Vault: Drive panels alongside existing local/database-backed staff files.
- Progress Report: existing PDF export also submits a private Drive copy. Batch exports are split into per-student PDFs before storage; a whole-class PDF is never released as one student's report.
- Fee Payment: PDFs produced by the existing receipt PDF builder are also submitted to Drive, associated with the receipt source, student and academic year.
- Transfer Certificate: **Save certificate PDF to Drive** creates a real PDF from the saved certificate, downloads a local copy and stores a private draft. Existing HTML downloads and print flows remain unchanged. The template editor itself has no student association, so templates are not silently filed as student certificates.
- Assignment Tracker: learning-material uploads for its selected class/section/subject. Enter the academic year in the Drive panel when the screen does not supply one.
- Mega Communication: circular attachments stored as drafts independently of the existing messaging flow; uploading does not send a message or publish the circular.
- Document Library: authorized upload, preview, download, replacement, version access, explicit staff grants, publishing and deletion.
- Parent Dashboard → Documents: published files released to the selected linked child, including class learning materials/circulars released to that child.

Browser/system print dialogs do not expose their generated bytes to JavaScript. Print-only outputs are not claimed as archived PDFs: use the actual PDF export, the certificate PDF action, or a manual document upload. A failed cloud copy does not undo a local PDF download. When Drive is enabled and an upload fails, the generated-PDF notice offers an explicit retry using the original bytes.

## Authorization and approval

All decisions are server-side; frontend controls are convenience only. Each request resolves the existing school/tenant DB boundary and a namespace derived from the verified session. A main ERP cookie cannot substitute for the parent cookie. Unknown roles and missing identity/assignment mappings are denied.

- Administrators manage integration, release approvals, grants, audit and deletion. Other roles cannot publish, delete or change storage settings.
- Admissions/admission/receptionist roles can upload/read/replace admission documents and student certificates, but not finance or medical documents.
- Accounts/accountant/cashier roles can upload/read/replace fee receipts, not identity/employment/medical documents.
- Teachers/faculty can upload/read/replace standard reports/certificates/materials within their explicit year/class/section assignment, with subject matching when a subject is specified. They cannot bypass sensitive classifications through a grant.
- Staff can read their own staff documents after an explicit login binding. Other standard records need an explicit document grant. Own-document access does not imply HR editing rights.
- Students need an explicit identity binding, a published version and a release to that student ID.
- Parents need a live existing parent-child mapping, a published release to that child, and existing `can_view_fees`/`can_view_exams` permissions for relevant receipts/reports/certificates.

New uploads and replacements are drafts. Administrators explicitly publish approved versions to intended student IDs. Class material recipients are validated against the class/section at publication; releases are snapshotted by version so promotions do not erase historical access. Replacing a document returns its current state to draft. Unpublishing immediately removes portal access, including prior-version access until publication resumes. Identity, medical and employment files cannot be published to student/parent portals. Existing issuing/printing/communication actions are not replaced or treated as automatic approval.

## Safe retries, versions, failures and retention

The server reserves and commits a pre-generated Drive ID and an operation record before upload. It uses 1 MB resumable chunks (multiples of Google's 256 KB requirement), stores the encrypted resumable session, checks the committed range on retry and checks for an already-created file after an ambiguous timeout. This follows [Google's upload/retry guidance](https://developers.google.com/workspace/drive/api/guides/manage-uploads). A school-level MySQL advisory lock serializes folder allocation, version changes and disconnect.

Retry the **same original file and metadata** after interruption. The browser stores only the retry-key mapping in session storage, not file contents or OAuth tokens. Reusing an operation key for changed content is rejected. Generated PDFs have stable source references (receipt/certificate/report context); regenerating changed content creates a new version of the same document, not a second logical document. Identical content/filename does not create another version. The UI distinguishes transfer-to-server progress from the saving-to-Drive stage.

All versions have separate private Drive IDs and retained metadata. Replacements require the expected current version. Missing Drive files, changed binary content, outside sharing, revoked consent and quota/permission failures produce controlled errors. File IDs are not reassigned to unrelated records. Google access/refresh errors are sanitized; tokens, codes and callback query strings are not logged by application or Uvicorn access logging. The reverse proxy must also omit callback query strings from its logs.

Deletion requires confirmation and administrator authorization. It first tombstones the ERP record, immediately blocking content access, then moves each Drive version to Trash. A failed cleanup is retried by repeating the same delete action. Metadata/audit history remain. A deleted logical source is not silently resurrected by re-exporting it; the administrator must deliberately choose a new source reference for new content. Direct Drive restore alone does not remove the ERP tombstone. Do not delete pending-upload records in SQL: retry them, or use the audited administrator delete action.

Supported formats are PDF, JPEG, PNG, WebP and common Word/Excel/PowerPoint files. The server validates extension, MIME derivation, signatures and OOXML structure, rejects known OOXML macro containers and bounds incoming bodies and file size. Office files are downloads, not browser-executed previews. This is format validation, not malware scanning; apply the school's antivirus policy separately. Default storage is limited to 25 MB per file, configurable up to 50 MB; proxy request limits should allow 52 MB of multipart overhead.

## Verification and operational limits

Install test dependencies with `.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt`.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s backend -p test_drive_documents.py
$env:ERP_DRIVE_MYSQL_TESTS='1'
.\.venv\Scripts\python.exe -m unittest discover -s backend -p test_drive_documents.py -v
npm --prefix frontend run build
```

The opt-in MySQL suite creates and drops its own randomly named `erp_drive_test_*` database, using a fake Drive adapter. It does not upload school data to Google or modify production records. Its database user needs create/drop-database permission for tests only; the production application does not. Unit tests cover server roles, parent audience, exact assignments, scope isolation, file validation, token encryption, sharing rejection and resumable-chunk recovery. Database tests cover associations, admission conversion, promotion, publishing/releases, parent fees restrictions, safe retries, versions, disconnect, deletion cleanup and OAuth nonce/session replay.

No live Google Cloud credentials or user consent were provided during implementation. Actual account consent/reconnect, refresh-token revocation, Drive folder creation/selection, content upload/download/preview and quota behavior must still be exercised with a configured school test account before production rollout. A passing fake-Drive test is not evidence of a live Google transaction.
