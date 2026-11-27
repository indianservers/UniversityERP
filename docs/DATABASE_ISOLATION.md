# Company master and isolated school databases

The company control plane uses one MySQL database, normally `erp_master`.
`company_tenants` and `company_tenant_hosts` are the authoritative directory.
Applications, review history, invitations, company sessions/team, subscription
settings, usage/billing aggregates, and workload leases live in this database.
Subscription/module/limit settings are stored with the tenant's JSON payload in
MySQL, not in a JSON file. JSON and SQLite are explicit offline/test adapters;
they are not a fallback when MySQL fails.

Each approved school receives a new MySQL database and a unique DML-only MySQL
account restricted to that database. Students, parents, school users/sessions,
classes, sections, attendance, marks, fees, staff and operational records stay in
the school database. The master stores only management metadata and aggregates.
Runtime account passwords are encrypted in `company_school_credentials`; retain
the permanent `ERP_TENANT_CREDENTIAL_KEY` outside the database backup. Rotating it
requires re-encrypting existing credentials first. `ERP_AUTH_SECRET` is supported
as a compatibility encryption key when the separate key is absent; production
launcher requires the separate key.

## Request and approval routing

School API requests resolve their Host header through the indexed master host
directory. Unknown, paused, inactive, expired or unactivated schools fail closed.
The signed session must belong to the selected school. Missing tenant context,
changing a request's tenant, or overriding its connection to a different database
is rejected. A school database cannot reuse another school's database name or
the master database name. Database names are globally unique across the fleet. Permanent ownership records
prevent reassignment even after a school is removed from the directory.

Public signup -> pending -> company review -> checklist approval -> provision
new owned database -> one-use administrator activation -> school login. Approval
does not create a school session. Provisioning retains the reserved identity for
safe retries. Approvals work with `PRODUCTION_SAFE_MODE=true` through an internal,
request-local company maintenance scope. School requests can never enter that
scope. Normal school requests do not repair schemas or bootstrap users.

Company APIs are rejected on school hostnames. Owner, reviewer, support and
analyst sessions are separate from school sessions. The platform directory is
paginated (20 schools per page, maximum 50); browsing it does not inspect all
1,000 school databases at once. School resource counts are read on demand and
only aggregate counts leave a school database.

## Connection and workload budgets

Use `deploy/company-scale.env.example` and `python scripts/serve-company.py`.
The launcher uses the declared `ERP_BACKEND_PROCESSES` as its actual worker count.

- `ERP_DB_CONNECTION_BUDGET=120`: budget for this application deployment, divided
  across its declared workers. Four workers each permit at most 30 sockets.
- `ERP_TENANT_CONNECTIONS=4`: maximum checked-out sockets per school per process.
- `ERP_SCHOOL_DB_MAX_CONNECTIONS=12`: MySQL account limit across processes.
- `ERP_DB_IDLE_SECONDS=60`: idle connections expire during pool activity.
  Idle connections are also evicted immediately when another tenant needs the
  socket budget. An inactive server can retain at most the configured budget.
- `ERP_DB_WAIT_SECONDS=2`: bounded wait; saturation returns HTTP 503.
- Some capacity is reserved for company operations. Connections are created on
  first use, not when a tenant or ORM engine is registered. ORM sessions share
  the same manager through a NullPool creator. Released sessions are rolled back
  and reset before reuse. Credentials and database identity form the reuse key.
- `ERP_SCHOOL_REQUEST_CONCURRENCY=12`, `ERP_SCHOOL_REQUESTS_PER_MINUTE=600`, and
  `ERP_SCHOOL_JOB_CONCURRENCY=1`: independent per-school limits stored in MySQL,
  shared by workers. `ERP_SCHOOL_REQUEST_WAIT_SECONDS=5` allows brief request
  bursts to wait for a concurrency slot without holding a database transaction.
  Sustained saturation returns 429 with Retry-After and X-School-Limit identifying
  concurrency or rate. Rate exhaustion is rejected immediately, with Retry-After
  set to the remaining seconds in the minute window. Leases expire
  after worker failure and renew while requests/jobs are alive. The rate limit
  uses a fixed minute window. WebSocket lifetime is not an HTTP request budget.

All application and separate job processes must be included in capacity planning.
Separate worker deployments need their own reserved share of the MySQL budget;
`ERP_DB_CONNECTION_BUDGET` is not a server-wide semaphore between independently
launched deployments. MySQL's per-user limits provide an additional cross-process
bound. Keep MySQL max_connections above all application/job budgets plus DBA and
monitoring headroom. Do not create one backend or MySQL container per school.

Provisioning/migrations use `ERP_PROVISION_DB_*`, separate from school runtime
credentials and the master account. The master runtime account needs only the
control-plane tables after initialization; run initialization with an appropriate
maintenance account. Configure `ERP_DB_HOST` / `ERP_DB_PORT` for the initial school
server and `ERP_SCHOOL_DB_USER_HOST` for the backend's MySQL account origin.

## Explicit migration and rollback

Stop legacy company writes while importing; retain source copies until checked.
Set master credentials and permanent secrets in the service environment. Commands
below run from the repository root using its Python virtual environment.

```powershell
.venv/Scripts/python.exe scripts/company-db.py init
.venv/Scripts/python.exe scripts/company-db.py import-legacy --registry C:/migration/tenants.json --signups backend/college_signups.sqlite3 --access backend/company_access.sqlite3 --usage backend/usage.sqlite3
```

Omit missing source arguments. SQLite sources are opened read-only; each imported
row is verified. Identical rows can be retried; conflicting keys stop the import.
Import commits each source independently. The importer never deletes the source.
Existing tenant JSON imports require provisioning school-specific credentials
before enabling multi-tenant runtime; missing credentials fail closed. Do not
silently reuse a company's DBA account for an imported school's runtime login.

`erp_schools` remains a legacy metadata directory for standalone installations;
multi-tenant school requests use `company_tenants`. Migrate existing hostname
assignments from the deployment's actual registry; do not invent school domains.
If the old master contains operational records, migrate them into the matching
school database and verify ownership/conflicts before retiring those tables.
The empty-table retirement command intentionally refuses nonempty tables:

```powershell
.venv/Scripts/python.exe scripts/company-db.py retire-empty-legacy --schema-backup backups/master-legacy-schema.json
.venv/Scripts/python.exe scripts/company-db.py migrate-schools --batch-size 10 --concurrency 2
```

Each school records version, checksum, running/applied/failed state and timestamp
in `school_schema_versions`. Migration and backup coordinate through a per-school
schema lock. A migration failure stops the rollout after its current batch. MySQL
DDL is not transactional: failed migrations are retried idempotently, not falsely
reported as rolled back. Take school backups first. Future schema changes require
a new migration version; never change an already-applied version in place.

## Local backup and school restore

Local storage is the selected destination for this installation. Google connector
delivery is deferred. No external backup upload or email delivery was performed.

```powershell
.venv/Scripts/python.exe scripts/company-db.py backup-school TENANT_ID --local-dir backups/schools
.venv/Scripts/python.exe scripts/company-db.py backup-schools --local-dir backups/schools --concurrency 1
```

Each school has a separate directory, gzip JSON-lines archive, SHA-256 and manifest.
Backups stream a consistent InnoDB snapshot. Unsupported views, non-InnoDB tables,
triggers, routines or events cause an explicit failure; use native MySQL backups
for those cases. Restore drills verify archive checksum, every table's row count
and record-content fingerprints and create a new random `restore_drill_*` database;
they cannot overwrite an existing school. Keep the local backup directory outside
web-served folders and restrict access. Configure periodic execution in the host's
existing scheduler; this change does not install a new OS task. The legacy shared
backup scheduler is disabled in multi-tenant mode.

`school_backup.restore_new(path, restore_server_config, expected_sha256)` is the
restore-drill API. Prefer a separate restore server in production. Optional
S3-compatible delivery is available via `--bucket` after installing boto3; it
verifies downloaded object bytes. Google connector integration can replace this
delivery step without changing the school archive format.

## Verified scope

`scripts/qa-school-isolation.py` creates six real synthetic schools through public
signup, company checklist approval and private activation. Each imports 564 related
records, including 60 students, three classes, six sections, attendance, marks and
fees. It tests owner lifecycle controls, school credentials and session isolation,
master-table separation, and a single-school backup/restore. It can resume a
previous synthetic run using `--resume RUN_ID`.

`scripts/qa-school-limits.py RUN_ID` verifies duplicate DB rejection, fail-closed
routing, 1,000 directory entries without school sockets, connection saturation,
distributed request/job/rate limits, company role boundaries and idempotent schema
migration batches. Test artifacts and synthetic DBs are retained for inspection.
Browser checks verified owner sign-in, all six schools and suspend/reactivate.

These checks establish isolation and bounded resource use, not a guarantee that
one unspecified server can serve 1,000 simultaneously busy schools. Peak workload,
hardware, table-cache settings, disk I/O and MySQL memory still require load testing.


## Approval account isolation

Approval creates a fresh random school MySQL account, never adopts an existing
account, and grants only SELECT, INSERT, UPDATE and DELETE on that school's
schema. Database-level grant identifiers escape underscores when MySQL wildcard
grants are enabled; partial_revokes servers use literal identifiers instead.
School accounts receive no global SHOW DATABASES or grant privileges. MySQL may
still expose its built-in metadata schemas; other school schemas are hidden.

The existing ERP_MASTER_DB_USER account also receives these four privileges on
every newly approved school schema. Set ERP_COMPANY_DB_USER_HOST to the host part
of that existing MySQL account (default localhost). ERP_PROVISION_DB_USER must
have CREATE USER and permission to grant these privileges on the school server.
Company schema maintenance continues to use the separate provisioning account.
The legacy /schools/provision route is disabled in multi-tenant mode; use the
onboarding approval workspace. Existing school accounts are not automatically
replaced by this change. Start shared deployments with scripts/serve-company.py.
School operational records remain separate; the company directory and encrypted
runtime credentials remain in the company control-plane database.


## Existing schools: local-only account migration

Run `.venv/Scripts/python.exe scripts/isolate-local-schools.py` for an inventory;
add `--apply` to migrate the local school databases. The command refuses remote
MySQL hosts before connecting. It excludes control-plane and restore-drill
schemas and refuses ambiguous shared ownership rather than copying mixed data.
Already separate databases retain their names, tables and records.

Each database receives before/after gzip backups with matching row counts and
content fingerprints. A temporary school-table read lock prevents concurrent
local writes during comparison and is released even on failure. Resume an
interrupted run with `--apply --resume artifacts/local-school-isolation-RUN`. Fresh school accounts are checked against every other
local schema using SHOW DATABASES and USE before runtime credentials switch.
Previous dedicated school accounts are locked and their open sessions closed;
company/root access is retained. Re-running reuses verified local accounts.

Machine-local credentials are encrypted in backend/.local-school-credentials.json
with backend/.local-school-credentials.key. Both are excluded from Git. Keep the
key and vault together for local recovery. Loopback school connections consult
this vault; remote connections never do. The local company account remains the
maintenance identity. These local files must not be copied to production.
No production migration, push, deployment or remote database access is performed
by this workflow. A production rollout requires a separately reviewed migration
using the production directory and its permanent credential encryption key.


## Local approval and module regression

`python scripts/qa-local-approval-regression.py` creates one new synthetic company
master on loopback MySQL, copies the ten existing local QA school directory rows
into that test master, and runs the real signup/review/approval/activation/login
workflow. It retains the new school database and tests its restricted account,
including two-way database isolation with the existing schools. It checks
representative authenticated data views for every product catalogue module on
all ten existing QA schools and the new school. This is API coverage, not a
claim that every browser interaction or external provider delivery was tested.

Use `--resume artifacts/local-approval-regression-RUN` to reuse the same school
without duplicating it. Add `--upgrade-existing` to back up the ten local QA
schools and run explicit company-owned schema migrations before testing. Add
`--workflows` for the real student/fee/attendance/marks/report/role regression on
three existing synthetic schools. External fee notification delivery is stubbed
in those workflows. Private test passwords and keys remain under ignored
artifacts; results.json contains no passwords. Remote MySQL is rejected before
initialization, and no deployment or Git push is performed.
