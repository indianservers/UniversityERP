from tenant_common import REQUIRED_TABLES, add_registry_arg, connect_tenant, tenant_from_host_or_exit, tenant_or_exit, use_registry

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(description="Read-only tenant DB check.")
    add_registry_arg(parser)
    selector = parser.add_mutually_exclusive_group(required=True)
    selector.add_argument("--tenant-id")
    selector.add_argument("--host")
    args = parser.parse_args()
    use_registry(args.registry)
    tenant = tenant_or_exit(args.tenant_id) if args.tenant_id else tenant_from_host_or_exit(args.host)

    conn = connect_tenant(tenant)
    try:
        cursor = conn.cursor()
        cursor.execute("SHOW TABLES")
        tables = {str(row[0]) for row in cursor.fetchall()}
    finally:
        conn.close()

    missing = sorted(REQUIRED_TABLES - tables)
    print(f"tenant_id={tenant.tenant_id}")
    print(f"display_name={tenant.display_name}")
    print(f"database={tenant.database_name}")
    print(f"tables={len(tables)}")
    if missing:
        print(f"missing_required_tables={','.join(missing)}")
        raise SystemExit(2)
    print("status=ok")


if __name__ == "__main__":
    main()
