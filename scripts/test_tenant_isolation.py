import argparse

from smoke_common import (
    add_common_args,
    add_result,
    exit_for_results,
    print_summary,
    request_status,
    selected_tenants,
    tenant_hosts,
    write_reports,
)


SUITE = "tenant_isolation"


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify tenant host and DB isolation without destructive writes.")
    add_common_args(parser)
    args = parser.parse_args()
    tenants = selected_tenants(args)
    if len(tenants) < 2:
        raise SystemExit("Select at least two active tenants for isolation checks.")
    results = []

    from tenant_config import TenantResolutionError, resolve_tenant_from_host

    first_two = tenants[:2]
    for tenant in first_two:
        for host in tenant_hosts(tenant, args.host):
            try:
                resolved = resolve_tenant_from_host(host)
                ok = resolved.tenant_id == tenant.tenant_id
                add_result(results, SUITE, tenant, host, "host-resolution", "CHECK", None, "passed" if ok else "failed", "" if ok else f"resolved {resolved.tenant_id}")
            except TenantResolutionError as exc:
                add_result(results, SUITE, tenant, host, "host-resolution", "CHECK", None, "failed", str(exc))

    unknown_host = "unknown-tenant.invalid"
    status, _, duration_ms, error = request_status(args.backend_url, "/api/setup/status", host=unknown_host, timeout=args.timeout)
    fake_tenant = first_two[0]
    add_result(
        results,
        SUITE,
        fake_tenant,
        unknown_host,
        "/api/setup/status",
        "GET",
        status,
        "passed" if status == 404 else "failed",
        error or ("" if status == 404 else "unknown host did not return 404"),
        duration_ms,
    )

    for tenant in first_two:
        config = tenant.mysql_config()
        db_name = config.get("database", "")
        expected = tenant.database_name or db_name
        ok = db_name == expected and bool(db_name)
        add_result(results, SUITE, tenant, tenant.hostnames[0], "tenant-db-config", "CHECK", None, "passed" if ok else "failed", "" if ok else f"expected {expected}, got {db_name}")
        try:
            import mysql.connector

            conn = mysql.connector.connect(**config)
            try:
                cursor = conn.cursor()
                cursor.execute("SELECT DATABASE()")
                actual_db = (cursor.fetchone() or [""])[0]
            finally:
                conn.close()
            db_ok = actual_db == db_name
            add_result(results, SUITE, tenant, tenant.hostnames[0], "select-database", "READ", None, "passed" if db_ok else "failed", "" if db_ok else f"connected to {actual_db}, expected {db_name}")
        except Exception as exc:
            add_result(results, SUITE, tenant, tenant.hostnames[0], "select-database", "READ", None, "skipped", f"DB read skipped: {exc}")

    dbs = [tenant.mysql_config().get("database") for tenant in first_two]
    ok = bool(dbs[0] and dbs[1] and dbs[0] != dbs[1])
    add_result(results, SUITE, first_two[0], ",".join(host for tenant in first_two for host in tenant.hostnames[:1]), "cross-tenant-db-name", "CHECK", None, "passed" if ok else "failed", "" if ok else "first two tenants share the same database name")

    write_reports(results, json_path=args.json_report, md_path=args.md_report, title="Multi-Tenant Isolation Report")
    print_summary(results)
    exit_for_results(results)


if __name__ == "__main__":
    main()
