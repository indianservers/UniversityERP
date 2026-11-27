import argparse
import json
import os

from smoke_common import (
    add_common_args,
    add_result,
    dry_run_enabled,
    exit_for_results,
    print_summary,
    request_status,
    selected_tenants,
    tenant_hosts,
    test_mode_enabled,
    write_reports,
    write_tests_confirmed,
    writes_allowed,
)


SUITE = "critical_workflows"
PAGE_CHECKS = [
    "index.html",
    "Login.html",
    "SearchStudent.html",
    "StudentDetailedView.html",
    "FeePayment.html",
    "FeeReports.html",
    "StudentAttendance.html",
    "WhatsAppFeeDesk.html",
    "VisualAssetLibrary.html",
]
API_CHECKS = [
    ("GET", "/api/auth/verify", {401, 403}),
    ("GET", "/api/search/filters", {401, 403}),
    ("GET", "/api/studentDetailedView/filters", {401, 403}),
    ("GET", "/api/feepayment/summary?stud_id=SMOKE_STUDENT_ID&academic_year=SMOKE_ACADEMIC_YEAR", {401, 403, 422}),
    ("GET", "/api/frmFeesReport/filters/initial", {401, 403}),
    ("GET", "/api/student-attendance/meta", {401, 403}),
    ("GET", "/api/users/admin/list", {401, 403}),
]


def env_for_tenant(tenant_id: str, suffix: str) -> str:
    specific = os.getenv(f"SMOKE_{tenant_id.upper()}_{suffix}")
    return specific or os.getenv(f"SMOKE_{suffix}", "")


def main() -> None:
    parser = argparse.ArgumentParser(description="Focused smoke tests for high-risk ERP workflows.")
    add_common_args(parser)
    args = parser.parse_args()
    tenants = selected_tenants(args)
    if not tenants:
        raise SystemExit("No active tenants selected.")
    results = []

    for tenant in tenants:
        for host in tenant_hosts(tenant, args.host):
            for page in PAGE_CHECKS:
                status, _, duration_ms, error = request_status(args.frontend_url, page, host=host, timeout=args.timeout)
                result = "passed" if status in {200, 301, 302} else "failed"
                if status is not None and status >= 500:
                    result = "failed"
                add_result(results, SUITE, tenant, host, page, "GET", status, result, error or ("" if result == "passed" else "page did not load"), duration_ms)

            for method, endpoint, expected in API_CHECKS:
                status, _, duration_ms, error = request_status(args.backend_url, endpoint, host=host, method=method, timeout=args.timeout)
                result = "passed" if status in expected else "failed"
                if status is not None and status >= 500:
                    result = "failed"
                add_result(results, SUITE, tenant, host, endpoint, method, status, result, error or ("" if result == "passed" else f"expected {sorted(expected)}"), duration_ms)

            username = env_for_tenant(tenant.tenant_id, "LOGIN_USERNAME")
            password = env_for_tenant(tenant.tenant_id, "LOGIN_PASSWORD")
            if not (username and password and writes_allowed()):
                add_result(
                    results,
                    SUITE,
                    tenant,
                    host,
                    "/api/auth/login",
                    "POST",
                    None,
                    "skipped",
                    f"login skipped: credentials missing or write gates closed DRY_RUN={dry_run_enabled()} TEST_MODE={test_mode_enabled()} CONFIRM_WRITE_TESTS={write_tests_confirmed()}",
                )
            else:
                print("WARNING: Running login test creates/updates a session. Write gates are enabled.")
                body = json.dumps({"username": username, "password": password}).encode("utf-8")
                status, _, duration_ms, error = request_status(args.backend_url, "/api/auth/login", host=host, method="POST", body=body, timeout=args.timeout)
                add_result(results, SUITE, tenant, host, "/api/auth/login", "POST", status, "passed" if status == 200 else "failed", error or ("" if status == 200 else "login did not return 200"), duration_ms)

            add_result(results, SUITE, tenant, host, "receipt-generation-write", "CHECK", None, "skipped", "read-only production-safe mode; receipt generation requires explicit staging write approval")

    write_reports(results, json_path=args.json_report, md_path=args.md_report, title="Multi-Tenant Critical Workflow Report")
    print_summary(results)
    exit_for_results(results)


if __name__ == "__main__":
    main()
