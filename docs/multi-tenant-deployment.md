# Multi-Tenant Deployment

This project now supports an additive multi-tenant mode for staging a shared backend and shared frontend across many school branches.

Legacy mode remains the default:

```bash
MULTI_TENANT_MODE=false
PRODUCTION_SAFE_MODE=false
```

When this value is false or unset, the backend keeps using the existing `ERP_DB_*` or `backend/db_config.json` database settings. Existing copied folders, services, URLs, login flows, fee reports, fee payment, and branch behavior should continue unchanged.

Gowthama and Madina are only initial tenant configuration examples. Do not hardcode them anywhere in business logic.

## Tenant Mode

Enable only on a staging shared backend first:

```bash
MULTI_TENANT_MODE=true
PRODUCTION_SAFE_MODE=true
TENANT_REGISTRY_PATH=/etc/ai-school/tenant_registry.json
```

With tenant mode enabled, each request is resolved from the `Host` header. Unknown hosts return `404` and do not fall back to another tenant.

The tenant config is read from JSON:

```json
{
  "tenants": [
    {
      "tenant_id": "school_alpha_main",
      "school_code": "ALPHA",
      "branch_code": "MAIN",
      "display_name": "School Alpha - Main Branch",
      "hostnames": ["alpha-staging.example.edu"],
      "database_name": "existing_school_alpha_main",
      "db_host": "127.0.0.1",
      "db_port": 3306,
      "db_user_env": "SCHOOL_ALPHA_DB_USER",
      "db_password_env": "SCHOOL_ALPHA_DB_PASSWORD"
    }
  ]
}
```

Do not store passwords in the tenant registry. Store them in environment variables referenced by `db_user_env` and `db_password_env`.

## Staging Apache Shape

Create a new staging vhost first. Do not remove or edit the existing live `b1`, `b2`, or `b3` vhosts.

Example shape:

```apache
<VirtualHost *:80>
    ServerName alpha-staging.example.edu

    DocumentRoot /var/www/ai-school-shared/frontend

    ProxyPreserveHost On
    ProxyPass /api http://127.0.0.1:8000/api
    ProxyPassReverse /api http://127.0.0.1:8000/api

    <Directory /var/www/ai-school-shared/frontend>
        Require all granted
        AllowOverride All
    </Directory>
</VirtualHost>
```

The key requirement is `ProxyPreserveHost On`, because the backend resolves the tenant from the original host.

## Shared Staging Backend

Start the shared backend on a new port before touching production vhosts:

```bash
MULTI_TENANT_MODE=true \
PRODUCTION_SAFE_MODE=true \
TENANT_REGISTRY_PATH=/secure/path/tenant_registry.json \
uvicorn main:app --host 127.0.0.1 --port 8010
```

With `PRODUCTION_SAFE_MODE=true`, normal request and login paths must not execute `CREATE DATABASE`, `CREATE TABLE`, `ALTER TABLE`, `DROP`, or `TRUNCATE`. Schema install and repair work belongs in explicit maintenance windows after backup and approval.

## Deployment Phases

1. Add tenant config and middleware only. Keep `MULTI_TENANT_MODE=false` in production.
2. Create copied staging databases from existing live databases. Do not point staging tenants at live DBs.
3. Run one shared backend with `MULTI_TENANT_MODE=true`.
4. Add only staging hosts to Apache and DNS.
5. Compare login, dashboard, student search, fee reports, and fee payment behavior against each current live branch.
6. After approval, switch one low-risk branch to the shared backend.

## Verification

```bash
python scripts/list-tenants.py --registry /etc/ai-school/tenant_registry.json
python scripts/tenant_db_check.py --registry /etc/ai-school/tenant_registry.json --tenant-id school_alpha_main
python scripts/verify_tenant.py --registry /etc/ai-school/tenant_registry.json --host alpha-staging.example.edu --base-url http://127.0.0.1:8010 --read-only
```

These scripts do not migrate data. They validate registry mapping, DB credentials, required tables, and expected protected endpoint behavior.

For broad migration verification, use `docs/multi-tenant-verification.md` and the smoke scripts under `scripts/`.
