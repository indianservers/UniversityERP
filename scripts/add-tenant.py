from tenant_common import add_registry_arg, normalize_hostname, read_registry, use_registry, write_registry

import argparse
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description="Add or update a tenant registry row without storing secrets.")
    add_registry_arg(parser)
    parser.add_argument("--tenant-id", required=True)
    parser.add_argument("--school-code", required=True)
    parser.add_argument("--branch-code", required=True)
    parser.add_argument("--display-name", required=True)
    parser.add_argument("--host", action="append", required=True, help="Hostname. Repeat for aliases.")
    parser.add_argument("--database-name", default="")
    parser.add_argument("--database-url", default="")
    parser.add_argument("--master-database-name", default="")
    parser.add_argument("--db-host", default="127.0.0.1")
    parser.add_argument("--db-port", type=int, default=3306)
    parser.add_argument("--db-user-env", default="ERP_DB_USER")
    parser.add_argument("--db-password-env", default="ERP_DB_PASSWORD")
    parser.add_argument("--status", default="active", choices=["active", "inactive"])
    args = parser.parse_args()
    if not args.database_name and not args.database_url:
        raise SystemExit("Provide --database-name or --database-url")

    use_registry(args.registry)
    path = Path(args.registry)
    payload = read_registry(path)
    row = {
        "tenant_id": args.tenant_id,
        "school_code": args.school_code,
        "branch_code": args.branch_code,
        "display_name": args.display_name,
        "hostnames": [normalize_hostname(host) for host in args.host],
        "database_name": args.database_name,
        "database_url": args.database_url,
        "master_database_name": args.master_database_name,
        "db_host": args.db_host,
        "db_port": args.db_port,
        "db_user_env": args.db_user_env,
        "db_password_env": args.db_password_env,
        "branding": {"company_footer": "Indian Servers Pvt Ltd"},
        "enabled_modules": ["fees", "students", "attendance", "exams"],
        "status": args.status,
        "settings": {"mode": "staging"},
    }
    tenants = [tenant for tenant in payload["tenants"] if tenant.get("tenant_id") != args.tenant_id]
    tenants.append(row)
    payload["tenants"] = sorted(tenants, key=lambda item: item.get("tenant_id", ""))
    write_registry(path, payload)
    print(f"saved tenant {args.tenant_id} in {path}")


if __name__ == "__main__":
    main()
