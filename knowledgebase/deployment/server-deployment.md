# Server Deployment Knowledge Base

## Project Paths

- Local workspace: `c:\Indian Servers\ERP 2.0\AI School Management Software\web_fees_report`
- Backend entrypoint: `backend/main.py`
- Frontend build output: `frontend/dist/`
- DB config file: `backend/db_config.json`

## Backend Runtime

- App framework: `FastAPI`
- ASGI server: `uvicorn`
- Default backend bind used in project: `127.0.0.1:8000`
- Frontend expects API under `/api` or subfolder proxy like `/SchoolERPdemo/api` depending on server routing

## Local Run Commands

```cmd
cd /d "c:\Indian Servers\ERP 2.0\AI School Management Software\web_fees_report\backend"
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```cmd
cd /d "c:\Indian Servers\ERP 2.0\AI School Management Software\web_fees_report\frontend"
npm run dev
```

## Build Commands

```cmd
cd /d "c:\Indian Servers\ERP 2.0\AI School Management Software\web_fees_report\frontend"
npm run build
```

```cmd
cd /d "c:\Indian Servers\ERP 2.0\AI School Management Software\web_fees_report"
.\.venv\Scripts\python.exe -m compileall backend
```

## MySQL Configuration

- Runtime DB config is loaded from `backend/db_config.json` if present.
- Fallback environment/defaults are defined in `backend/database.py`.
- Snapshot currently shows default config keys: `host`, `port`, `database`, `user`, `password`.
- In production, keep two DB configs separate:
  - master DB: `erp_master`
  - school DB: `management_software`
- Use a dedicated MySQL user for the school DB rather than `root`.
- On the Ubuntu Droplet used here, socket-auth `root` was not usable from the backend, so grants were applied with a dedicated MySQL account.

Example `db_config.json`:
```json
{
  "host": "127.0.0.1",
  "port": 3306,
  "database": "management_software",
  "user": "root",
  "password": "123456"
}
```

## Files To Upload To Server

- `backend/`
- `frontend/dist/`
- `backend/db_config.json` after environment-specific setup
- Optional knowledge base docs from `knowledgebase/` for server reference

## Apache / Reverse Proxy Notes

- Serve `frontend/dist/` as static site.
- Proxy backend API to `http://127.0.0.1:8000/api/`.
- If hosted in a subfolder, proxy both the subfolder API path and any root `/api/` compatibility path if needed.

Example Apache shape:
```apache
ProxyPreserveHost On
ProxyPass        /SchoolERPdemo/api/  http://127.0.0.1:8000/api/
ProxyPassReverse /SchoolERPdemo/api/  http://127.0.0.1:8000/api/
ProxyPass        /api/  http://127.0.0.1:8000/api/
ProxyPassReverse /api/  http://127.0.0.1:8000/api/
Alias /SchoolERPdemo/ /var/www/indianservers/html/SchoolERPdemo/frontend/dist/
```

## Recommended Server Steps

1. Upload backend and built frontend.
2. Create Python venv and install `backend/requirements.txt`.
3. Configure `backend/db_config.json` for server MySQL.
4. Start Uvicorn on `127.0.0.1:8000`.
5. Configure Apache reverse proxy and static alias.
6. Reload Apache and verify `/api/setup/status` or other health endpoints return JSON.
7. Keep backend under a process manager like `systemd`, NSSM, or supervisor depending on OS.
8. After first login, verify the school schema exists and that `ERP_Users`, `ERP_Sessions`, `primarydata_courses`, `primarydata_sections`, and `stats_laststudentid` are present in the school DB.

## Production Notes From Droplet Deployment

- Target server used successfully: fresh Ubuntu Droplet with Apache + MariaDB + systemd.
- Deployed backend path on server: `/opt/web_fees_report/server-package-2026-04-06_22-47-24/backend`
- Deployed frontend path on server: `/opt/web_fees_report/server-package-2026-04-06_22-47-24/frontend`
- Apache served the frontend root directly and proxied `/api/` to `http://127.0.0.1:8000/api/`.
- `frontend/dist/` existed in the source tree, but the shipped package already contained the built static site under `release/server-package-2026-04-06_22-47-24/frontend/`.
- `backend/db_config.json` must point to the school DB (`management_software`) and `backend/master_db_config.json` must point to the master DB (`erp_master`).
- The install flow is only reliable if the schema dump has already been applied or can be applied during setup.
- If the app shows setup after login, check for missing school DB tables first before changing auth settings.

## Schema Artifacts Already Present In Repo

- `backend/management_software_schema.sql`
- `backend/database_schema_snapshot.json`
- `backend/database_columns_snapshot.json`

## Database Quick Facts

- Total tables in snapshot: `199`
- Attendance monthly tables: `attendance_monthlyattendance_course`, `attendance_monthlyattendance_student`
- Student master table used widely: `studfulldetails`
- Fees tables used by app: `fees_studentfeesstructure`, `fees_feestransactions`, `fee_consessions`, `fees_feestructure`
- Exam tables used by app: `Exams_Marks`, `Exams_PD_PaperNamesAndMaxPassMarks`, `Exams_PD_Exams_List`, `Exams_PD_Total_Papers`
