import argparse
import ast
import json
import os
import re
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib import request as urlrequest
from urllib.error import HTTPError, URLError


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
REPORTS = ROOT / "reports"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from tenant_config import (  # noqa: E402
    TENANT_REGISTRY_PATH,
    TenantConfig,
    clear_tenant_registry_cache,
    list_tenants,
    normalize_hostname,
    resolve_tenant_from_host,
)


WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
DEFAULT_REPORT_JSON = REPORTS / "multi_tenant_smoke_report.json"
DEFAULT_REPORT_MD = REPORTS / "multi_tenant_smoke_report.md"


@dataclass
class CheckResult:
    suite: str
    tenant_id: str
    tenant_name: str
    host: str
    target: str
    method: str
    status_code: int | None
    result: str
    error: str = ""
    duration_ms: int = 0


def env_flag(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def dry_run_enabled() -> bool:
    return env_flag("DRY_RUN", True)


def test_mode_enabled() -> bool:
    return env_flag("TEST_MODE", False)


def write_tests_confirmed() -> bool:
    return env_flag("CONFIRM_WRITE_TESTS", False)


def writes_allowed() -> bool:
    return test_mode_enabled() and write_tests_confirmed() and not dry_run_enabled()


def add_common_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--registry", default=str(TENANT_REGISTRY_PATH))
    parser.add_argument("--backend-url", default=os.getenv("SMOKE_BACKEND_URL", "http://127.0.0.1:8000"))
    parser.add_argument("--frontend-url", default=os.getenv("SMOKE_FRONTEND_URL", "http://127.0.0.1:5173"))
    parser.add_argument("--tenant-id", default="")
    parser.add_argument("--host", default="")
    parser.add_argument("--timeout", type=int, default=10)
    parser.add_argument("--json-report", default=str(DEFAULT_REPORT_JSON))
    parser.add_argument("--md-report", default=str(DEFAULT_REPORT_MD))


def configure_registry(path: str) -> None:
    import tenant_config

    tenant_config.TENANT_REGISTRY_PATH = Path(path)
    clear_tenant_registry_cache()


def selected_tenants(args) -> list[TenantConfig]:
    configure_registry(args.registry)
    tenants = [tenant for tenant in list_tenants() if tenant.is_active]
    if args.tenant_id:
        tenants = [tenant for tenant in tenants if tenant.tenant_id == args.tenant_id]
    if args.host:
        target = normalize_hostname(args.host)
        tenants = [tenant for tenant in tenants if target in tenant.hostnames]
    return tenants


def tenant_hosts(tenant: TenantConfig, requested_host: str = "") -> list[str]:
    if requested_host:
        return [normalize_hostname(requested_host)]
    return list(tenant.hostnames)


def request_status(base_url: str, path: str, *, host: str, method: str = "GET", body: bytes | None = None, timeout: int = 10):
    url = f"{base_url.rstrip('/')}/{path.lstrip('/')}"
    headers = {"Host": normalize_hostname(host)}
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = urlrequest.Request(url, method=method, data=body, headers=headers)
    started = time.perf_counter()
    try:
        with urlrequest.urlopen(req, timeout=timeout) as response:
            content = response.read(5000)
            return response.status, content, int((time.perf_counter() - started) * 1000), ""
    except HTTPError as exc:
        content = exc.read(5000)
        return exc.code, content, int((time.perf_counter() - started) * 1000), ""
    except URLError as exc:
        return None, b"", int((time.perf_counter() - started) * 1000), str(exc)


def add_result(results: list[CheckResult], suite: str, tenant: TenantConfig, host: str, target: str, method: str, status_code, result: str, error: str = "", duration_ms: int = 0) -> None:
    results.append(CheckResult(
        suite=suite,
        tenant_id=tenant.tenant_id,
        tenant_name=tenant.display_name,
        host=host,
        target=target,
        method=method,
        status_code=status_code,
        result=result,
        error=error,
        duration_ms=duration_ms,
    ))


def result_for_status(status_code: int | None, expected: set[int], *, fail_on_500: bool = True) -> tuple[str, str]:
    if status_code is None:
        return "failed", "request failed"
    if fail_on_500 and status_code >= 500:
        return "failed", "server error"
    if status_code in expected:
        return "passed", ""
    return "failed", f"expected {sorted(expected)}, got {status_code}"


def summarize(results: list[CheckResult]) -> dict:
    return {
        "passed": sum(1 for item in results if item.result == "passed"),
        "failed": sum(1 for item in results if item.result == "failed"),
        "skipped": sum(1 for item in results if item.result == "skipped"),
        "total": len(results),
    }


def write_reports(results: list[CheckResult], *, json_path: str, md_path: str, title: str) -> None:
    REPORTS.mkdir(parents=True, exist_ok=True)
    summary = summarize(results)
    payload = {
        "title": title,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "dry_run": dry_run_enabled(),
        "test_mode": test_mode_enabled(),
        "confirm_write_tests": write_tests_confirmed(),
        "summary": summary,
        "results": [asdict(item) for item in results],
    }
    Path(json_path).parent.mkdir(parents=True, exist_ok=True)
    Path(json_path).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    lines = [
        f"# {title}",
        "",
        f"- Passed: {summary['passed']}",
        f"- Failed: {summary['failed']}",
        f"- Skipped: {summary['skipped']}",
        f"- DRY_RUN: {dry_run_enabled()}",
        f"- TEST_MODE: {test_mode_enabled()}",
        f"- CONFIRM_WRITE_TESTS: {write_tests_confirmed()}",
        "",
        "| Result | Tenant | Host | Method | Endpoint/Page | Status | Error |",
        "|---|---|---|---|---|---:|---|",
    ]
    for item in results:
        lines.append(
            f"| {item.result} | {item.tenant_name} | {item.host} | {item.method} | "
            f"`{item.target}` | {item.status_code if item.status_code is not None else ''} | {item.error} |"
        )
    Path(md_path).parent.mkdir(parents=True, exist_ok=True)
    Path(md_path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def print_summary(results: list[CheckResult]) -> None:
    summary = summarize(results)
    print(f"Passed: {summary['passed']}")
    print(f"Failed: {summary['failed']}")
    print(f"Skipped: {summary['skipped']}")


def exit_for_results(results: list[CheckResult]) -> None:
    if any(item.result == "failed" for item in results):
        raise SystemExit(1)


def route_paths_from_ast() -> list[dict]:
    routes = []
    include_prefixes = _include_prefixes_from_main()
    for path in BACKEND.glob("*.py"):
        module_name = path.stem
        try:
            tree = ast.parse(path.read_text(encoding="utf-8", errors="replace"))
        except SyntaxError:
            continue
        module_prefix = ""
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
                if getattr(node.value.func, "id", "") == "APIRouter":
                    for keyword in node.value.keywords:
                        if keyword.arg == "prefix" and isinstance(keyword.value, ast.Constant):
                            module_prefix = str(keyword.value.value)
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            for decorator in node.decorator_list:
                if not isinstance(decorator, ast.Call):
                    continue
                attr = getattr(decorator.func, "attr", "")
                if attr.lower() not in {"get", "post", "put", "patch", "delete"}:
                    continue
                if not decorator.args or not isinstance(decorator.args[0], ast.Constant):
                    continue
                route_path = str(decorator.args[0].value)
                full_path = _join_paths(module_prefix, route_path)
                include_prefix = include_prefixes.get(module_name, "")
                if include_prefix and not full_path.startswith(include_prefix.rstrip("/") + "/") and full_path != include_prefix.rstrip("/"):
                    full_path = _join_paths(include_prefix, full_path)
                routes.append({
                    "source": str(path.relative_to(ROOT)),
                    "method": attr.upper(),
                    "path": full_path,
                    "function": node.name,
                })
    return sorted(routes, key=lambda row: (row["path"], row["method"]))


def _join_paths(prefix: str, path: str) -> str:
    joined = f"/{prefix.strip('/')}/{path.strip('/')}".replace("//", "/")
    return "/" if joined == "/" else joined.rstrip("/")


def _include_prefixes_from_main() -> dict[str, str]:
    main_path = BACKEND / "main.py"
    if not main_path.exists():
        return {}
    try:
        tree = ast.parse(main_path.read_text(encoding="utf-8", errors="replace"))
    except SyntaxError:
        return {}
    prefixes: dict[str, str] = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        if getattr(node.func, "attr", "") != "include_router":
            continue
        if not node.args:
            continue
        first = node.args[0]
        module_name = ""
        if isinstance(first, ast.Attribute) and first.attr == "router" and isinstance(first.value, ast.Name):
            module_name = first.value.id
        if not module_name:
            continue
        prefix = ""
        for keyword in node.keywords:
            if keyword.arg == "prefix" and isinstance(keyword.value, ast.Constant):
                prefix = str(keyword.value.value or "")
                break
        prefixes[module_name] = prefix
    return prefixes


def substitute_path_params(path: str) -> str:
    replacements = {
        "stud_id": "SMOKE_STUDENT_ID",
        "student_id": "SMOKE_STUDENT_ID",
        "receipt_no": "1",
        "entry_id": "1",
        "id": "1",
        "username": "smoke-user",
        "file_name": "smoke.txt",
        "slot": "header",
        "setting_type": "academic_year",
    }

    def repl(match):
        key = match.group(1)
        return os.getenv(key.upper(), replacements.get(key, "1"))

    return re.sub(r"\{([^}]+)\}", repl, path)


def important_pages() -> list[str]:
    pages = [
        "index.html",
        "Login.html",
        "FeeReports.html",
        "FeePayment.html",
        "SearchStudent.html",
        "StudentDetailedView.html",
        "StudentAttendance.html",
        "WhatsAppFeeDesk.html",
        "VisualAssetLibrary.html",
        "ParentLogin.html",
        "ParentDashboard.html",
    ]
    return [page for page in pages if (FRONTEND / page).exists()]


def static_assets() -> list[str]:
    assets = [
        "common/common.css",
        "common/common.js",
        "mobile-ready.css",
        "vendor/icons/phosphor/index.js",
        "favicon.svg",
        "icons.svg",
        "WhatsAppFeeDesk.css",
        "WhatsAppFeeDesk.js",
    ]
    existing = []
    for asset in assets:
        source_path = FRONTEND / asset
        public_path = FRONTEND / "public" / asset
        if source_path.exists() or public_path.exists():
            existing.append(asset)
    return existing
