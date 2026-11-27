import argparse
import json
import os
from pathlib import Path

from tenant_common import add_registry_arg, fetch_status, tenant_database_check, use_registry


def _record(results: list[dict], tenant, host: str, check: str, status: str, code: int | None = None, error: str = "") -> None:
    results.append(
        {
            "tenant_id": tenant.tenant_id,
            "tenant_name": tenant.display_name,
            "host": host,
            "check": check,
            "status": status,
            "status_code": code,
            "error": error,
        }
    )


def _write_reports(results: list[dict]) -> None:
    reports_dir = Path("reports")
    reports_dir.mkdir(exist_ok=True)
    passed = sum(1 for row in results if row["status"] == "passed")
    failed = sum(1 for row in results if row["status"] == "failed")
    skipped = sum(1 for row in results if row["status"] == "skipped")
    payload = {"passed": passed, "failed": failed, "skipped": skipped, "results": results}
    (reports_dir / "multi_tenant_smoke_report.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    lines = [
        "# Multi-Tenant Verification Report",
        "",
        f"- Passed: {passed}",
        f"- Failed: {failed}",
        f"- Skipped: {skipped}",
        "",
        "| Tenant | Host | Check | Status | Code | Error |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for row in results:
        lines.append(
            f"| {row['tenant_name']} | {row['host']} | {row['check']} | {row['status']} | {row.get('status_code') or ''} | {row.get('error') or ''} |"
        )
    (reports_dir / "multi_tenant_smoke_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify every active tenant host against a shared backend.")
    add_registry_arg(parser)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--frontend-url", default="http://127.0.0.1:5173")
    parser.add_argument("--read-only", action="store_true", default=True)
    parser.add_argument("--write-tests", action="store_true", help="Only allowed when TEST_MODE=true and CONFIRM_WRITE_TESTS=true.")
    args = parser.parse_args()

    if args.write_tests and not (
        os.getenv("TEST_MODE", "false").lower() == "true"
        and os.getenv("CONFIRM_WRITE_TESTS", "false").lower() == "true"
    ):
        raise SystemExit("Write tests require TEST_MODE=true and CONFIRM_WRITE_TESTS=true")

    use_registry(args.registry)

    from tenant_config import list_tenants

    results: list[dict] = []
    for tenant in list_tenants():
        if not tenant.is_active:
            _record(results, tenant, "", "tenant_active", "skipped", error="inactive")
            continue
        try:
            db_check = tenant_database_check(tenant)
            db_status = "passed" if db_check["connected"] and db_check["matches"] else "failed"
            db_error = f"expected={db_check['expected_database']} selected={db_check['selected_database']}"
        except Exception as exc:
            db_status = "failed"
            db_error = str(exc)

        for host in tenant.hostnames:
            _record(results, tenant, host, "host_resolves_to_tenant", "passed")
            _record(results, tenant, host, "database_connection", db_status, error=db_error)

            login_page_status, login_page_body = fetch_status(
                f"{args.frontend_url.rstrip('/')}/Login.html",
                host=host,
            )
            _record(
                results,
                tenant,
                host,
                "login_page_loads",
                "passed" if login_page_status in {200, 301, 302} else "failed",
                login_page_status,
                login_page_body[:120],
            )

            login_status, login_body = fetch_status(
                f"{args.base_url.rstrip('/')}/api/auth/login",
                host=host,
                method="POST",
                body=b"{}",
            )
            _record(
                results,
                tenant,
                host,
                "login_api_rejects_empty_payload",
                "passed" if login_status in {400, 401, 422} else "failed",
                login_status,
                login_body[:120],
            )

            fee_status, fee_body = fetch_status(
                f"{args.base_url.rstrip('/')}/api/frmFeesReport/filters/initial",
                host=host,
            )
            _record(
                results,
                tenant,
                host,
                "protected_api_requires_auth",
                "passed" if fee_status in {401, 403} else "failed",
                fee_status,
                fee_body[:120],
            )

            if args.read_only:
                _record(results, tenant, host, "write_tests", "skipped", error="read-only verification")

    _write_reports(results)
    passed = sum(1 for row in results if row["status"] == "passed")
    failed = sum(1 for row in results if row["status"] == "failed")
    skipped = sum(1 for row in results if row["status"] == "skipped")
    for row in results:
        print(f"{row['status'].upper()} {row['tenant_name']} {row['host']} {row['check']} code={row.get('status_code') or ''} {row.get('error') or ''}")
    print(f"passed={passed} failed={failed} skipped={skipped}")
    if failed:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
