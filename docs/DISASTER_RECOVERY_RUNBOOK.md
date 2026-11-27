# University ERP disaster-recovery runbook

This runbook uses the existing Admin backup and data-transfer owners. It does not create a second backup path.

## Verify readiness

1. Sign in as an authorized administrator.
2. Open `GET /api/admin/system-health`.
3. Confirm `database.reachable` is true, `backup.scheduler.state.last_status` is not `error`, disk usage is below 90%, and `alerts` is empty or acknowledged.
4. Confirm the latest complete backup has a valid manifest and SHA-256 validation.

## Test restore

Use the existing Admin data-transfer test-restore operation against a verified backup or snapshot. The operation must restore into an isolated temporary database, compare the captured status snapshot, and clean up the temporary database. A successful test restore is evidence only for that backup; it is not permission to overwrite the live database.

## Recovery sequence

1. Restrict write access and record the incident in the existing system logs.
2. Select the latest verified backup whose manifest and hash match the stored evidence.
3. Restore only through the existing protected Admin restore endpoint and follow the deployment database approval process.
4. Re-run `/api/admin/system-health`, setup readiness, tenant isolation checks, COE storage health and communication delivery checks.
5. Confirm the restored deployment has the MFA issuer and communication webhook secret configured from `deploy/env/erp-backend.env.example`; never restore those secrets from the database or repository.
5. Reconcile any records created after the backup timestamp before reopening publication, payment or communication workflows.

## COE answer-sheet controls

- Preserve `coe_script_versions`, hashes and access audit rows during recovery.
- Confirm `ERP_COE_DOCUMENT_KEY` is available before serving encrypted answer sheets.
- Run the existing Controller storage-health endpoint after restore.
- Do not purge or rotate keys during an incident unless the Controller has approved the operation and the old key is securely available.

## Drill cadence

Operations should perform and record a test restore at least quarterly and after material backup, database or storage changes. Production tenant-specific approval, recovery-time objectives and external secret custody remain deployment responsibilities.
