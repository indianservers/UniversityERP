import argparse
import json
import sys
from pathlib import Path
from urllib import request as urlrequest
from urllib.error import HTTPError, URLError


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from tenant_config import (  # noqa: E402
    TENANT_REGISTRY_PATH,
    TenantConfig,
    clear_tenant_registry_cache,
    get_tenant_by_id,
    list_tenants,
    normalize_hostname,
)


REQUIRED_TABLES = {
    "ERP_Users",
    "ERP_Sessions",
    "studfulldetails",
    "fees_feestructure",
    "fees_feestransactions",
}


def add_registry_arg(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--registry",
        default=str(TENANT_REGISTRY_PATH),
        help="Tenant registry JSON path. Defaults to TENANT_REGISTRY_PATH or backend/tenant_registry.json.",
    )


def use_registry(path: str) -> None:
    import tenant_config

    tenant_config.TENANT_REGISTRY_PATH = Path(path)
    clear_tenant_registry_cache()


def tenant_or_exit(tenant_id: str) -> TenantConfig:
    tenant = get_tenant_by_id(tenant_id)
    if tenant:
        return tenant
    raise SystemExit(f"Tenant not found: {tenant_id}")


def tenant_from_host_or_exit(host: str) -> TenantConfig:
    from tenant_config import TenantResolutionError, resolve_tenant_from_host

    try:
        return resolve_tenant_from_host(host)
    except TenantResolutionError as exc:
        raise SystemExit(str(exc)) from exc


def connect_tenant(tenant: TenantConfig):
    import mysql.connector

    config = tenant.mysql_config()
    for key in ("tenant_id", "school_name", "school_code", "branch_code"):
        config.pop(key, None)
    return mysql.connector.connect(**config)


def tenant_database_check(tenant: TenantConfig) -> dict:
    conn = connect_tenant(tenant)
    try:
        cursor = conn.cursor()
        try:
            cursor.execute("SELECT DATABASE()")
            row = cursor.fetchone()
            selected = row[0] if row else ""
            expected = tenant.mysql_config().get("database") or ""
            return {
                "connected": True,
                "expected_database": expected,
                "selected_database": selected,
                "matches": selected == expected,
            }
        finally:
            cursor.close()
    finally:
        conn.close()


def fetch_status(url: str, host: str = "", method: str = "GET", body: bytes | None = None, timeout: int = 10) -> tuple[int, str]:
    headers = {}
    if host:
        headers["Host"] = normalize_hostname(host)
    req = urlrequest.Request(url, data=body, method=method, headers=headers)
    try:
        with urlrequest.urlopen(req, timeout=timeout) as response:
            return response.status, response.read(200).decode("utf-8", errors="replace")
    except HTTPError as exc:
        return exc.code, exc.read(200).decode("utf-8", errors="replace")
    except URLError as exc:
        raise SystemExit(f"HTTP request failed: {exc}") from exc


def read_registry(path: Path) -> dict:
    if not path.exists():
        return {"tenants": []}
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return {"tenants": payload}
    if isinstance(payload, dict) and isinstance(payload.get("tenants"), list):
        return payload
    raise SystemExit("Tenant registry must be a list or an object with a tenants list")


def write_registry(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
