"""Local-only, resumable ten-school acceptance run. Never touches existing DBs."""
import argparse
import json
import os
from pathlib import Path
import secrets
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "artifacts" / "ten-school-qa"
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("ERP_AUTH_SECRET", (ROOT / "backend" / ".erp_auth_secret").read_text().strip())
os.environ["TENANT_REGISTRY_PATH"] = str(STATE / "tenants.json")
os.environ["ERP_SIGNUP_DB"] = str(STATE / "applications.sqlite3")

import database


def configure():
    config = database.refresh_db_config()
    if config.get("host") not in {"127.0.0.1", "localhost"}:
        raise RuntimeError("QA runner requires a local MySQL server")
    for field in ("host", "port", "user", "password"):
        os.environ["ERP_DB_" + field.upper()] = str(config[field])
    os.environ["MULTI_TENANT_MODE"] = "true"
    os.environ["PRODUCTION_SAFE_MODE"] = "false"
    return config


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def provision():
    config = configure()
    import SetupRouter
    from CoreAdminRouter import _ensure_school_admin
    from tenant_config import clear_tenant_registry_cache
    STATE.mkdir(parents=True, exist_ok=True)
    manifest_path = STATE / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text())
    else:
        manifest = {"run": time.strftime("%Y%m%d_%H%M%S"), "schools": [], "password": secrets.token_urlsafe(20)}
        save(manifest_path, manifest)
    registry = {"tenants": []}
    for index in range(1, 11):
        school_id = f"qa_{manifest['run']}_{index:02d}"
        existing = next((row for row in manifest["schools"] if row["tenant_id"] == school_id), None)
        if existing and existing.get("ready"):
            registry["tenants"].append(existing["tenant"])
            continue
        if not existing:
            existing = {"tenant_id": school_id, "ready": False}
            manifest["schools"].append(existing)
            # CREATE is issued only for a newly recorded school; never silently
            # attach an existing database on collision.
            server = database.mysql.connector.connect(**{key: config[key] for key in ("host", "port", "user", "password")})
            try:
                cursor = server.cursor()
                cursor.execute(f"CREATE DATABASE `{school_id}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
                cursor.close()
            finally:
                server.close()
            save(manifest_path, manifest)
        print(f"School {index:02d}: initializing fresh schema {school_id}", flush=True)
        connection = database.mysql.connector.connect(**{**{key: config[key] for key in ("host", "port", "user", "password")}, "database": school_id})
        try:
            report = SetupRouter._run_database_repair(connection)
            if not report["verification_passed"]:
                save(STATE / f"schema-failure-{index:02d}.json", report)
                raise RuntimeError(f"School {index}: schema verification failed")
            _ensure_school_admin(connection, "qa_admin", manifest["password"])
        finally:
            connection.close()
        existing.update(ready=True, tenant={"tenant_id": school_id, "school_code": f"QA{index:02d}", "branch_code": "MAIN", "display_name": f"QA School {index:02d} — Local Test", "hostnames": [f"school{index:02d}.localhost"], "database_name": school_id, "db_host": config["host"], "db_port": config["port"], "status": "active", "settings": {"test_only": True}})
        registry["tenants"].append(existing["tenant"])
        save(manifest_path, manifest)
        save(STATE / "tenants.json", registry)
        clear_tenant_registry_cache()
        print(f"School {index:02d}: schema verified; school admin created", flush=True)
    save(STATE / "tenants.json", registry)
    print("All ten local school databases are ready", flush=True)


def serve():
    configure()
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8010, access_log=False)


def upgrade():
    config = configure()
    from drive_document_migration import ensure_drive_document_tables
    manifest = json.loads((STATE / "manifest.json").read_text())
    for school in manifest["schools"]:
        name = school["tenant_id"]
        if not name.startswith("qa_" + manifest["run"] + "_"):
            raise RuntimeError("Refusing to migrate a database outside this QA run")
        connection = database.mysql.connector.connect(**{**{key:config[key] for key in ("host","port","user","password")}, "database":name})
        try:
            ensure_drive_document_tables(connection)
        finally:
            connection.close()
        print(f"Document migration applied: {name}", flush=True)


def reset_race():
    """Restore only this runner's synthetic race payments before a fixed rerun."""
    config=configure()
    manifest=json.loads((STATE/"manifest.json").read_text())
    for school in manifest["schools"]:
        name=school["tenant_id"]
        if not name.startswith("qa_"+manifest["run"]+"_"):
            raise RuntimeError("Not a database owned by this QA run")
        connection=database.mysql.connector.connect(**{**{key:config[key] for key in ("host","port","user","password")},"database":name})
        try:
            cursor=connection.cursor(dictionary=True)
            where="Stud_ID='C6A11' AND PaidBy='QA race test' AND Details='Concurrent synthetic QA payment'"
            cursor.execute("SELECT * FROM fees_feestransactions WHERE "+where)
            previous=cursor.fetchall()
            # Preserve failed-run evidence before restoring disposable test rows.
            save(STATE/f"failed-race-{name}-{time.time_ns()}.json",previous)
            cursor.execute("DELETE FROM fees_feestransactions WHERE "+where)
            connection.commit()
            print(f"Reset {cursor.rowcount} synthetic race rows in {name}",flush=True)
        finally:
            connection.close()


def web():
    """Serve the built UI and forward API calls to the one QA backend."""
    from functools import partial
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen

    class Proxy(SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.startswith('/api/'):
                return self.api()
            return super().do_GET()

        def api(self):
            body=self.rfile.read(int(self.headers.get('Content-Length','0'))) or None
            headers={key:value for key,value in self.headers.items() if key.lower() not in {'connection','accept-encoding','content-length'}}
            try:
                response=urlopen(Request('http://127.0.0.1:8010'+self.path,data=body,headers=headers,method=self.command),timeout=120)
            except HTTPError as error:
                response=error
            payload=response.read()
            self.send_response(response.status)
            for key,value in response.headers.items():
                if key.lower() not in {'connection','transfer-encoding','content-length','server','date'}:
                    self.send_header(key,value)
            self.send_header('Content-Length',str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        do_POST=api
        do_PUT=api
        do_PATCH=api
        do_DELETE=api
        do_OPTIONS=api

        def log_message(self,*args):
            pass

    print('Production-build QA frontend: http://school01.localhost:5180/Login.html',flush=True)
    ThreadingHTTPServer(('127.0.0.1',5180),partial(Proxy,directory=str(ROOT/'frontend'/'dist'))).serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["provision", "serve", "upgrade", "reset-race", "web"])
    args = parser.parse_args()
    {"provision": provision, "serve": serve, "upgrade": upgrade, "reset-race":reset_race, "web":web}[args.action]()
