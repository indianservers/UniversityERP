"""Dedicated public ASGI application. Run COEPublic:app on the public deployment."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from coe_release_format import MAX_ZIP, code_digest, load_key, unpack_release
from security import is_password_hashed, verify_password

app = FastAPI(title="College examination results", docs_url=None, redoc_url=None, openapi_url=None)
ADMIN_COOKIE = "coe_public_admin"
ADMIN_SESSION_SECONDS = 8 * 60 * 60


@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    response.headers.update({
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; "
                                   "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    })
    return response


@contextmanager
def results_db(write=False):
    location = os.getenv("COE_PUBLIC_DB")
    if not location or not Path(location).is_absolute():
        raise HTTPException(503, "The public results store is not configured.")
    if not write and not Path(location).is_file():
        raise HTTPException(404, "Result not found.")
    connection = sqlite3.connect(location, timeout=10)
    try:
        connection.row_factory = sqlite3.Row
        if write:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute("""CREATE TABLE IF NOT EXISTS releases (
                    issuer TEXT NOT NULL, paper_id INTEGER NOT NULL, sequence INTEGER NOT NULL,
                    digest TEXT NOT NULL, exam TEXT NOT NULL, subject_code TEXT NOT NULL,
                    subject TEXT NOT NULL, academic_year TEXT NOT NULL, PRIMARY KEY (issuer,paper_id))""")
            connection.execute("""CREATE TABLE IF NOT EXISTS results (
                    code_hash TEXT PRIMARY KEY, issuer TEXT NOT NULL, paper_id INTEGER NOT NULL, result TEXT NOT NULL)""")
            connection.execute("CREATE INDEX IF NOT EXISTS result_paper ON results(issuer,paper_id)")
            connection.execute("""CREATE TABLE IF NOT EXISTS exam_candidates (
                code_hash TEXT PRIMARY KEY, issuer TEXT NOT NULL, paper_id INTEGER NOT NULL, candidate TEXT NOT NULL)""")
            connection.execute("CREATE INDEX IF NOT EXISTS exam_candidate_scope ON exam_candidates(issuer,candidate)")
            connection.execute("CREATE INDEX IF NOT EXISTS exam_candidate_paper ON exam_candidates(issuer,paper_id)")
        yield connection
    finally:
        connection.close()


@app.post("/api/releases/import")
async def import_release(request: Request, authorization: Annotated[str, Header()] = ""):
    import_token = configured_import_token()
    if not hmac.compare_digest(authorization.encode(), ("Bearer " + import_token).encode()):
        raise HTTPException(401, "Import authorization required.")
    return await run_in_threadpool(verify_and_import, await bounded_body(request, MAX_ZIP))


def configured_import_token():
    import_token = os.getenv("COE_PUBLIC_IMPORT_TOKEN", "")
    if len(import_token) < 32:
        raise HTTPException(503, "Public result imports are not configured.")
    return import_token


def admin_credentials():
    username = os.getenv("COE_PUBLIC_ADMIN_USERNAME", "admin").strip()
    password_hash = os.getenv("COE_PUBLIC_ADMIN_PASSWORD_HASH")
    if not username or not is_password_hashed(password_hash):
        raise HTTPException(503, "Public results administrator sign-in is not configured.")
    return username, password_hash


def session_digest(token, password_hash):
    return hmac.new(password_hash.encode(), token.encode(), hashlib.sha256).hexdigest()


def require_admin(request: Request):
    token = request.cookies.get(ADMIN_COOKIE, "")
    if len(token) == 43:
        _, password_hash = admin_credentials()
        digest = session_digest(token, password_hash)
        try:
            with results_db() as conn:
                if conn.execute("SELECT 1 FROM admin_sessions WHERE digest=? AND expires>?",
                                (digest, int(time.time()))).fetchone():
                    return digest
        except (HTTPException, sqlite3.OperationalError):
            pass
    raise HTTPException(401, "Administrator sign-in required.")


class AdminLogin(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=1024)


def check_admin_request(request):
    if request.headers.get("X-COE-Admin-Request") != "1":
        raise HTTPException(403, "Submit this action from the administrator page.")


def create_admin_session(data, client_ip):
    username, password_hash = admin_credentials()
    now = int(time.time())
    with results_db(write=True) as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS admin_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
        conn.execute("CREATE TABLE IF NOT EXISTS admin_login_attempts (client TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)")
        conn.execute("DELETE FROM admin_login_attempts WHERE expires<=?", (now,))
        attempts = conn.execute("SELECT count FROM admin_login_attempts WHERE client=?", (client_ip,)).fetchone()
        if attempts and attempts["count"] >= 10:
            raise HTTPException(429, "Too many sign-in attempts. Try again in a minute.")
        valid = verify_password(data.password, password_hash)
        if not hmac.compare_digest(data.username.encode(), username.encode()) or not valid:
            conn.execute("""INSERT INTO admin_login_attempts VALUES (?,1,?)
                ON CONFLICT(client) DO UPDATE SET count=count+1""", (client_ip, now + 60))
            conn.commit()
            raise HTTPException(401, "Invalid username or password.")
        token = secrets.token_urlsafe(32)
        conn.execute("DELETE FROM admin_login_attempts WHERE client=?", (client_ip,))
        conn.execute("DELETE FROM admin_sessions WHERE expires<=?", (now,))
        conn.execute("INSERT INTO admin_sessions VALUES (?,?)", (session_digest(token, password_hash), now + ADMIN_SESSION_SECONDS))
        conn.commit()
    return token


@app.get("/admin/", include_in_schema=False)
def upload_page(request: Request):
    try:
        require_admin(request)
    except HTTPException as error:
        if error.status_code != 401:
            raise
        return RedirectResponse("/admin/login", status_code=303)
    return FileResponse(Path(__file__).with_name("COEPublicAdmin.html"))


@app.get("/admin/login", include_in_schema=False)
def admin_login_page():
    return FileResponse(Path(__file__).with_name("COEPublicAdminLogin.html"))


@app.post("/admin/login")
async def admin_login(request: Request):
    check_admin_request(request)
    try:
        data = AdminLogin.model_validate_json(await bounded_body(request, 8192))
    except ValidationError as exc:
        raise HTTPException(422, "Enter a username and password.") from exc
    token = await run_in_threadpool(create_admin_session, data, request.client.host if request.client else "")
    response = JSONResponse({"status": "signed_in"})
    secure = request.url.scheme == "https" or request.url.hostname not in {"localhost", "127.0.0.1", "::1"}
    response.set_cookie(ADMIN_COOKIE, token, max_age=ADMIN_SESSION_SECONDS, path="/admin/",
                        httponly=True, secure=secure, samesite="strict")
    return response


@app.post("/admin/logout")
def admin_logout(request: Request, digest: Annotated[str, Depends(require_admin)]):
    check_admin_request(request)
    with results_db(write=True) as conn:
        conn.execute("DELETE FROM admin_sessions WHERE digest=?", (digest,))
        conn.commit()
    response = JSONResponse({"status": "signed_out"})
    response.delete_cookie(ADMIN_COOKIE, path="/admin/")
    return response


@app.get("/admin/upload.js")
def upload_script():
    return FileResponse(Path(__file__).with_name("coe-public-admin.js"), media_type="text/javascript")


@app.post("/admin/import", dependencies=[Depends(require_admin)])
async def admin_import(request: Request):
    check_admin_request(request)
    if request.headers.get("Content-Type") != "application/zip":
        raise HTTPException(415, "Choose a signed ZIP release.")
    return await run_in_threadpool(verify_and_import, await bounded_body(request, MAX_ZIP))


async def bounded_body(request, limit):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > limit:
            raise HTTPException(413, "The request is too large.")
        raw.extend(chunk)
    return bytes(raw)


def verify_and_import(raw):
    issuer = os.getenv("COE_PUBLIC_ISSUER", "").strip()
    try:
        key = load_key("COE_PUBLIC_KEY")
    except (OSError, TypeError, ValueError) as exc:
        raise HTTPException(503, "The public verification key is not configured.") from exc
    if not issuer:
        raise HTTPException(503, "The public results issuer is not configured.")
    try:
        release, digest = unpack_release(raw, key)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if not hmac.compare_digest(release.issuer.encode(), issuer.encode()):
        raise HTTPException(422, "This release belongs to a different issuer.")
    scope = (issuer, release.paper_id)
    with results_db(write=True) as conn:
        latest = conn.execute("SELECT sequence,digest FROM releases WHERE issuer=? AND paper_id=?", scope).fetchone()
        if latest and release.sequence <= latest["sequence"]:
            if release.sequence == latest["sequence"] and digest == latest["digest"]:
                return {"status": "already_imported", "sequence": release.sequence}
            raise HTTPException(409, "A newer or conflicting release is already active.")
        conn.execute("DELETE FROM exam_candidates WHERE issuer=? AND paper_id=?", scope)
        conn.execute("DELETE FROM results WHERE issuer=? AND paper_id=?", scope)
        conn.execute("""INSERT INTO releases VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(issuer,paper_id) DO UPDATE SET sequence=excluded.sequence,digest=excluded.digest,
            exam=excluded.exam,subject_code=excluded.subject_code,subject=excluded.subject,academic_year=excluded.academic_year""",
                     (*scope, release.sequence, digest, release.exam, release.subject_code, release.subject, release.academic_year))
        try:
            conn.executemany("INSERT INTO results VALUES (?,?,?,?)", [
                (item.code_hash, *scope, item.model_dump_json(exclude={"code_hash", "exam_candidate"})) for item in release.results
            ])
            conn.executemany("INSERT INTO exam_candidates VALUES (?,?,?,?)", [
                (item.code_hash, *scope, item.exam_candidate) for item in release.results if item.exam_candidate
            ])
        except sqlite3.IntegrityError as exc:
            raise HTTPException(409, "A result code conflicts with another paper.") from exc
        conn.commit()
    return {"status": "imported", "sequence": release.sequence, "results": len(release.results)}


class Lookup(BaseModel):
    code: str = Field(max_length=100)


@app.post("/api/results/lookup")
async def lookup(request: Request):
    try:
        payload = Lookup.model_validate_json(await bounded_body(request, 1024))
    except ValidationError as exc:
        raise HTTPException(422, "Enter a valid result access code.") from exc
    return await run_in_threadpool(find_result, payload.code.strip())


def find_result(code):
    key = code_digest(code)
    if key is None:
        raise HTTPException(404, "Result not found.")
    with results_db() as conn:
        result_query = """SELECT r.result,p.exam,p.subject_code,p.subject,p.academic_year,p.sequence
            FROM results r JOIN releases p ON p.issuer=r.issuer AND p.paper_id=r.paper_id"""
        # Use one database snapshot for the code and every linked subject.
        conn.execute("BEGIN")
        row = conn.execute(result_query + " WHERE r.code_hash=?", (key,)).fetchone()
        if not row:
            raise HTTPException(404, "Result not found.")
        result = decode_result(row)
        has_links = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exam_candidates'").fetchone()
        if not has_links:
            return {**result, "subjects": [result]}
        rows = conn.execute(result_query + """
            JOIN exam_candidates link ON link.code_hash=r.code_hash
            JOIN exam_candidates anchor ON anchor.issuer=link.issuer AND anchor.candidate=link.candidate
            WHERE anchor.code_hash=? AND p.exam=? AND p.academic_year=?
            ORDER BY p.subject_code,p.paper_id""", (key, result["exam"], result["academic_year"])).fetchall()
        return {**result, "subjects": [decode_result(item) for item in rows] or [result]}


def decode_result(row):
    result = dict(row)
    result.update(json.loads(result.pop("result")))
    return result


@app.get("/", include_in_schema=False)
def lookup_page():
    return FileResponse(Path(__file__).with_name("COEPublic.html"))


@app.get("/lookup.js", include_in_schema=False)
def lookup_script():
    return FileResponse(Path(__file__).with_name("coe-public.js"), media_type="text/javascript")


@app.get("/coe-public.css", include_in_schema=False)
def public_styles():
    return FileResponse(Path(__file__).with_name("coe-public.css"), media_type="text/css")
