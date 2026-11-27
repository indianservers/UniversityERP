from tenant_common import REQUIRED_TABLES, add_registry_arg, connect_tenant, tenant_or_exit, use_registry

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate a tenant DB connection and required tables.")
    add_registry_arg(parser)
    parser.add_argument("tenant_id")
    args = parser.parse_args()
    use_registry(args.registry)
    tenant = tenant_or_exit(args.tenant_id)

    conn = connect_tenant(tenant)
    try:
        cursor = conn.cursor()
        cursor.execute("SHOW TABLES")
        tables = {str(row[0]) for row in cursor.fetchall()}
        missing = sorted(REQUIRED_TABLES - tables)
        print(f"tenant_id={tenant.tenant_id}")
        print(f"database={tenant.database}")
        print(f"tables={len(tables)}")
        if missing:
            print(f"missing_required_tables={','.join(missing)}")
            raise SystemExit(2)
        print("status=ok")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
