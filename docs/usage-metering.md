# Usage & Statistics

Open `Usage.html` as a school administrator, or `Usage.html?company=1` from Company Admin to select a school and configure its pack. School access is derived from the authenticated school/tenant context; only company administrators can query other schools or change pricing.

Free defaults to 5,000 successful school API requests per UTC calendar month, with zero base price. Premier/Mega allowances, base prices in INR, and proportional overage prices per 1,000 requests are configured per school. Blank values mean unconfigured, not unlimited. These are current-plan estimates, not invoices; changing a plan recalculates the current month. No automatic payment, quota enforcement, tax calculation, or plan proration is implemented.

All measured HTTP responses are counted in total traffic. Only 200–399 consume the allowance. 400–499 and 500+ are separate counters. Static assets, OPTIONS, usage/reporting requests, company administration, setup, health, and frontend log ingestion are excluded. Requests rejected before a school is identified cannot be attributed. Retries are separate API requests. External provider usage, database/document storage, unique users, uptime, CPU/RAM and p95 latency are not inferred from these counters.

An ASGI wrapper measures response body bytes (including streams), consumed inbound body bytes, and full application duration. Transfer excludes headers and static hosting traffic. Aggregates are hourly by school and API module; no URLs, query strings, request bodies, credentials or user identities are persisted. Failed telemetry writes are logged without failing the school request.

The SQLite WAL ledger defaults to `backend/usage.sqlite3`; set `ERP_USAGE_DB` to a persistent, writable local path shared by workers of this backend instance. Back up this file using SQLite's online backup API. Do not place it on a network filesystem. Independent school installations need central collection to produce a fleet-wide dashboard; this implementation only sees schools served by the same ledger. Multiple hosts require a central metering service/database before invoicing.

History starts at installation, with 30 daily buckets, 12 Monday-based weekly buckets, or 12 monthly buckets. UTC boundaries are explicit in the UI. Aggregates are currently retained indefinitely. The ledger grows per active school/module/hour, rather than per request. Because persistence is best effort, this release is operational metering and estimated pricing; audited invoicing needs durable event delivery, reconciliation, versioned pricing and billing-period snapshots.

Run `python -m unittest test_usage_meter -v` from `backend/` for tenant isolation, billable statuses, calendar boundaries, overage pricing, streaming measurements, privacy, and access-control checks.
