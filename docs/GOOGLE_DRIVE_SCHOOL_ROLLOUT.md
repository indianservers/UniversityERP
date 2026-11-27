# School-owned Google Drive connections

Deployed 8–9 November 2026 to the seven Gowthama/Madina school hosts and
`bestschool.app`. Each school administrator opens **Administration → Google Drive
backups & documents → Manage Drive integration** (`/GoogleDriveDocuments.html`).
The **Data Transfer → Google Drive** card also opens that same school-scoped
settings page. Its retired backup-mirror controls were replaced on 9 November
after the old shared-server message was reported; the global backup API remains
blocked. This frontend-only correction did not change school databases.

1. Choose **Connect / reconnect Google Drive** and select the school's own Google
   account. The ERP requests only `drive.file`, with offline access and an
   explicit account chooser. No Gmail mailbox permission is requested.
2. For documents, create/select a private ERP-managed folder and save settings.
   Existing document roles, student/staff bindings and publication rules apply.
3. For database backups, choose **Back up school database now**, then refresh the
   status. A separate private backup folder is created automatically. A job is
   completed only after Google reports the expected size and MD5 checksum.
   Its SHA-256 is retained in school backup history and Drive app properties.

Backups are **manual**, with no automatic schedule enabled. They contain the
school database, including database-stored photos. They do not contain server
application files or duplicate document binaries already stored in Drive.
Disconnect removes the stored school refresh token and preserves remote files.
The same account must be used to reconnect an existing school connection.

## Isolation and operations

Both documents and backups use `drive_document_connections` in the school's own
database, with AES-GCM encryption bound to the school scope. OAuth nonces are
single-use, expire after ten minutes and are tied to the original ERP session;
PKCE is required. BestSchool's existing institute-code login determines the
school database, so additional schools on the common hostname reuse the one
BestSchool callback while keeping separate school records and credentials.

The backup request never accepts a database name, file path or another school's
identifier. It captures verified server-side routing, makes a consistent
read-only InnoDB snapshot, and uploads in 1 MB chunks. One backup runs per server
at a time. Temporary exports use a private staging directory and are removed
after success or failure. Low disk space stops the export. An interrupted job
can be retried after its two-hour stale-job window. Failed remote uploads may
leave a partial private resource; they are never reported as completed.

`GOOGLE_DRIVE_SCHOOL_BACKUPS_ONLY=true` disables the legacy global backup routes
on these installations. The shared school's existing maintenance-route block
also remains in place. No automatic restore endpoint is provided.

## Google project

The user approved reusing InstituteERP for school ERP and TPODesk, retaining
the existing app name, homepage, domains and original client callbacks. The app
is External / In production. The Drive API is enabled and `drive.file` is the
only scope listed in Data Access. Eight exact document callbacks were added.
Client secrets were reused without rotation and stay server-side.

Privacy and terms are published on BestSchool. Callback access logs omit query
strings, and the existing backend callback log redaction remains enabled.

## Recovery

Both production servers have verified pre-change SQL and application archives
under `/var/backups/school-drive-20261108/`, with `SHA256SUMS` and `COMPLETE`.
These are **on-server recovery copies**, not off-server backups.
`integration-originals/files.json` records original integration files;
`proxy-originals.json` records proxy configuration backups. New tables are
additive and should be retained during an application rollback.

The protected `drive-environment-recovery.env` contains the Drive encryption
key and OAuth configuration. Keep it with a separately protected recovery copy;
never commit it or include it in school exports. Preserve the key when deploying
new releases: generating a replacement makes existing encrypted school refresh
tokens unreadable. Each server uses its own key.

Restore a school archive only into a **new, isolated database**, using
`school_backup.restore_new` and its recorded SHA-256. Verify the restored
fingerprints before any separately planned cutover. Never point a restore drill
at an existing production database.

## Validation and remaining live check

57 tests passed against isolated MySQL databases on each production server,
including OAuth replay/session checks, role and school boundaries, chunked
uploads, checksum rejection, legacy-route blocking, and a snapshot/restore drill
that verified source rows were unchanged. The frontend production build passed.
Production checks verified all eight school database mappings, exact callback
URLs, PKCE, scoped encryption, public HTTPS pages and unauthenticated API denial.
Additional live read-only exports used the actual runtime school credentials:
Gowthama Demo (396 tables / 1,069 rows) and BestSchool (380 tables / 85 rows).
Both were restored into new temporary databases with matching record
fingerprints, then only those temporary databases were removed. Callback query
redaction was verified in both proxy and backend logs with synthetic markers.

Google operations in automated tests use fake accounts/files. No real school
Google account was connected by the agent. Each school must complete its own
consent, then check its connection, upload/download a harmless test document and
make its first real Drive backup. Actual Google consent and remote file delivery
remain unverified until a school administrator performs that step.
