from tenant_common import add_registry_arg, use_registry

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(description="List configured ERP tenants.")
    add_registry_arg(parser)
    args = parser.parse_args()
    use_registry(args.registry)

    from tenant_config import list_tenants

    tenants = list_tenants()
    if not tenants:
        print("No tenants configured.")
        return
    for tenant in tenants:
        print(
            f"{tenant.tenant_id}\t{tenant.school_code}\t{tenant.branch_code}\t"
            f"{tenant.display_name}\t{tenant.status}\t{','.join(tenant.hostnames)}\t{tenant.database_name}"
        )


if __name__ == "__main__":
    main()
