import json
import logging
from datetime import datetime
from pathlib import Path
from typing import Any

SESSION_TIMESTAMP = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
LOG_ROOT = Path(__file__).resolve().parents[1] / "logs"
BACKEND_LOG_DIR = LOG_ROOT / "backend"
FRONTEND_LOG_DIR = LOG_ROOT / "frontend"
BACKEND_LOG_FILE = BACKEND_LOG_DIR / f"backend-{SESSION_TIMESTAMP}.log"
FRONTEND_LOG_FILE = FRONTEND_LOG_DIR / f"frontend-{SESSION_TIMESTAMP}.log"

_logging_configured = False


def _ensure_log_dirs() -> None:
    BACKEND_LOG_DIR.mkdir(parents=True, exist_ok=True)
    FRONTEND_LOG_DIR.mkdir(parents=True, exist_ok=True)


def setup_application_logging() -> None:
    global _logging_configured
    if _logging_configured:
        return

    _ensure_log_dirs()
    formatter = logging.Formatter("%(asctime)s | %(name)s | %(levelname)s | %(message)s")

    root_logger = logging.getLogger()
    root_logger.setLevel(logging.INFO)

    for logger_name, target_file in (
        ("erp.backend", BACKEND_LOG_FILE),
        ("erp.db", BACKEND_LOG_FILE),
        ("erp.frontend", FRONTEND_LOG_FILE),
    ):
        logger = logging.getLogger(logger_name)
        logger.setLevel(logging.INFO)
        logger.propagate = False

        if not any(isinstance(handler, logging.FileHandler) and Path(handler.baseFilename) == target_file for handler in logger.handlers):
            file_handler = logging.FileHandler(target_file, encoding="utf-8")
            file_handler.setFormatter(formatter)
            logger.addHandler(file_handler)

    _logging_configured = True
    log_backend_event(
        "logging_initialized",
        backend_log=str(BACKEND_LOG_FILE),
        frontend_log=str(FRONTEND_LOG_FILE),
    )


def _safe_json(payload: dict[str, Any]) -> str:
    return json.dumps(payload, default=str, ensure_ascii=True)


def _resolve_event_level(event: str, details: dict[str, Any]) -> str:
    explicit = str(details.get("level") or "").strip().upper()
    if explicit in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
        return explicit

    event_name = str(event or "").strip().lower()
    if event_name == "login_failed":
        reason = str(details.get("reason") or "").strip().lower()
        if reason in {"tenant_db_unavailable", "tenant_db_unavailable_local_fallback"}:
            return "ERROR"
        return "WARNING"
    if event_name == "company_admin_login_failed":
        return "WARNING"
    if details.get("success") is False or details.get("error") or event_name.endswith("_error") or "error" in event_name or "failed" in event_name:
        return "ERROR"
    return "INFO"


def _log_event(logger_name: str, event: str, details: dict[str, Any]) -> None:
    setup_application_logging()
    payload = {"event": event, **details}
    level = _resolve_event_level(event, payload)
    payload["level"] = level
    logger = logging.getLogger(logger_name)
    message = _safe_json(payload)
    if level in {"ERROR", "CRITICAL"}:
        logger.error(message)
    elif level == "WARNING":
        logger.warning(message)
    else:
        logger.info(message)


def log_backend_event(event: str, **details: Any) -> None:
    _log_event("erp.backend", event, details)


def log_db_event(event: str, **details: Any) -> None:
    _log_event("erp.db", event, details)


def log_frontend_event(event: str, **details: Any) -> None:
    _log_event("erp.frontend", event, details)


def shorten_sql(sql: str, limit: int = 900) -> str:
    clean = " ".join(str(sql or "").split())
    return clean if len(clean) <= limit else f"{clean[:limit]}..."


def shorten_payload(payload: Any, limit: int = 900) -> str:
    try:
        text = _safe_json(payload if isinstance(payload, dict) else {"payload": payload})
    except Exception:
        text = str(payload)
    return text if len(text) <= limit else f"{text[:limit]}..."


def get_client_ip_from_request(request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for", "").strip()
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip
    client = getattr(request, "client", None)
    return getattr(client, "host", "") or ""
