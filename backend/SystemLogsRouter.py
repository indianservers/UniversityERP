import json
import re
import time
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from AuthRouter import require_roles
from app_logging import BACKEND_LOG_DIR, BACKEND_LOG_FILE, FRONTEND_LOG_DIR, FRONTEND_LOG_FILE, log_backend_event, log_frontend_event

router = APIRouter(prefix="/api/system/logs", tags=["System Logs"])

SENSITIVE_KEYS = {
    "aadhar",
    "aadhaar",
    "address",
    "password",
    "passwd",
    "payload",
    "params",
    "token",
    "secret",
    "authorization",
    "cookie",
    "erp_token",
    "api_key",
    "apikey",
    "mobile",
    "phone",
    "email",
    "photo",
    "base64",
    "street",
    "city",
    "dist",
    "dorno",
}


class FrontendLogPayload(BaseModel):
    level: str = "INFO"
    event_type: str = "client_event"
    message: str = ""
    page: str = ""
    details: dict[str, Any] = {}


FRONTEND_LOG_RATE_WINDOW_SECONDS = 60
FRONTEND_LOG_RATE_LIMIT = 120
frontend_log_rate: dict[str, list[float]] = {}

BOT_USER_AGENT_MARKERS = (
    "bot",
    "crawler",
    "spider",
    "slurp",
    "bingpreview",
    "duckduckgo",
    "baiduspider",
    "yandex",
    "facebookexternalhit",
    "whatsapp",
    "telegrambot",
    "linkedinbot",
)


def _safe_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded_for:
        return forwarded_for
    return request.client.host if request.client else ""


def _discover_log_files(directory: Path, include_empty: bool = False) -> list[Path]:
    if not directory.exists():
        return []
    files = []
    for path in directory.glob("*.log"):
        try:
            if path.is_file() and (include_empty or path.stat().st_size > 0):
                files.append(path)
        except OSError:
            continue
    def _safe_mtime(path: Path) -> float:
        try:
            return path.stat().st_mtime
        except OSError:
            return 0

    return sorted(files, key=_safe_mtime, reverse=True)


def _file_has_issue_entry(path: Path) -> bool:
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except Exception:
        return False
    return any((parsed := _parse_log_line(line, path)) and _is_issue_entry(parsed) for line in reversed(lines))


def _redact_value(value: Any) -> Any:
    if isinstance(value, dict):
        redacted: dict[str, Any] = {}
        for key, item in value.items():
            key_text = str(key).lower()
            if any(secret_key in key_text for secret_key in SENSITIVE_KEYS):
                redacted[key] = _redacted_summary(item)
            else:
                redacted[key] = _redact_value(item)
        return redacted
    if isinstance(value, list):
        return [_redact_value(item) for item in value]
    return value


def _redacted_summary(value: Any) -> str:
    if isinstance(value, dict):
        return f"[redacted object: {len(value)} field(s)]"
    if isinstance(value, list):
        return f"[redacted list: {len(value)} item(s)]"
    if value in (None, ""):
        return "[redacted]"
    return "[redacted]"


def _redact_text(value: Any) -> str:
    text = str(value or "")
    secret_pattern = re.compile(
        r"(?i)\b(password|token|secret|authorization|cookie|api_key)\b\s*([:=])\s*(['\"]?)[^'\"\s,;})]+",
    )
    text = secret_pattern.sub(lambda match: f"{match.group(1)}{match.group(2)}{match.group(3)}***", text)
    text = re.sub(r"(?<!\d)\d{12}(?!\d)", "[redacted-id]", text)
    text = re.sub(r"(?<!\d)[6-9]\d{9}(?!\d)", "[redacted-phone]", text)
    return text


def _truncate_log_value(value: Any, max_text: int = 2000) -> Any:
    if isinstance(value, dict):
        return {str(key)[:120]: _truncate_log_value(item, max_text) for key, item in list(value.items())[:80]}
    if isinstance(value, list):
        return [_truncate_log_value(item, max_text) for item in value[:80]]
    if isinstance(value, str):
        return value[:max_text]
    return value


def _frontend_log_allowed(client_ip: str) -> bool:
    now = time.time()
    window_start = now - FRONTEND_LOG_RATE_WINDOW_SECONDS
    recent = [stamp for stamp in frontend_log_rate.get(client_ip, []) if stamp >= window_start]
    if len(recent) >= FRONTEND_LOG_RATE_LIMIT:
        frontend_log_rate[client_ip] = recent
        return False
    recent.append(now)
    frontend_log_rate[client_ip] = recent
    return True


def _is_bot_user_agent(user_agent: str) -> bool:
    text = str(user_agent or "").strip().lower()
    return bool(text and any(marker in text for marker in BOT_USER_AGENT_MARKERS))


def _status_from_message(message: str) -> int:
    match = re.search(r"\((\d{3})\)", str(message or ""))
    if not match:
        return 0
    try:
        return int(match.group(1))
    except ValueError:
        return 0


def _extract_frontend_log_context(entry: dict[str, Any]) -> tuple[str, str, int]:
    details = entry.get("details") or {}
    if not isinstance(details, dict):
        return "", "", _status_from_message(entry.get("message", ""))

    nested_details = details.get("details") or {}
    if not isinstance(nested_details, dict):
        nested_details = {}

    user_agent = (
        nested_details.get("user_agent")
        or details.get("user_agent")
        or entry.get("user_agent")
        or ""
    )
    endpoint = str(nested_details.get("endpoint") or details.get("endpoint") or "").strip().lower()
    status_code = details.get("status_code") or nested_details.get("status_code")
    try:
        status = int(status_code or 0)
    except Exception:
        status = 0
    if not status:
        status = _status_from_message(entry.get("message", "") or details.get("message", ""))
    return str(user_agent), endpoint, status


def _is_frontend_bot_auth_probe(entry: dict[str, Any]) -> bool:
    if str(entry.get("source") or "").strip().lower() != "frontend":
        return False
    event = str(entry.get("event") or "").strip().lower()
    if event and event not in {"api_get_error", "api_post_error", "api_put_error", "api_delete_error"}:
        return False

    details = entry.get("details") or {}
    detail_event = ""
    if isinstance(details, dict):
        detail_event = str(details.get("event") or details.get("event_type") or "").strip().lower()
    if detail_event and detail_event not in {"api_get_error", "api_post_error", "api_put_error", "api_delete_error"}:
        return False

    user_agent, endpoint, status = _extract_frontend_log_context(entry)
    return bool(endpoint and status in {401, 403} and _is_bot_user_agent(user_agent))


def _resolve_entry_level(raw_level: str, parsed_message: dict[str, Any]) -> str:
    payload_level = str(parsed_message.get("level") or "").strip().upper()
    if payload_level in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
        return payload_level

    event_name = str(parsed_message.get("event") or parsed_message.get("event_type") or "").strip().lower()
    if parsed_message.get("success") is False or parsed_message.get("error") or event_name.endswith("_error") or "error" in event_name or "failed" in event_name:
        return "ERROR"
    return str(raw_level or "INFO").strip().upper() or "INFO"


def _is_issue_entry(entry: dict[str, Any]) -> bool:
    if _is_expected_non_issue_entry(entry):
        return False

    level = str(entry.get("level") or "").strip().upper()
    if level in {"ERROR", "CRITICAL"}:
        return True

    details = entry.get("details") or {}
    if isinstance(details, dict):
        event_name = str(details.get("event") or details.get("event_type") or "").strip().lower()
        if details.get("success") is False or details.get("error") or event_name.endswith("_error") or "error" in event_name or "failed" in event_name:
            return True
    return False


def _is_expected_non_issue_entry(entry: dict[str, Any]) -> bool:
    if _is_frontend_bot_auth_probe(entry):
        return True

    source = str(entry.get("source") or "").strip().lower()
    event = str(entry.get("event") or "").strip().lower()
    message = str(entry.get("message") or "").strip().lower()

    if source == "frontend" and event == "api_get_error" and "missing token" in message:
        return True
    if source == "frontend" and event == "api_get_error" and "insufficient role" in message:
        return True

    details = entry.get("details") or {}
    if isinstance(details, dict):
        detail_message = str(details.get("message") or details.get("error") or "").strip().lower()
        detail_event = str(details.get("event") or details.get("event_type") or "").strip().lower()
        frontend_details = details.get("details") or {}
        frontend_endpoint = ""
        if isinstance(frontend_details, dict):
            frontend_endpoint = str(frontend_details.get("endpoint") or "").strip().lower()

        if source == "frontend" and detail_event == "api_get_error" and "missing token" in detail_message:
            return True
        if source == "frontend" and detail_event == "api_get_error" and "insufficient role" in detail_message:
            return True
        if (
            source == "frontend"
            and detail_event == "api_post_error"
            and frontend_endpoint == "/auth/login"
            and ("invalid username or password" in detail_message or "invalid credentials" in detail_message)
        ):
            return True
        if source == "backend" and detail_event == "login_failed":
            reason = str(details.get("reason") or "").strip().lower()
            if reason in {"missing_school_code", "school_not_found_or_inactive", "invalid_credentials", "invalid_credentials_local_fallback"}:
                return True

    return False


def _parse_log_line(line: str, file_path: Path) -> dict[str, Any] | None:
    parts = line.rstrip("\n").split(" | ", 3)
    if len(parts) != 4:
        return None

    timestamp, logger_name, level, message = parts
    parsed_message: dict[str, Any] = {}
    try:
        maybe_json = json.loads(message)
        if isinstance(maybe_json, dict):
            parsed_message = maybe_json
    except Exception:
        parsed_message = {}

    source = "backend"
    if "erp.db" in logger_name:
        source = "db"
    elif "erp.frontend" in logger_name:
        source = "frontend"

    event = parsed_message.get("event") or parsed_message.get("event_type") or ""
    detail_text = parsed_message.get("message") or parsed_message.get("error") or message
    resolved_level = _resolve_entry_level(level, parsed_message)

    return {
        "timestamp": timestamp,
        "logger": logger_name,
        "level": resolved_level,
        "source": source,
        "event": event,
        "message": _redact_text(detail_text),
        "details": _redact_value(parsed_message),
        "file_name": file_path.name,
    }


def _build_catalog_payload() -> dict[str, Any]:
    backend_files = [path for path in _discover_log_files(BACKEND_LOG_DIR) if _file_has_issue_entry(path)]
    frontend_files = [path for path in _discover_log_files(FRONTEND_LOG_DIR) if _file_has_issue_entry(path)]

    return {
        "status": "success",
        "current_backend_log": str(BACKEND_LOG_FILE),
        "current_frontend_log": str(FRONTEND_LOG_FILE),
        "sources": {
            "backend": [path.name for path in backend_files[:20]],
            "frontend": [path.name for path in frontend_files[:20]],
            "db": [path.name for path in backend_files[:20]],
        },
    }


def _build_entries_payload(
    source: str,
    level: str,
    file_name: str,
    issues_only: bool,
    limit: int,
) -> dict[str, Any]:
    source = (source or "all").strip().lower()
    requested_level = (level or "").strip().upper()

    candidate_files: list[Path] = []
    if source in ("all", "backend", "db"):
        candidate_files.extend(_discover_log_files(BACKEND_LOG_DIR))
    if source in ("all", "frontend"):
        candidate_files.extend(_discover_log_files(FRONTEND_LOG_DIR))

    if file_name:
        candidate_files = [path for path in candidate_files if path.name == file_name]
        if not candidate_files:
            raise HTTPException(status_code=404, detail="Requested log file was not found")

    entries: list[dict[str, Any]] = []
    seen_files: set[str] = set()
    for path in candidate_files:
        # Avoid reading the same backend file twice when source=all.
        if str(path) in seen_files:
            continue
        seen_files.add(str(path))

        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except Exception:
            continue

        for line in reversed(lines):
            parsed = _parse_log_line(line, path)
            if not parsed:
                continue
            if source != "all" and parsed["source"] != source:
                continue
            if issues_only and not _is_issue_entry(parsed):
                continue
            if requested_level and parsed["level"].upper() != requested_level:
                continue
            entries.append(parsed)
            if len(entries) >= limit:
                break
        if len(entries) >= limit:
            break

    return {"status": "success", "entries": entries, "count": len(entries)}


def _clear_log_entries(source: str, file_name: str = "", delete_files: bool = False) -> dict[str, Any]:
    source = (source or "all").strip().lower()
    if source not in {"all", "backend", "frontend", "db"}:
        raise HTTPException(status_code=400, detail="Invalid log source")

    candidate_files: list[Path] = []
    if source in ("all", "backend", "db"):
        candidate_files.extend(_discover_log_files(BACKEND_LOG_DIR, include_empty=delete_files))
    if source in ("all", "frontend"):
        candidate_files.extend(_discover_log_files(FRONTEND_LOG_DIR, include_empty=delete_files))

    if file_name:
        candidate_files = [path for path in candidate_files if path.name == file_name]
        if not candidate_files:
            raise HTTPException(status_code=404, detail="Requested log file was not found")

    changed_files = 0
    removed_entries = 0
    deleted_files = 0
    active_files_cleared = 0
    failed_files: list[str] = []
    seen_files: set[str] = set()
    active_files = {
        str(BACKEND_LOG_FILE.resolve()),
        str(FRONTEND_LOG_FILE.resolve()),
    }

    for path in candidate_files:
        path_key = str(path)
        if path_key in seen_files:
            continue
        seen_files.add(path_key)

        if delete_files:
            try:
                if str(path.resolve()) in active_files:
                    path.write_text("", encoding="utf-8")
                    active_files_cleared += 1
                else:
                    path.unlink(missing_ok=True)
                    deleted_files += 1
                changed_files += 1
            except Exception:
                failed_files.append(path.name)
            continue

        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except Exception:
            continue

        if source == "all":
            removed_entries += len(lines)
            kept_lines: list[str] = []
        else:
            kept_lines = []
            for line in lines:
                parsed = _parse_log_line(line, path)
                if parsed and parsed["source"] == source:
                    removed_entries += 1
                    continue
                kept_lines.append(line)

        if len(kept_lines) == len(lines):
            continue

        text = "\n".join(kept_lines)
        if text:
            text += "\n"
        try:
            path.write_text(text, encoding="utf-8")
        except Exception:
            failed_files.append(path.name)
            continue
        changed_files += 1

    return {
        "status": "success",
        "source": source,
        "file_name": file_name,
        "delete_files": delete_files,
        "files_changed": changed_files,
        "entries_removed": removed_entries,
        "files_deleted": deleted_files,
        "active_files_cleared": active_files_cleared,
        "failed_files": failed_files,
    }


def _delete_all_log_files() -> dict[str, Any]:
    return _clear_log_entries("all", "", True)


@router.post("/frontend")
def collect_frontend_log(payload: FrontendLogPayload, request: Request):
    client_ip = _safe_client_ip(request)
    if not _frontend_log_allowed(client_ip):
        raise HTTPException(status_code=429, detail="Too many frontend log events")
    incoming_entry = {
        "source": "frontend",
        "event": payload.event_type,
        "message": payload.message,
        "details": {
            "event": payload.event_type,
            "message": payload.message,
            "details": payload.details or {},
            "user_agent": request.headers.get("user-agent", ""),
        },
    }
    if _is_frontend_bot_auth_probe(incoming_entry):
        return {"status": "ignored", "reason": "bot_auth_probe"}
    log_frontend_event(
        payload.event_type,
        level=payload.level,
        message=(payload.message or "")[:1000],
        page=payload.page,
        details=_truncate_log_value(payload.details or {}),
        client_ip=client_ip,
        user_agent=request.headers.get("user-agent", ""),
        log_file=str(FRONTEND_LOG_FILE),
    )
    return {"status": "success"}


@router.get("/catalog")
def get_log_catalog(user: dict = Depends(require_roles("admin"))):
    return _build_catalog_payload()


@router.get("/entries")
def get_log_entries(
    source: str = Query("all"),
    level: str = Query(""),
    file_name: str = Query(""),
    issues_only: bool = Query(True),
    limit: int = Query(200, ge=1, le=2000),
    user: dict = Depends(require_roles("admin")),
):
    return _build_entries_payload(source, level, file_name, issues_only, limit)


@router.delete("/entries")
def clear_log_entries(
    source: str = Query("all"),
    file_name: str = Query(""),
    delete_files: bool = Query(False),
    user: dict = Depends(require_roles("admin")),
):
    return _clear_log_entries(source, file_name, delete_files)


@router.post("/entries/clear")
def clear_log_entries_post(
    source: str = Query("all"),
    file_name: str = Query(""),
    delete_files: bool = Query(False),
    user: dict = Depends(require_roles("admin")),
):
    result = _clear_log_entries(source, file_name, delete_files)
    log_backend_event(
        "application_log_files_deleted" if delete_files else "application_logs_cleared",
        source=result["source"],
        file_name=result["file_name"],
        delete_files=result["delete_files"],
        files_changed=result["files_changed"],
        entries_removed=result["entries_removed"],
        files_deleted=result["files_deleted"],
        active_files_cleared=result["active_files_cleared"],
        failed_files=result["failed_files"],
        cleared_by=user.get("username", ""),
    )
    return result


@router.get("/entries/clear-link")
def clear_log_entries_get_fallback(
    source: str = Query("all"),
    file_name: str = Query(""),
    delete_files: bool = Query(False),
    user: dict = Depends(require_roles("admin")),
):
    result = _clear_log_entries(source, file_name, delete_files)
    log_backend_event(
        "application_log_files_deleted" if delete_files else "application_logs_cleared",
        source=result["source"],
        file_name=result["file_name"],
        delete_files=result["delete_files"],
        files_changed=result["files_changed"],
        entries_removed=result["entries_removed"],
        files_deleted=result["files_deleted"],
        active_files_cleared=result["active_files_cleared"],
        failed_files=result["failed_files"],
        cleared_by=user.get("username", ""),
        fallback_method="GET",
    )
    return result


@router.get("/entries/delete-all-link")
def delete_all_log_files_get_fallback(
    confirm: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    if confirm != "DELETE_ALL_LOGS":
        raise HTTPException(status_code=400, detail="Confirmation token is required")
    return _delete_all_log_files()


@router.post("/entries/delete-all")
def delete_all_log_files_post(
    confirm: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    if confirm != "DELETE_ALL_LOGS":
        raise HTTPException(status_code=400, detail="Confirmation token is required")
    result = _delete_all_log_files()
    log_backend_event(
        "application_all_log_files_deleted",
        files_changed=result["files_changed"],
        files_deleted=result["files_deleted"],
        active_files_cleared=result["active_files_cleared"],
        failed_files=result["failed_files"],
        cleared_by=user.get("username", ""),
    )
    return result


@router.get("/public/entries/clear-link")
def clear_public_log_entries_get_fallback(
    source: str = Query("all"),
    file_name: str = Query(""),
    delete_files: bool = Query(False),
    confirm: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    if confirm != "DELETE_LOGS":
        raise HTTPException(status_code=400, detail="Confirmation token is required")
    result = _clear_log_entries(source, file_name, delete_files)
    log_backend_event(
        "application_log_files_deleted_public" if delete_files else "application_logs_cleared_public",
        source=result["source"],
        file_name=result["file_name"],
        delete_files=result["delete_files"],
        files_changed=result["files_changed"],
        entries_removed=result["entries_removed"],
        files_deleted=result["files_deleted"],
        active_files_cleared=result["active_files_cleared"],
        failed_files=result["failed_files"],
        fallback_method="PUBLIC_GET",
    )
    return result


@router.get("/public/entries/delete-all-link")
def delete_all_public_log_files_get_fallback(confirm: str = Query(""), user: dict = Depends(require_roles("admin"))):
    if confirm != "DELETE_ALL_LOGS":
        raise HTTPException(status_code=400, detail="Confirmation token is required")
    return _delete_all_log_files()


@router.get("/public/catalog")
def get_public_log_catalog(user: dict = Depends(require_roles("admin"))):
    return _build_catalog_payload()


@router.get("/public/entries")
def get_public_log_entries(
    source: str = Query("all"),
    level: str = Query(""),
    file_name: str = Query(""),
    issues_only: bool = Query(True),
    limit: int = Query(200, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    return _build_entries_payload(source, level, file_name, issues_only, limit)
