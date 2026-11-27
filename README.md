# University Management Software - Developer Starting Point

This file is the fast orientation guide for developers and AI coding agents. Read this before searching the repo.

## Project Layout

- `backend/`: FastAPI backend, MySQL connection helpers, routers, schema bootstrap, setup/repair flow.
- `frontend/`: Standalone HTML/CSS/JS pages. Most pages use `frontend/common/common.js` for API calls, auth, theme, school branding, and navigation helpers.
- `android-sms/`: Native Kotlin SMS and WhatsApp app, Gradle wrapper and messaging tests. See [Android setup and architecture](android-sms/README.md).
- `knowledgebase/`: deployment notes, database reference, and module-specific design notes.
- `docs/KNOWLEDGE_BASE.md`: longer orientation map for existing modules.
- `docs/STUDENT_ERP_TEST_CASES.md`: module-wise student QA checklist covering add, edit, delete, negative tests, and cross-module dependency verification.
- `docs/COMPLETE_USER_GUIDEBOOK.md`: full end-user handbook for module-wise ERP operations and day-to-day workflows.
- `logs/`: runtime logs.
- `version_2*_backup_*`: old local backup snapshots. Do not edit unless explicitly asked.

## Production Deployment

Recommended DigitalOcean setup:

- Apache serves `frontend/`.
- Apache reverse-proxies `/api` to FastAPI on `127.0.0.1:8000`.
- FastAPI runs as `erp-backend.service` through `systemd`.
- MySQL runs locally or through DigitalOcean Managed MySQL.

Deployment files are included in:

- `docs/GIT_DEPLOYMENT.md`
- `docs/DIGITALOCEAN_APACHE_MYSQL_DEPLOYMENT.md`
- `deploy/apache/erp-school.conf`
- `deploy/systemd/erp-backend.service`
- `deploy/env/erp-backend.env.example`
- `deploy/scripts/git_deploy.sh`
- `deploy/scripts/deploy_check.sh`

Quick backend update after pushing to GitHub:

```bash
cd /var/www/erp-school
sudo git pull --ff-only origin main
sudo -u www-data .venv/bin/python -m pip install -r backend/requirements.txt
sudo systemctl restart erp-backend
```

For split hosting with the frontend on Render or another static host, use `docs/SPLIT_FRONTEND_BACKEND_DEPLOYMENT.md`.

Do not commit production DB config files or secrets:

- `backend/db_config.json`
- `backend/master_db_config.json`
- `/etc/erp-school/erp-backend.env`

## Backend Starting Point

- Main backend app entrypoint: `backend/main.py`
- FastAPI app object: `app = FastAPI()` in `backend/main.py`
- Router registration happens in `backend/main.py` with `app.include_router(...)`.
- Startup schema bootstrap happens in `initialize_notification_schema()` inside `backend/main.py`.
- First-run install and repair API: `backend/SetupRouter.py`
- Database connection and schema utilities: `backend/database.py`
- Auth and role checks: `backend/AuthRouter.py`
- Current user dependency: `get_current_user`
- Admin role dependency pattern: `Depends(require_roles("admin"))`

When adding a backend module:

1. Create a router file, for example `SomeModuleRouter.py`.
2. Define `router = APIRouter(prefix="/api/some-module", tags=["Some Module"])` or explicit `/api/...` routes.
3. Add an `ensure_some_module_tables(conn)` function for additive table creation/repair.
4. Import the router in `backend/main.py`.
5. Register it with `app.include_router(SomeModuleRouter.router, dependencies=[Depends(get_current_user)])`.
6. Call its `ensure_*_tables` function during startup in `initialize_notification_schema()`.
7. Import it in `backend/SetupRouter.py`.
8. Add it to `_run_database_repair()` and the install flow so reinstall/repair creates the same schema.

## Database Rules

- Main tenant DB config: `backend/db_config.json`
- Master/multi-school DB config: `backend/master_db_config.json`
- Core schema SQL: `backend/management_software_schema.sql`
- Schema snapshots:
  - `backend/database_schema_snapshot.json`
  - `backend/database_columns_snapshot.json`
- Database repair endpoint uses `SetupRouter._run_database_repair()`.

Schema changes must be additive:

- Create missing tables.
- Add missing columns.
- Add indexes if needed.
- Do not drop or truncate live school data.
- Version updates must not force reinstall for working schools.

Important helper functions in `backend/database.py`:

- `get_db_connection()`: tenant DB connection, school-aware through request context.
- `get_master_db_connection()`: master DB connection.
- `ensure_database_and_tables_from_sql()`: core schema bootstrap.
- `ensure_all_tables_exist()` and `ensure_all_columns_exist()`: repair helpers.
- `_table_exists()`, `_ensure_columns()`, `_ensure_index()`: useful patterns when adding module schema.

## Frontend Starting Point

- Main dashboard: `frontend/index.html`
- Dashboard script: `frontend/index.js`
- Shared API/auth/theme helper: `frontend/common/common.js`
- Top admin menu library: `frontend/common/menu.js`
- Shared global CSS: `frontend/common/common.css`
- Current product version strings are visible in:
  - `frontend/index.html`
  - `frontend/index.js`
  - `frontend/common/common.js`
  - `frontend/Login.html`
  - `frontend/Install.html`
  - `frontend/Install.js`
  - `frontend/Reinstall.html`
  - `frontend/ApplicationLogs.html`
  - `frontend/package.json`
  - `frontend/package-lock.json`

When adding a frontend module:

1. Add `ModuleName.html`.
2. Add `ModuleName.js`.
3. Reuse `frontend/common/common.js`:
   - `apiClient`
   - `showToast`
   - auth/session helpers
   - theme initialization
4. Add page CSS only if module-specific styling is needed.
5. Add a dashboard card in `frontend/index.html`.
6. Add menu entry in `frontend/common/menu.js`.
7. If admin-only, add the page name to `forceAdminPages` in `frontend/common/common.js`.
8. Validate JS with `node --check frontend/ModuleName.js`.

## Current Important Modules

### Campus Operations and AI

- Backend: `backend/CampusOperationsRouter.py`
- Shared frontend CSS: `frontend/CampusOperations.css`
- Admissions Pipeline:
  - `frontend/AdmissionsPipeline.html`
  - `frontend/AdmissionsPipeline.js`
  - APIs under `/api/admissions-pipeline/...`
  - Tables: `admissions_pipeline_leads`, `admissions_pipeline_followups`
- Hostel Management:
  - `frontend/HostelManagement.html`
  - `frontend/HostelManagement.js`
  - APIs under `/api/hostel-management/...`
  - Table: `hostel_profiles`
  - Uses existing `studfulldetails` for student biodata. Do not duplicate student master data.
- Visitor Management:
  - `frontend/VisitorManagement.html`
  - `frontend/VisitorManagement.js`
  - APIs under `/api/visitor-management/...`
  - Table: `school_visitors`
- School Event Planner:
  - `frontend/SchoolEventPlanner.html`
  - `frontend/SchoolEventPlanner.js`
  - `frontend/SchoolEventPlannerManage.html`
  - `frontend/SchoolEventPlannerManage.js`
  - APIs under `/api/event-planner/...`
  - Tables: `school_event_planner`, `school_event_tasks`
- AI Academic Intelligence:
  - `frontend/AIAcademicIntelligence.html`
  - `frontend/AIAcademicIntelligence.js`
  - API: `/api/ai-academic-intelligence/overview`
  - Roadmap: `knowledgebase/ai-academic-intelligence-roadmap.md`

### Transport

- Backend: `backend/TransportRouter.py`
- Frontend:
  - `frontend/TransportManagement.html`
  - `frontend/TransportManagement.js`
  - `frontend/TransportManagement.css`
- Knowledgebase: `knowledgebase/transport-route-timing-stop-order.md`
- Key tables:
  - `transport_routeno`
  - `transport_stoppings`
  - `transport_transport`
  - `transport_vehicledetails`

### Fee Reports

- Backend app entry and fee report endpoints are in `backend/main.py`.
- Fee UI pages include:
  - `frontend/FeePayment.html`
  - `frontend/FeeReports.html`
  - `frontend/FeeMastering.html`
  - `frontend/FeeIntelligence.html`
  - `frontend/FeeAuditLog.html`
- Shared fee filter endpoints:
  - `/api/frmFeesReport/filters/initial`
  - `/api/frmFeesReport/filters/dependent`
  - `/api/frmFeesReport/reports`
  - `/api/frmFeesReport/summary`

### Student and Parent

- Add student: `backend/AddStudent.py`, `frontend/addStudent.html`, `frontend/addStudent.js`
- Edit/archive/restore student: `backend/EditStudent.py`, `frontend/editStudent.html`, `frontend/editStudent.js`
- Search student: `backend/SearchStudentRouter.py`, `frontend/SearchStudent.html`, `frontend/SearchStudent.js`
- Student detail: `backend/StudentDetailedViewRouter.py`, `frontend/StudentDetailedView.html`, `frontend/StudentDetailedView.js`
- Parent portal: `backend/ParentRouter.py`, parent pages in `frontend/parent/` plus root parent pages.

### Exams and Academic Analytics

- Main exams backend: `backend/ExamsMarksRouter.py`
- Progress reports: `backend/ProgressReportRouter.py`
- 3D academic dashboard:
  - `frontend/AcademicIntelligence3D.html`
  - `frontend/AcademicIntelligence3D.js`
  - `frontend/AcademicIntelligence3D.css`
- Statistics backend: `backend/StatisticsRouter.py`

### Faculty Planning

- Backend: `backend/LessonPlanRouter.py`
- Frontend:
  - `frontend/LessonsPlan.html`
  - `frontend/LessonsPlan.js`
- API base: `/api/lesson-plan/...`
- Tables:
  - `lesson_plan_master`
  - `lesson_plan_execution_log`
- Coupled data sources:
  - `faculty`
  - `faculty_profile_extended`
  - `faculty_performance`
  - `courseheads`
  - `primarydata_courses`
  - `primarydata_sections`

Use this module for class-wise lesson planning, live execution updates, homework/follow-up capture, and future AI teaching intelligence.

### Timetable Builder 2.0

- Backend: `backend/TimetableBuilderV2Router.py`
- Frontend:
  - `frontend/TimetableBuilder2.html`
  - `frontend/TimetableBuilder2.js`
- API base: `/api/timetable-builder-v2/...`
- DB-backed tables:
  - `timetable2_classes`
  - `timetable2_rooms`
  - `timetable2_subjects`
  - `timetable2_teachers`
  - `timetable2_teacher_subjects`
  - `timetable2_teacher_unavailability`
  - `timetable2_mappings`
  - `timetable2_schedule_days`
  - `timetable2_constraints`
  - `timetable2_draft_slots`
  - `timetable2_saved_master`
  - `timetable2_saved_slots`

This is the DB-backed version of the timetable builder. It keeps the same multi-step generation flow, saves class-section timetables centrally, and exposes saved timetable references to the Lessons Plan module.

## Auth and API Patterns

Frontend API calls should use:

```js
import { apiClient, showToast } from './common/common.js';

const res = await apiClient.get('/some-endpoint');
await apiClient.post('/some-endpoint', payload);
await apiClient.put('/some-endpoint/1', payload);
await apiClient.delete('/some-endpoint/1');
```

`apiClient` automatically prefixes `/api`, sends credentials, logs frontend events, parses JSON/text responses, and shows toast errors.

Backend route protection usually uses:

```py
from fastapi import APIRouter, Depends
from AuthRouter import require_roles

router = APIRouter(prefix="/api/example", tags=["Example"])

@router.get("/items")
def list_items(user: dict = Depends(require_roles("admin"))):
    ...
```

## Validation Commands

Run from this folder:

```powershell
@'
import py_compile
files = [
    r'backend\\CampusOperationsRouter.py',
    r'backend\\FeeReports.py',
    r'backend\\SetupRouter.py',
]
for file in files:
    py_compile.compile(file, doraise=True)
print('python-compile-ok')
'@ | python -
```

Check frontend scripts:

```powershell
node --check frontend\\AdmissionsPipeline.js
node --check frontend\\HostelManagement.js
node --check frontend\\VisitorManagement.js
node --check frontend\\SchoolEventPlanner.js
node --check frontend\\AIAcademicIntelligence.js
```

Useful search commands:

```powershell
rg --files
rg -n "include_router|FastAPI\\(" backend
rg -n "ERP 2\\.|School ERP" frontend backend docs knowledgebase --glob "!version_2*_backup_2026-04-*/*"
git status -sb
git diff --stat
```

## Backup and Git Workflow

The Git repository root is above this folder, so be careful when creating backups. Do not put backups under `c:\Indian Servers\ERP 2.0\AI School Management Software\` because `git add -A` from this repo can pick them up.

Recommended backup destination outside the repo:

```text
C:\Indian Servers\ERP_2.0_Workspace_Backups\
```

Safe backup example:

```powershell
$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$source = (Resolve-Path '.').Path
$backupRoot = 'C:\Indian Servers\ERP_2.0_Workspace_Backups'
$dest = Join-Path $backupRoot "web_fees_report_backup_$timestamp"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
robocopy $source $dest /E /XD .git .venv .vs version_2_1_backup_2026-04-15 version_2_backup_2026-04-14 release logs /XF *.pyc /NFL /NDL /NJH /NJS /NP
```

Git remote:

```text
origin https://github.com/indianservers/AI-School-Management-Software---MSSQL.git
```

Recent release commit example:

```text
dc31d5b Release ERP 2.3 campus intelligence modules
```

Use normal Git flow:

```powershell
git status -sb
git add -A
git commit -m "Short meaningful message"
git push origin master
```

Before committing, verify backup folders are not staged:

```powershell
git status -sb
```

If a backup accidentally appears staged, unstage it before committing:

```powershell
git restore --staged -- ../workspace_backups
```

## Current Version

- Current visible ERP version: `2.4.16`
- Previous visible ERP version: `2.4.15`
- Version bump rule requested by user: before git push, bump the visible `2.4.*` patch version by `+0.1`.
- For visible product version updates, search active files for `ERP 2.x` and update all active non-backup references.

## Important Safety Notes

- Do not run destructive Git commands like `git reset --hard` or `git checkout --` unless the user explicitly approves.
- Do not revert existing unrelated work.
- Avoid modifying generated backups unless explicitly requested.
- Do not commit local database credentials or backup directories unless the user explicitly wants them included.
- Treat `backend/master_db_config.json` and `backend/db_config.json` carefully because they can contain environment-specific connection details.
- For hostel management, keep student biodata in `studfulldetails`; only hostel-specific fields belong in `hostel_profiles`.
- For setup/repair, never wipe existing school data during version updates.

## Server Setup

1. Copy `backend/db_config.example.json` to `backend/db_config.json` and fill in the client's MySQL credentials.
2. Copy `backend/master_db_config.example.json` to `backend/master_db_config.json` and fill in the client's MySQL credentials.
3. Create `/etc/erp-school/erp-backend.env` with these required variables:

```bash
ERP_AUTH_SECRET=<generate with: python -c "import secrets; print(secrets.token_hex(32))">
ERP_CORS_ORIGINS=https://yourdomain.com
ERP_BOOTSTRAP_ADMIN_PASSWORD=<strong password>
```

4. Install Python dependencies:

```bash
pip install -r backend/requirements.txt
```

5. Enable and start the backend service:

```bash
sudo systemctl enable erp-backend
sudo systemctl start erp-backend
```

6. Run the deployment check:

```bash
bash deploy/scripts/deploy_check.sh
```

## College COE result release

Institute Setup sets the workflow for new exam offerings. Autonomous offerings use COE for final marks, approval and publication. Affiliated offerings support manual marks entry and university result import in the ERP. Existing offerings retain their prior workflow.

For affiliated colleges, open **Subject mapping setup** from **Marks entry**.
Save each university subject code against its ERP subject once. Future imports
reuse these mappings for the named exam and academic year. A mapped row uses
`university_number` and `university_subject_code`. In **University marks import**,
download the Excel template for the exam, fill the `source_reference` and the
configured component columns such as `marks.THEORY`, then upload the `.xlsx`
file. Preview reports errors by worksheet row and must pass before import.
Use text cells for university numbers that start with zero. The JSON import
also supports ERP attempt IDs and single-batch mapping overrides. Imported
results follow the usual review, approval and publication workflow. Marks
Analysis counts published college and university results separately.

For an isolated COE, prepare the matching college profile, curriculum, subject, enrolments, subject registrations, exam offering and assessment rules on both deployments. For fee-based exams, the isolated workspace also needs the linked fee receipts used for clearance. Export the roster from the ERP exam workspace and import it under **Exams** in COE. Matching uses the paper details and each student's enrolment year and term. Local database IDs can differ.

After COE publication, download **ERP results** and import the signed JSON in the ERP's **Results & publication** view for the matching offering. Set `COE_ERP_ISSUER` and `COE_ERP_PUBLIC_KEY` on the ERP to the COE issuer and Ed25519 public key. The ERP verifies the signature and assessment before it records the published results.

Use the signed public ZIP for the separate public results service. Affiliated colleges can create that ZIP from published results in **Results & publication**, using the same release signing settings. The ERP transfer JSON and access-code CSV contain student identifiers and are for private distribution. Each public results deployment accepts a single issuer. Where two databases share an issuer, their public paper IDs must be coordinated.

Run the normal tenant schema upgrade on the isolated exam deployment. Serve
`COELogin.html` and `COE.html` on the tenant's authenticated application origin.
College examination accounts can sign in on the dedicated COE page or use the
standard login. The controller dashboard and the scanning and evaluation queues
refresh every 15 seconds while visible. See the [COE operating cases](docs/coe-operating-cases.md).

Scanning keeps pending PDFs in memory in the open tab. Pause or retry there
without choosing the files again. The tenant schema upgrade adds the scan
filename field. Older scans continue to display by script number.
The same upgrade adds faculty assignment settings, in-app assignment updates,
scan-report acknowledgements, and controller shift checkpoints.
Set the following only on the exam deployment:

- `COE_RELEASE_ISSUER` identifies the college release authority.
- `COE_RELEASE_PRIVATE_KEY` points to its unencrypted Ed25519 PEM private key.
  Restrict filesystem access to the exam service account. Keep the key inside
  the exam network.

After marks are reviewed, approved and transferred, select **Publish and
create ZIP** in COE Marks Management. Transfer the signed ZIP to the public
deployment through the approved offline transfer process. Distribute the
separate access-code CSV privately to the corresponding students. The signed
ZIP contains grades, marks and code hashes. The private CSV contains student
IDs and lookup codes.

On the public machine, start the dedicated results application from the backend
directory using `python -m uvicorn COEPublic:app`. Configure TLS at the public
proxy and provision these settings:

- `COE_PUBLIC_ISSUER` matches the exam deployment's issuer.
- `COE_PUBLIC_KEY` points to the corresponding Ed25519 PEM public key.
- `COE_PUBLIC_DB` is an absolute path to the public SQLite database on persistent
  local storage. The parent directory must be writable by the public service.
- `COE_PUBLIC_IMPORT_TOKEN` is a separate high-entropy secret of at least 32
  characters. Restrict the import endpoint to the deployment operator where
  the proxy supports a separate access policy.

Set `COE_PUBLIC_ADMIN_USERNAME` (defaults to `admin`) and
`COE_PUBLIC_ADMIN_PASSWORD_HASH` for browser uploads. To generate the hash,
run this from the backend directory and enter a dedicated password:

```powershell
python -c "from getpass import getpass; from security import hash_password; print(hash_password(getpass()))"
```

Administrators can then sign in at `/admin/` over HTTPS, select the signed
public ZIP, and sign out. The browser login uses its own credentials and an
eight-hour session. The import token authenticates scripted uploads.
Apply any proxy access restrictions to `/admin/` and `/api/releases/import`.

For scripted uploads, send the ZIP as the raw body of an authenticated
`POST /api/releases/import` over HTTPS. For example, in PowerShell:

```powershell
curl.exe --fail-with-body -H "Authorization: Bearer $env:COE_PUBLIC_IMPORT_TOKEN" -H "Content-Type: application/zip" --data-binary "@results-1-1.zip" https://results.example.edu/api/releases/import
```

Students open the public service at `/` and enter their access code. A
corrected release replaces the previous public results for that paper, keeps
codes for continuing attempts, and rejects rollback to an older release.
The public service requires no exam database connection, ERP credentials, or
signing private key.
