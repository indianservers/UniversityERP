# Onboard An Existing School

Use this for a school or branch that already has a live copied ERP deployment and database.

Gowthama and Madina are only initial tenant configuration examples. Do not hardcode them anywhere in business logic.

## Safe Process

1. Leave the live folder, backend service, Apache/Nginx vhost, and database untouched.
2. Take a verified database backup.
3. Restore the backup into a staging database with a new name.
4. Add a tenant registry row that points only to the staging database.
5. Add a staging hostname such as `mt-test.schooldomain.com`.
6. Run read-only verification scripts.
7. Manually compare staging output against live branch output.
8. Cut over only after explicit approval.

## Commands

Print the tenant config:

```bash
python scripts/print_tenant_config.py --registry /etc/ai-school/tenant_registry.json --host mt-test.schooldomain.com
```

Check the copied database:

```bash
python scripts/tenant_db_check.py --registry /etc/ai-school/tenant_registry.json --host mt-test.schooldomain.com
```

Verify protected endpoint behavior:

```bash
python scripts/verify_tenant.py --registry /etc/ai-school/tenant_registry.json --host mt-test.schooldomain.com --base-url http://127.0.0.1:8000
```

## Manual Checks

- Login
- Dashboard
- Student search
- Fee reports
- Fee payment
- Receipt printing
- Parent login, where applicable
- Branch-specific branding and data

## Cutover Gate

Do not point the live hostname at the shared backend until staging matches the existing live branch and rollback commands are ready.
