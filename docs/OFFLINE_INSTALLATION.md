# Offline Installation Guide

This guide is for installing and running the ERP on a Windows computer without internet access.

## Deployment Modes

| Mode | Use case | Internet requirement | Tenant behavior |
| --- | --- | --- | --- |
| Standalone school system | One school computer/server inside the school office or LAN | Not required for daily use | Uses local MySQL and local frontend/backend |
| Cloud multi-tenant | Existing hosted product for multiple schools | Required for hosted access | Continues to use tenant host/subdomain routing |

For school standalone installs, keep `ERP_MULTI_TENANT_MODE` unset or false and use the local database config files. Cloud tenant deployment can continue with the existing multi-tenant registry and host routing.

## Required Software

Install these on the offline computer before running the ERP:

| Software | Recommended version | Why it is needed |
| --- | --- | --- |
| Windows 10/11 or Windows Server 2019/2022 | 64-bit | Host machine |
| MySQL Community Server | 8.0.x LTS | Main ERP database |
| MySQL Workbench | 8.0.x | Optional, useful for checking/importing database |
| Python | 3.12.x 64-bit | FastAPI backend |
| Node.js | 22.x LTS | Frontend dev server; Vite 8 requires Node `^20.19.0` or `>=22.12.0` |
| Git | 2.x | Optional, useful for code copy/version checking |
| Google Chrome or Microsoft Edge | Current offline installer | Browser for users |

Do not use Python 2.x or old Node.js versions. Node 18 will not work with the current Vite version.

## Backend Python Requirements

The backend install list is maintained in:

```text
backend\requirements.txt
```

Install those exact pinned versions for school standalone systems. To prepare an offline wheel folder on an internet-connected Windows machine:

```bat
py -3.12 -m pip download -r backend\requirements.txt -d offline_packages\python
```

Then copy `offline_packages\python` to the school computer and install with:

```bat
.venv\Scripts\python.exe -m pip install --no-index --find-links offline_packages\python -r backend\requirements.txt
```

## Known Working Project Package Versions

The current local virtual environment uses these Python package versions:

| Python package | Version |
| --- | --- |
| fastapi | 0.135.3 |
| uvicorn | 0.42.0 |
| websockets | 16.0 |
| mysql-connector-python | 9.6.0 |
| pydantic | 2.12.5 |
| python-multipart | 0.0.22 |
| cryptography | 48.0.0 |

The frontend lock file currently resolves these main packages:

| Frontend package | Version |
| --- | --- |
| vite | 8.0.3 |
| ag-grid-community | 35.2.0 |
| axios | 1.14.0 |

## Project Ports

| Service | URL |
| --- | --- |
| Backend API | `http://127.0.0.1:8000` |
| Backend API docs | `http://127.0.0.1:8000/docs` |
| Frontend | `http://localhost:5173` |

## Files Added For Running

Use these batch files from the project root:

| File | Purpose |
| --- | --- |
| `start_backend.bat` | Starts the Python/FastAPI backend |
| `start_frontend.bat` | Starts the Vite frontend |
| `start_erp_all.bat` | Opens backend and frontend in separate command windows |

## Offline Package Preparation

On an internet-connected computer with the same Windows architecture:

1. Download installers:
   - MySQL Community Server 8.0.x MSI installer
   - Python 3.12.x 64-bit installer
   - Node.js 22.x LTS 64-bit installer
   - Chrome or Edge offline installer
   - Git for Windows, optional

2. Prepare Python packages:

   ```bat
   cd backend
   py -3.12 -m pip download -r requirements.txt -d ..\offline_packages\python
   ```

3. Prepare frontend packages:

   ```bat
   cd frontend
   npm ci
   ```

   For easiest offline transfer, copy the full `frontend\node_modules` folder with the project. If you do not copy `node_modules`, you must prepare an offline npm cache or package mirror.

4. Copy the complete project folder, including:
   - `backend`
   - `frontend`
   - `docs`
   - `offline_packages`, if prepared
   - `frontend\node_modules`, if prepared
   - any database backup `.sql` file you want to restore

## Optional New Version Notification

Standalone school systems can run fully offline. If they later connect to the internet, the ERP can show a `New version available` banner when a newer release exists.

Configure this on the standalone backend machine:

```bat
set ERP_UPDATE_MANIFEST_URL=https://your-update-server.example.com/school-erp/latest.json
```

For permanent Windows service or batch-file use, add the same environment variable before starting `uvicorn`.

The update manifest URL must return JSON like:

```json
{
  "version": "2.4.14",
  "message": "Fee reports and offline install improvements are available.",
  "release_notes_url": "https://your-update-server.example.com/school-erp/releases/2.4.14",
  "download_url": "https://your-update-server.example.com/school-erp/installers/ERP-2.4.14.zip",
  "published_at": "2026-06-20"
}
```

Behavior:

- With no internet, the check fails silently and the ERP continues normally.
- With internet and a newer manifest version, users see a dismissible banner.
- The browser checks on page load and again when it comes online.
- The cloud multi-tenant deployment can use the same `ERP_UPDATE_MANIFEST_URL`; tenant routing continues as before.

## Install Software On Offline Computer

1. Install MySQL Community Server 8.0.x.
   - Choose server-only or full installation.
   - Keep port `3306`.
   - Remember the MySQL root password.
   - Start the MySQL service.

2. Install Python 3.12.x.
   - Tick `Add python.exe to PATH`.
   - Verify:

     ```bat
     python --version
     ```

3. Install Node.js 22.x LTS.
   - Verify:

     ```bat
     node --version
     npm --version
     ```

4. Install browser and Git if required.

## Configure MySQL

Open MySQL Command Line Client or MySQL Workbench as root and run:

```sql
CREATE DATABASE IF NOT EXISTS school_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'erp_user'@'localhost' IDENTIFIED BY 'SaiSatish123';
GRANT ALL PRIVILEGES ON school_erp.* TO 'erp_user'@'localhost';
GRANT ALL PRIVILEGES ON management_software.* TO 'erp_user'@'localhost';
FLUSH PRIVILEGES;
```

The current local config files already use:

```json
{
  "host": "localhost",
  "port": 3306,
  "database": "school_erp",
  "user": "erp_user",
  "password": "SaiSatish123"
}
```

Files:

- `backend/db_config.json`
- `backend/master_db_config.json`

Change these files if you use a different database name, username, password, host, or port.

## Install Backend Dependencies Offline

From the project root:

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install --no-index --find-links offline_packages\python -r backend\requirements.txt
```

If the offline wheel folder is not available and the computer has internet, use:

```bat
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

## Install Frontend Dependencies Offline

If `frontend\node_modules` was copied from the online computer, no install step is needed.

If you have internet or a configured local npm cache:

```bat
cd frontend
npm ci
```

## Database Schema Setup

Start backend and frontend first:

```bat
start_erp_all.bat
```

Then open:

```text
http://localhost:5173/Install.html
```

Use the install page for a fresh setup. It talks to the backend setup API and creates/repairs required tables.

If you need to manually import the base schema, use:

```bat
mysql -u erp_user -p < backend\management_software_schema.sql
```

For existing data, take a MySQL backup before repair or reinstall.

## Backup And Snapshot Safety

The ERP now keeps two backup artifacts:

| Artifact | Folder | Purpose |
| --- | --- | --- |
| Complete SQL backup | `backups` | Full restore-grade database backup with manifest, SHA-256 hash, row counts, and completion flag |
| Status snapshot JSON | `backups\status-snapshots` | Lightweight school/status snapshot for quick health review and comparison |
| Automatic ZIP snapshot | `backups\auto-snapshots\YYYY-MM\week-NN\YYYY-MM-DD` | Nightly restore-ready ZIP snapshot grouped for easy restore and deletion |

Backup hardening behavior:

- SQL backups are written as hidden `.partial` files first, then renamed only after the file is fully written.
- Each SQL backup gets a `.manifest.json` file with table count, row count, file size, SHA-256 hash, status snapshot, and completion marker.
- Restore is blocked if the manifest is missing, incomplete, hash-mismatched, or size-mismatched.
- Before a full restore, the ERP creates a safety backup automatically.
- Scheduled daily, weekly, and monthly backups use separate filenames and cannot overwrite each other.
- Automatic ZIP snapshots are created after the configured morning/evening times without user action.
- Automatic ZIP snapshots contain the SQL backup, manifest, status snapshot, and `backup-info.json`, then remove temporary unzipped files to save disk space.
- Setup/governance snapshot restore creates a safety snapshot before applying changes.

Useful optional environment settings:

```bat
set ERP_BACKUP_MIN_FREE_BYTES=1073741824
set ERP_STATUS_SNAPSHOT_RETENTION_LIMIT=120
set ERP_BACKUP_SCHEDULER_INTERVAL_SECONDS=3600
set ERP_AUTO_SNAPSHOT_TIMES=22:30
set ERP_SETUP_CACHE_TTL_SECONDS=600
```

Default retention:

- Daily scheduled SQL backups: latest 7
- Weekly scheduled SQL backups: latest 4
- Monthly scheduled SQL backups: latest 6
- Status snapshot JSON files: latest 120

Automatic ZIP snapshots are managed from `Secure Data Transfer -> Automatic ZIP Snapshots`. Admins can restore from a ZIP snapshot or delete old ZIP snapshots after typing the displayed confirmation text.

Stored SQL backups are managed from `Secure Data Transfer -> Restore Complete DB Backup`. Admins can download existing `.sql` backups, upload an ERP `.sql` backup or ZIP snapshot, validate it, and restore it through the same confirmation-protected restore workflow.

## Optional Google Drive Backup Mirror

Google Drive backup is an extra mirror. The normal local backup and restore process remains unchanged.

Configure the Google OAuth client on the backend machine:

```bat
set GOOGLE_DRIVE_CLIENT_SECRET_FILE=C:\secure\client_secret_google_drive_backup.json
set GOOGLE_DRIVE_REDIRECT_URI=https://indianservers.com/api/integrations/google-drive/callback
```

`set` only applies to the current command window. For deployments, either configure these as service/server environment variables or place the OAuth JSON at:

```text
backend\google_drive_client_secret.json
```

When that file exists, the ERP uses it automatically. `GOOGLE_DRIVE_REDIRECT_URI` can still override the redirect URI if needed.

Or set the client values directly:

```bat
set GOOGLE_DRIVE_CLIENT_ID=your-client-id.apps.googleusercontent.com
set GOOGLE_DRIVE_CLIENT_SECRET=your-client-secret
set GOOGLE_DRIVE_REDIRECT_URI=https://indianservers.com/api/integrations/google-drive/callback
```

Do not commit the Google client secret JSON to Git. Keep it outside the project folder or in a secure deployment secret store.

Google Drive behavior:

- Each tenant/school connects its own Google account from `Data Transfer -> Google Drive Backup Mirror`.
- The ERP uses the same tenant/database resolution already used by the app.
- Backups upload as ZIP files containing the SQL backup, manifest, status snapshot, and `backup-info.json`.
- The ZIP filename includes school name, branch name when available, and date/time.
- Drive downloads are saved under `backups\google-drive-imports`; restore should continue through the existing verified restore/import flow.

If Google redirects to `https://indianservers.com/api/integrations/google-drive/callback` and the browser shows `{"detail":"Not Found"}`, the domain is not routed to the ERP FastAPI backend yet. Add the proxy rules from:

```text
deploy\apache\indianservers-google-drive-callback.conf.example
```

Then reload Apache. The callback URL must reach the backend version that includes `GoogleDriveBackupRouter.py`.

## Run The ERP

Option 1, start both:

```bat
start_erp_all.bat
```

Option 2, start separately:

```bat
start_backend.bat
start_frontend.bat
```

Open the frontend:

```text
http://localhost:5173
```

Backend health check:

```text
http://127.0.0.1:8000/docs
```

## Common Problems

### Backend says MySQL connection failed

Check:

- MySQL service is running.
- MySQL port is `3306`.
- `backend/db_config.json` username/password match MySQL.
- Database user has privileges.

### Frontend opens but data does not load

Check:

- Backend command window is still running.
- `http://127.0.0.1:8000/docs` opens.
- Frontend is running on `http://localhost:5173`.

### `npm run dev` fails

Check:

- Node version is 22.x LTS or at least `20.19.0`.
- `frontend\node_modules` exists, or run `npm ci`.

### `uvicorn` not found

Install backend packages into `.venv`:

```bat
.venv\Scripts\python.exe -m pip install --no-index --find-links offline_packages\python -r backend\requirements.txt
```
