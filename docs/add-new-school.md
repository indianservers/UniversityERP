# Add A New School Or Branch

Use this flow for the next 20 schools so each tenant can be added without copying the entire ERP folder.

## Inputs Needed

- Tenant ID, such as `schoolcode_b1`
- School code
- Branch code
- Display name
- Hostname or subdomain
- Database name
- Environment variable names for DB user and password

## Steps

1. Create or restore a database for the tenant. For staging, use a copy of the current live DB, never the live DB itself.
2. Configure secrets as environment variables:

```bash
export SCHOOL_B1_DB_USER='...'
export SCHOOL_B1_DB_PASSWORD='...'
```

3. Add the tenant to the registry:

```bash
python scripts/add-tenant.py \
  --registry /etc/ai-school/tenant_registry.json \
  --tenant-id school_b1 \
  --school-code school \
  --branch-code b1 \
  --display-name "School Name - Branch 1" \
  --host b1.schooldomain.com \
  --database-name school_b1_staging \
  --db-user-env SCHOOL_B1_DB_USER \
  --db-password-env SCHOOL_B1_DB_PASSWORD
```

4. Validate database access:

```bash
python scripts/tenant_db_check.py --registry /etc/ai-school/tenant_registry.json --tenant-id school_b1
```

5. Add DNS for the hostname.
6. Add or update a staging Apache vhost that points to the shared frontend/backend and preserves the Host header.
7. Verify protected endpoints:

```bash
python scripts/verify_tenant.py --registry /etc/ai-school/tenant_registry.json --host b1.schooldomain.com --base-url http://127.0.0.1:8000
```

8. Log in manually on staging and verify:

- Dashboard
- Student search
- Fee reports
- Fee payment
- Receipts
- Branch-specific branding

## Safety Rules

- Do not run migrations on a live school DB without explicit approval.
- Do not use shared tenant mode against existing live branches until staging comparison is complete.
- Keep old vhosts and services available until after cutover validation.
