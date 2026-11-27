# Multi-tenant architecture

The current shared deployment uses one company MySQL master and a dedicated
MySQL database and restricted account per school. See [DATABASE_ISOLATION.md](DATABASE_ISOLATION.md)
for routing, budgets, approvals, migration, local backups and verified test scope.

The company directory, approvals, subscriptions, company sessions and usage
aggregates are stored in the master database. JSON and SQLite are now explicit
legacy/offline test adapters; they are not the shared deployment's source of truth.

Standalone school installations can retain `MULTI_TENANT_MODE=false`. Shared
hosting must use `MULTI_TENANT_MODE=true` and `ERP_COMPANY_STORE=mysql`.

Use `scripts/serve-company.py` with `deploy/company-scale.env.example` so actual
worker count matches the global connection budget. School runtime requests
always reject missing tenant context and never fall back to a local database.
