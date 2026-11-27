from tenant_common import REQUIRED_TABLES, add_registry_arg, connect_tenant, fetch_status, tenant_or_exit, use_registry

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify tenant registry, DB, and safe API auth behavior.")
    add_registry_arg(parser)
    parser.add_argument("tenant_id")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000", help="Shared backend origin.")
    args = parser.parse_args()
    use_registry(args.registry)
    tenant = tenant_or_exit(args.tenant_id)
    host = tenant.hostnames[0] if tenant.hostnames else ""
    if not host:
        raise SystemExit("Tenant has no hostname")

    conn = connect_tenant(tenant)
    try:
        cursor = conn.cursor()
        cursor.execute("SHOW TABLES")
        tables = {str(row[0]) for row in cursor.fetchall()}
        missing = sorted(REQUIRED_TABLES - tables)
        if missing:
            raise SystemExit(f"Missing required tables: {','.join(missing)}")
    finally:
        conn.close()

    login_status, _ = fetch_status(
        f"{args.base_url.rstrip('/')}/api/auth/login",
        host=host,
        method="POST",
        body=b"{}",
    )
    fee_status, _ = fetch_status(f"{args.base_url.rstrip('/')}/api/frmFeesReport/filters/initial", host=host)
    if login_status not in {401, 422}:
        raise SystemExit(f"Unexpected login endpoint status: {login_status}")
    if fee_status not in {401, 403}:
        raise SystemExit(f"Unexpected fee report auth status: {fee_status}")

    print(f"tenant_id={tenant.tenant_id}")
    print(f"host={host}")
    print("db_status=ok")
    print(f"login_status={login_status}")
    print(f"fee_report_status={fee_status}")
    print("status=ok")


if __name__ == "__main__":
    main()
