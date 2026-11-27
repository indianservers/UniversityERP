# Multi-Tenant Rollback Plan

The multi-tenant rollout is designed so existing copied deployments remain available until final cutover.

Gowthama and Madina are only initial tenant configuration examples. Do not hardcode them anywhere in business logic.

## Before Cutover

- Keep existing branch folders intact:
  - `/var/www/gowthamaeducationalinstitutions/b1`
  - `/var/www/gowthamaeducationalinstitutions/b2`
  - `/var/www/gowthamaeducationalinstitutions/b3`
  - `/var/www/madinaedu/b1`
  - `/var/www/madinaedu/b2`
  - `/var/www/madinaedu/b3`
- Keep existing backend services installed and stopped only after explicit approval.
- Keep live databases unchanged.
- Use copied staging databases for all shared-backend testing.

## Immediate Rollback

If a branch fails after being moved to the shared backend, point Apache back to the old branch frontend/backend.

Example shape:

```bash
sudo a2dissite ai-school-shared-branch.conf
sudo a2ensite old-branch-b1.conf
sudo systemctl reload apache2
sudo systemctl restart old-branch-b1-backend.service
```

If DNS was changed, revert DNS to the previous target or reduce TTL before cutover so rollback is fast.

## Application Rollback

Disable shared tenant routing:

```bash
MULTI_TENANT_MODE=false
sudo systemctl restart ai-school-shared-backend.service
```

Legacy mode uses the existing single DB settings and ignores tenant host mapping.

## Data Rollback

No live data migration is part of this phase. If staging testing changes copied databases, discard the copied staging DB and take a fresh copy from the approved backup.

Do not run `DROP`, `TRUNCATE`, or destructive restore commands on live databases unless the school has approved the exact action and a verified backup exists.
