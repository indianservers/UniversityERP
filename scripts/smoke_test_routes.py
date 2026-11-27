import argparse

from smoke_common import (
    add_common_args,
    add_result,
    exit_for_results,
    important_pages,
    print_summary,
    request_status,
    result_for_status,
    selected_tenants,
    static_assets,
    tenant_hosts,
    write_reports,
)


SUITE = "route_smoke"


def main() -> None:
    parser = argparse.ArgumentParser(description="Smoke test frontend pages and static assets for each tenant host.")
    add_common_args(parser)
    args = parser.parse_args()
    results = []
    tenants = selected_tenants(args)
    if not tenants:
        raise SystemExit("No active tenants selected.")

    targets = [(page, {200, 301, 302}) for page in important_pages()]
    targets.extend((asset, {200, 301, 302}) for asset in static_assets())
    targets.append(("missing-spa-fallback-check", {200, 301, 302, 404}))

    for tenant in tenants:
        for host in tenant_hosts(tenant, args.host):
            for target, expected in targets:
                status, _, duration_ms, error = request_status(
                    args.frontend_url,
                    target,
                    host=host,
                    timeout=args.timeout,
                )
                result, summary = result_for_status(status, expected)
                add_result(results, SUITE, tenant, host, target, "GET", status, result, error or summary, duration_ms)

    write_reports(results, json_path=args.json_report, md_path=args.md_report, title="Multi-Tenant Route Smoke Report")
    print_summary(results)
    exit_for_results(results)


if __name__ == "__main__":
    main()
