"""Run schools 01, 02, 03 sequentially, with three fresh passes per school."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "artifacts" / "ten-school-qa"
OUT = STATE / "three-school-regression"


def database_test_environment(tenant, auth_secret, base=None):
    """Bind direct database tests to a guarded synthetic school, never defaults."""
    if not tenant.get('settings', {}).get('test_only') or not str(tenant.get('database_name', '')).startswith('qa_'):
        raise RuntimeError('Regression database must be an explicitly synthetic qa_ school')
    host = tenant.get('db_host', '127.0.0.1')
    if host not in {'127.0.0.1', 'localhost', '::1'}:
        raise RuntimeError('Regression database must be local')
    env = dict(os.environ if base is None else base)
    env.pop('ERP_DB_DATABASE', None)  # This obsolete name is not read by database.py.
    env.update(ERP_TEST_DB='1', MULTI_TENANT_MODE='false', PRODUCTION_SAFE_MODE='true',
               ERP_COMPANY_STORE='sqlite', ERP_DB_NAME=tenant['database_name'],
               ERP_DB_HOST=host, ERP_DB_PORT=str(tenant.get('db_port', 3306)),
               ERP_AUTH_SECRET=auth_secret, PYTHONIOENCODING='utf-8')
    return env


def main():
    manifest = json.loads((STATE / "manifest.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {"started": time.strftime("%Y-%m-%dT%H:%M:%S"), "transport": "local ASGI + local MySQL, not browser", "runs": []}
    for school in (1, 2, 3):
        tenant = manifest["schools"][school - 1]["tenant"]
        if not tenant["settings"]["test_only"] or not tenant["database_name"].startswith("qa_" + manifest["run"] + "_"):
            raise RuntimeError("Refusing non-QA tenant")
        for iteration in (1, 2, 3):
            print(f"School {school:02d}, pass {iteration}: starting backend regression suite", flush=True)
            env = database_test_environment(tenant, (ROOT / "backend" / ".erp_auth_secret").read_text().strip())
            unit = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "backend", "-p", "test_*.py"],
                                  cwd=ROOT, env=env, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=180)
            (OUT / f"school{school:02d}-pass{iteration}-backend.log").write_text(unit.stdout + unit.stderr, encoding="utf-8")
            total = re.search(r"Ran (\d+) tests?", unit.stderr)
            skipped = re.search(r"skipped=(\d+)", unit.stderr)
            backend = {"returncode": unit.returncode, "tests": int(total[1]) if total else 0, "skipped": int(skipped[1]) if skipped else 0}
            print(f"School {school:02d}, pass {iteration}: backend exit {unit.returncode}; starting authenticated workflows", flush=True)
            before = set(OUT.glob(f"school{school:02d}-pass{iteration}-R*.json"))
            api = subprocess.run([sys.executable, "scripts/qa-three-school-regression.py", "--school", str(school), "--pass", str(iteration)],
                                 cwd=ROOT, env={**os.environ, "ERP_COMPANY_STORE": "sqlite", "PYTHONIOENCODING": "utf-8"}, text=True,
                                 encoding="utf-8", errors="replace", capture_output=True, timeout=180)
            (OUT / f"school{school:02d}-pass{iteration}-api.log").write_text(api.stdout + api.stderr, encoding="utf-8")
            fresh = set(OUT.glob(f"school{school:02d}-pass{iteration}-R*.json")) - before
            api_result = json.loads(next(iter(fresh)).read_text()) if len(fresh) == 1 else {"passed": 0, "failed": 1}
            result = {"school": school, "pass": iteration, "backend": backend,
                      "api": {"returncode": api.returncode, "passed": api_result["passed"], "failed": api_result["failed"],
                              "evidence": next(iter(fresh)).name if len(fresh) == 1 else "missing"},
                      "passed": unit.returncode == 0 and api.returncode == 0}
            summary["runs"].append(result)
            summary["passed"] = all(r["passed"] for r in summary["runs"]) and len(summary["runs"]) == 9
            (OUT / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
            print(f"School {school:02d}, pass {iteration}: {api_result['passed']} API checks passed; {api_result['failed']} failed", flush=True)
            if not result["passed"]:
                print((api.stdout + api.stderr if api.returncode else unit.stdout + unit.stderr)[-5000:])
                return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
