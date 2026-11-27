# Multi-Tenant Verification Strategy

Do not manually test every ERP page or API. Use broad smoke coverage, then deep-test only critical workflows and changed areas.

## Safety Defaults

All scripts are production-safe by default:

```bash
DRY_RUN=true
TEST_MODE=false
CONFIRM_WRITE_TESTS=false
```

Write routes are skipped unless all of these are explicitly set:

```bash
DRY_RUN=false
TEST_MODE=true
CONFIRM_WRITE_TESTS=true
```

Do not enable write tests against production databases.

## Broad Page Smoke

```bash
python scripts/smoke_test_routes.py \
  --registry /etc/ai-school/tenant_registry.json \
  --frontend-url https://shared-frontend.example.com
```

This checks important public pages, CSS, JS, icons, and fallback behavior for each tenant host.

## Broad API Smoke

```bash
python scripts/smoke_test_apis.py \
  --registry /etc/ai-school/tenant_registry.json \
  --backend-url https://shared-backend.example.com
```

The script discovers backend routes from code. Protected APIs should return `401` or `403` without a token, not `500`.

## Tenant Isolation

```bash
python scripts/test_tenant_isolation.py \
  --registry /etc/ai-school/tenant_registry.json \
  --backend-url https://shared-backend.example.com
```

This validates host resolution, unknown-host fail-closed behavior, and read-only database selection checks.

## Critical Workflows

```bash
python scripts/test_critical_workflows.py \
  --registry /etc/ai-school/tenant_registry.json \
  --frontend-url https://shared-frontend.example.com \
  --backend-url https://shared-backend.example.com
```

This focuses on login, dashboard, student search/profile, fee payment, fee reports, attendance, permissions, WhatsAppFeeDesk, and VisualAssetLibrary.

Login creates a session, so it is skipped unless staging write gates are enabled and credentials are provided through environment variables:

```bash
SMOKE_LOGIN_USERNAME=admin
SMOKE_LOGIN_PASSWORD=...
DRY_RUN=false
TEST_MODE=true
CONFIRM_WRITE_TESTS=true
```

Tenant-specific credentials can use:

```bash
SMOKE_TENANT_ID_LOGIN_USERNAME=admin
SMOKE_TENANT_ID_LOGIN_PASSWORD=...
```

## Reports

Each script writes:

- `reports/multi_tenant_smoke_report.json`
- `reports/multi_tenant_smoke_report.md`

The report includes passed, failed, and skipped counts plus tenant, host, endpoint/page, status code, and error summary.
