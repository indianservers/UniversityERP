# Production Cutover

Cut over one low-risk tenant first. Do not move every branch at once.

## Preconditions

- `MULTI_TENANT_MODE=true` and `PRODUCTION_SAFE_MODE=true` staging backend has passed verification.
- Tenant registry contains the live hostname and database credentials.
- DB backup is verified.
- Existing old backend service and vhost are still available.
- DNS TTL has been lowered ahead of cutover, if DNS changes are required.
- Rollback plan has been rehearsed.

## Cutover Steps

1. Confirm the tenant registry row is active and points to the approved production database.
2. Confirm secrets are loaded in the shared backend service environment.
3. Run:

```bash
python scripts/print_tenant_config.py --registry /etc/ai-school/tenant_registry.json --host live.schooldomain.com
python scripts/tenant_db_check.py --registry /etc/ai-school/tenant_registry.json --host live.schooldomain.com
python scripts/verify_tenant.py --registry /etc/ai-school/tenant_registry.json --host live.schooldomain.com --base-url http://127.0.0.1:8010 --read-only
```

4. Confirm shared backend environment:

```bash
MULTI_TENANT_MODE=true
PRODUCTION_SAFE_MODE=true
TENANT_REGISTRY_PATH=/secure/path/tenant_registry.json
```

5. Update Apache/Nginx for the live hostname to point to the shared frontend and shared backend.
6. Preserve the original Host header.
7. Restart or reload the web server.
8. Verify:

```bash
python scripts/verify_tenant.py --registry /etc/ai-school/tenant_registry.json --host live.schooldomain.com --base-url http://127.0.0.1:8010 --read-only
```

9. Perform manual login, student search, fee report, and fee payment checks.

## Success Criteria

- Existing user login works.
- Existing student and fee data is visible.
- Fee payment and receipt flows work.
- Unknown hosts still return `404`.
- No code changes are needed for the tenant itself.

## Rollback

If any critical issue appears, immediately restore the old vhost and backend service for that branch. See `docs/rollback-plan.md`.
