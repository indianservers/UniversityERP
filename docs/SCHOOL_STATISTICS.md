# Platform school statistics

Open **Platform Admin → School statistics**, or use **Statistics ↗** on a school
directory row. The view lives at `/platform/index.html#statistics`; selecting a
school and date range updates its bookmarkable fragment link. It uses the existing
platform shell, company session and platform read permission. School administrator
accounts and school-issued tokens cannot access its APIs.

The overview uses a project-card layout: a card for each registered school, access
state, measured request totals, a real traffic sparkline, average API duration and
server errors. Search schools by name/code/tenant ID and filter by access state.
Click a school card to inspect its metrics. Date presets cover Today, 7, 30 and 90
days; custom ranges allow up to 93 days, ending today or earlier. Dates and buckets
are UTC. Refresh fetches current ledger data without generating synthetic usage.

The individual view includes:

- School identity, subscription/access status and last measured API hour.
- API requests, request-weighted average server duration, HTTP 5xx errors and response bytes.
- Previous equal-length date-range comparisons. A zero previous denominator does
  not produce an invented percentage; its actual previous value is shown instead.
- Selectable request, error, average-duration and response-data charts. Ranges of
  one or two days use hourly buckets; longer ranges use daily buckets. Changing the
  date range preserves the selected chart metric.
- Successful HTTP 2xx/3xx requests, HTTP 4xx rejections and requests slower than 1,000 ms.
- Current aggregate students/staff/campuses against configured limits, with no
  student identities, grades, attendance details or fee transactions exposed.
- Per-API-module request totals, weighted duration, errors and inbound/outbound data.
- Current-month successful request usage and an allowance only when one is actually
  configured in the existing usage plan ledger. Prices and estimated revenue are excluded.
- Measurement definitions, coverage and explicit unavailable metrics. Empty periods
  have zero recorded requests and unavailable average duration/error rates.

## Measurement scope

Data comes from `usage_meter.py` and its existing `usage_hourly`/`usage_plans` ledger.
The only database addition is an idempotent `(hour, school)` index for fleet date
queries, created by the existing schema helper. No dependency installation or school
schema migration is required. Resource counts reuse the existing aggregate-only
tenant reader; unavailable school databases produce unavailable counts rather than
zero. Platform requests do not inflate school traffic metrics.

Statistics reflect API traffic observed by this backend. Static assets, frontend/CDN
requests, excluded setup/platform/usage endpoints and requests rejected before tenant
metering are outside that measurement scope. Independently hosted school backends
need a separate telemetry synchronization integration to consolidate their ledgers.
School access state is not a live uptime/health measurement. The current ledger
does not measure CPU, memory, storage, unique visitors or latency percentiles. The
UI does not manufacture those values. Monthly allowance and resource counts are
current snapshots, independent of the selected historical date range. Today is
explicitly labelled as still in progress.

Only registered tenants appear in the fleet view. Unknown tenant IDs—including
orphan ledger entries—return 404 from the individual endpoint. Platform owners,
reviewers, support and analysts with platform read permission can view statistics;
this does not grant extra exports, lifecycle controls or school access.

## Implementation

- `backend/platform_school_statistics.py`: date windows, scoped aggregates, comparison,
  zero-filled time series, month usage and safe school metadata.
- `backend/PlatformOnboarding.py`: protected `GET /api/company-admin/onboarding/statistics`
  and `GET /api/company-admin/onboarding/schools/{tenant_id}/statistics`.
- `backend/usage_meter.py`: additive fleet-query index.
- `frontend/platform/school-statistics.js` and `.css`: fleet cards, selectors, charts,
  resource meters, empty/loading/error/retry states and responsive styling.
- `frontend/platform/index.html` and `platform.js`: navigation, directory shortcut,
  deep-link boot and school-specific browser titles.

## Verification

Run from `backend/`:

```powershell
../.venv/Scripts/python.exe -m unittest test_platform_school_statistics test_platform_onboarding test_company_operations test_college_signup test_usage_meter test_tenant_config -q
```

Six focused statistics tests cover weighted aggregation and comparisons, separate
school totals, orphan exclusion, empty/unavailable values, hourly/daily buckets,
invalid/future/extreme ranges, unknown IDs, platform-only access, read-only analysts
and monthly allowance independence from the selected period.

With the isolated QA server from `PLATFORM_ONBOARDING.md` running, execute:

```powershell
.venv/Scripts/python.exe scripts/qa-school-statistics.py
```

The live runner checks all registered disposable schools, reconciles fleet/card/
time-series/module totals, checks the empty school, verifies unknown/future input
denials, and verifies that a real school-admin session cannot read fleet or another
school's statistics. It also verifies analyst reporting without export permission.
It saves sanitized results under ignored `artifacts/platform-onboarding-qa`.

Browser verification observed the fleet cards, school deep link and selection,
directory Statistics shortcut, Today hourly buckets, 7-day daily buckets, chart
metric changes/persistence, empty-school state, search/access filters and invalid
date error/recovery. The final captured tab reported no console warnings/errors.
Screenshots are `school-statistics-fleet.jpg` and `school-statistics-detail.jpg` in
`artifacts/platform-onboarding-qa/screenshots`. Mobile CSS is included; this follow-up
did not repeat the earlier blocked mobile viewport test.

Final verification: 53 backend/regression tests passed, all seven live statistics acceptance checks passed, JavaScript/Python checks passed, and the production frontend build passed. Existing build/deprecation warnings remain. No additional package dependencies are required; restart the backend to load the new routes. The isolated QA servers were stopped after verification.
