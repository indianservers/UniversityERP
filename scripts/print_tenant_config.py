from tenant_common import add_registry_arg, tenant_from_host_or_exit, tenant_or_exit, use_registry

import argparse
import json


def main() -> None:
    parser = argparse.ArgumentParser(description="Print one sanitized tenant config.")
    add_registry_arg(parser)
    selector = parser.add_mutually_exclusive_group(required=True)
    selector.add_argument("--tenant-id")
    selector.add_argument("--host")
    args = parser.parse_args()
    use_registry(args.registry)

    tenant = tenant_or_exit(args.tenant_id) if args.tenant_id else tenant_from_host_or_exit(args.host)
    print(json.dumps(tenant.public_dict(), indent=2))


if __name__ == "__main__":
    main()
