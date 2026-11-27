import argparse

from smoke_common import (
    WRITE_METHODS,
    add_common_args,
    add_result,
    dry_run_enabled,
    exit_for_results,
    print_summary,
    request_status,
    route_paths_from_ast,
    substitute_path_params,
    test_mode_enabled,
    tenant_hosts,
    selected_tenants,
    write_reports,
    write_tests_confirmed,
    writes_allowed,
)


SUITE = "api_smoke"
PUBLIC_GETS = {
    "/api/setup/status",
    "/api/setup/diagnostics",
    "/api/auth/verify",
    "/api/school/info",
}
PUBLIC_POSTS = {
    "/api/auth/login",
}


def classify_expected(method: str, path: str) -> set[int]:
    if method == "GET" and path in PUBLIC_GETS:
        return {200, 204, 401, 403, 404, 422}
    if method == "POST" and path in PUBLIC_POSTS:
        return {401, 422}
    return {401, 403, 404, 405, 422}


def main() -> None:
    parser = argparse.ArgumentParser(description="Smoke test API routes safely across tenant hosts.")
    add_common_args(parser)
    parser.add_argument("--include-path-params", action="store_true", help="Also smoke routes with path params using placeholder values.")
    parser.add_argument("--max-routes", type=int, default=0, help="Limit route count for quick checks. 0 means all discovered routes.")
    args = parser.parse_args()
    results = []
    tenants = selected_tenants(args)
    routes = route_paths_from_ast()
    routes = [route for route in routes if route["path"].startswith("/api")]
    if not args.include_path_params:
        routes = [route for route in routes if "{" not in route["path"]]
    if args.max_routes > 0:
        routes = routes[:args.max_routes]
    if not tenants:
        raise SystemExit("No active tenants selected.")

    if any(route["method"] in WRITE_METHODS for route in routes) and not writes_allowed():
        print("Write API routes will be skipped. Enable TEST_MODE=true CONFIRM_WRITE_TESTS=true DRY_RUN=false to run write checks.")

    for tenant in tenants:
        for host in tenant_hosts(tenant, args.host):
            for route in routes:
                method = route["method"]
                path = substitute_path_params(route["path"])
                if method in WRITE_METHODS and not writes_allowed():
                    add_result(
                        results,
                        SUITE,
                        tenant,
                        host,
                        path,
                        method,
                        None,
                        "skipped",
                        f"write skipped: DRY_RUN={dry_run_enabled()} TEST_MODE={test_mode_enabled()} CONFIRM_WRITE_TESTS={write_tests_confirmed()}",
                    )
                    continue
                body = b"{}" if method in WRITE_METHODS else None
                status, _, duration_ms, error = request_status(
                    args.backend_url,
                    path,
                    host=host,
                    method=method,
                    body=body,
                    timeout=args.timeout,
                )
                expected = classify_expected(method, route["path"])
                if status is not None and status >= 500:
                    result, summary = "failed", "server error"
                elif status in expected:
                    result, summary = "passed", ""
                else:
                    result, summary = "failed", f"expected {sorted(expected)}, got {status}"
                add_result(results, SUITE, tenant, host, path, method, status, result, error or summary, duration_ms)

    write_reports(results, json_path=args.json_report, md_path=args.md_report, title="Multi-Tenant API Smoke Report")
    print_summary(results)
    exit_for_results(results)


if __name__ == "__main__":
    main()
