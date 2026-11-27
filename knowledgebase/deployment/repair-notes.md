# ERP Deployment And Repair Notes

## What Worked In The Droplet Deployment

- Backend service: `erp-backend` running `uvicorn main:app --host 127.0.0.1 --port 8000`
- Web server: Apache 2.4 reverse proxying `/api/` to the backend
- Database split:
  - master DB: `erp_master`
  - school DB: `management_software`
- DB users:
  - dedicated school DB user with privileges only on `management_software.*`
  - avoid relying on MariaDB `root` over TCP

## Failure Modes We Saw

- `SetupRouter` initially rejected a valid config path because the write-check treated the file path as a directory.
- The frontend could log in, but backend routes failed because the school schema was incomplete.
- Missing tables caused route errors:
  - `ERP_Sessions`
  - `ERP_Users`
  - `primarydata_courses`
  - `primarydata_sections`
  - `stats_laststudentid`
- The setup page can appear again if the backend cannot read the expected school tables, even when auth works.

## Repair Order That Resolved The Issues

1. Verify backend service is running and check `journalctl -u erp-backend`.
2. Confirm `api/setup/status` reports `installed=true` or identify which flag is false.
3. Ensure `backend/db_config.json` targets `management_software`.
4. Ensure `backend/master_db_config.json` targets `erp_master`.
5. Create the school DB if it does not exist.
6. Create a dedicated MySQL user for the school DB and grant `management_software.*`.
7. Re-apply the schema dump from `backend/management_software_schema.sql`.
8. Recreate or seed `ERP_Users` and `ERP_Sessions` in the school DB.
9. Restart `erp-backend`.
10. Re-check `api/setup/status` and the class-related routes.

## Useful Checks

```bash
journalctl -u erp-backend --no-pager -n 200
curl -s http://127.0.0.1:8000/api/setup/status
```

```sql
SHOW DATABASES;
SHOW TABLES FROM management_software;
SHOW TABLES FROM erp_master;
```

## Notes To Preserve

- Keep secrets out of the repo docs.
- Store the MySQL username and database mapping, not the password.
- The schema dump and the column snapshot are the source of truth for repairs.
- If the frontend loads but classes do not, check the school DB schema before touching Apache or the login flow.
