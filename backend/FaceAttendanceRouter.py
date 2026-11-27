from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Header, Query, Request
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles
from request_context import get_request_ip, get_tenant_id
from tenant_config import TENANT_REGISTRY_PATH, clear_tenant_registry_cache, get_tenant_by_id, is_multi_tenant_mode

router = APIRouter(prefix="/api/face-attendance", tags=["Face Attendance"])
FACE_SYNC_SETTINGS_PATH = Path(__file__).with_name("face_attendance_sync_settings.json")
_FACE_ATTENDANCE_TABLES_READY: set[str] = set()


class FaceAttendanceItem(BaseModel):
    student_id: str = Field(..., min_length=1, max_length=45)
    student_name: str = Field(default="", max_length=150)
    attendance_time: datetime
    attendance_date: Optional[date] = None
    # Legacy clients may still send a device ID. New clients only send the
    # branch token and descriptive device metadata; the server derives the
    # internal registry key.
    device_id: str = Field(default="", max_length=100)
    device_name: str = Field(default="", max_length=150)
    device_manufacturer: str = Field(default="", max_length=80)
    device_model: str = Field(default="", max_length=120)
    android_version: str = Field(default="", max_length=40)
    app_version: str = Field(default="", max_length=40)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    gps_accuracy_meters: Optional[float] = Field(default=None, ge=0)
    location_text: str = Field(default="", max_length=255)
    confidence_score: Optional[float] = Field(default=None, ge=0, le=1)
    event_id: Optional[str] = Field(default=None, max_length=120)
    source: str = Field(default="android_face_app", max_length=60)
    remarks: str = Field(default="", max_length=255)


class FaceRegistryItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=45)
    name: str = Field(default="", max_length=150)
    face_embeddings: list[float] = Field(default_factory=list)
    source_device_id: str = Field(default="", max_length=100)
    source_device_name: str = Field(default="", max_length=150)


class FaceAttendanceSyncPayload(BaseModel):
    records: list[FaceAttendanceItem] = Field(default_factory=list)
    users: list[FaceRegistryItem] = Field(default_factory=list)


class FaceSyncTokenPayload(BaseModel):
    token: str = Field(default="", max_length=200)
    generate: bool = False


class FaceAttendancePostingBatchPayload(BaseModel):
    batch_type: str = Field(..., min_length=1, max_length=40)
    date_from: Optional[date] = None
    date_to: Optional[date] = None
    status: str = Field(default="draft", max_length=30)
    notes: str = Field(default="", max_length=500)
    summary: dict[str, Any] = Field(default_factory=dict)
    rows: list[dict[str, Any]] = Field(default_factory=list)


class FaceAttendancePostingStatusPayload(BaseModel):
    status: str = Field(..., min_length=1, max_length=30)
    notes: str = Field(default="", max_length=500)


class FaceAttendanceCorrectionPayload(BaseModel):
    corrected_in_time: str = Field(default="", max_length=30)
    corrected_out_time: str = Field(default="", max_length=30)
    corrected_status: str = Field(default="", max_length=40)
    corrected_late_minutes: Optional[int] = Field(default=None, ge=0, le=1440)
    reason: str = Field(..., min_length=3, max_length=500)


class FaceAttendanceWorkflowPayload(BaseModel):
    attendance_date: date
    student_id: str = Field(default="", max_length=45)
    person_type: str = Field(default="", max_length=30)
    stage: str = Field(..., min_length=1, max_length=30)
    notes: str = Field(default="", max_length=500)


class FaceAttendanceRulePayload(BaseModel):
    rule_name: str = Field(default="Default", max_length=80)
    person_type: str = Field(default="", max_length=30)
    group_label: str = Field(default="", max_length=120)
    shift_start: str = Field(default="09:00", max_length=8)
    shift_end: str = Field(default="16:30", max_length=8)
    grace_minutes: int = Field(default=10, ge=0, le=240)
    full_day_hours: float = Field(default=7, ge=1, le=24)
    half_day_hours: float = Field(default=3.5, ge=0.5, le=24)
    hourly_rate: float = Field(default=0, ge=0)
    overtime_enabled: bool = True
    late_deduction_per_minute: float = Field(default=0, ge=0)
    missing_out_policy: str = Field(default="review", max_length=40)
    is_active: bool = True


def _normalize_datetime(value: datetime) -> datetime:
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def _decimal_or_none(value: Optional[float], scale: int = 7) -> Optional[Decimal]:
    if value is None:
        return None
    quantize_pattern = Decimal("1").scaleb(-scale)
    return Decimal(str(value)).quantize(quantize_pattern)


def _safe_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), default=str)


AUDIT_ACTIONS = {
    "attendance_corrected",
    "workflow_stage_changed",
    "posting_batch_created",
    "posting_batch_status_changed",
    "sync_token_changed",
    "face_logs_synced",
    "face_registry_synced",
}

WORKFLOW_STAGES = {"raw_logs", "reviewed", "approved", "payroll_locked", "posted"}
WORKFLOW_LABELS = {
    "raw_logs": "Raw Logs",
    "reviewed": "Reviewed",
    "approved": "Approved",
    "payroll_locked": "Payroll Locked",
    "posted": "Posted",
}


def _actor(user: Optional[dict]) -> str:
    if not user:
        return "android_sync"
    return str(user.get("username") or user.get("user") or user.get("role") or "admin")[:80]


def _audit(cursor, action: str, entity_type: str, entity_id: str, user: Optional[dict], before: Any = None, after: Any = None, details: Any = None) -> None:
    cursor.execute(
        """
        INSERT INTO face_attendance_audit_log
            (action, entity_type, entity_id, changed_by, before_json, after_json, details_json)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            action[:80],
            entity_type[:60],
            str(entity_id or "")[:160],
            _actor(user),
            _safe_json(before or {}),
            _safe_json(after or {}),
            _safe_json(details or {}),
        ),
    )


def _token_env_suffix(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", value or "").strip("_").upper()


def _configured_sync_tokens() -> list[str]:
    if is_multi_tenant_mode():
        tenant_id = get_tenant_id()
        tenant = get_tenant_by_id(tenant_id) if tenant_id else None
        if not tenant:
            raise HTTPException(status_code=404, detail="Unable to resolve tenant for facial attendance sync")

        settings = tenant.settings if isinstance(tenant.settings, dict) else {}
        tokens: list[str] = []
        for key in (
            "facial_attendance_sync_token_sha256",
            "face_attendance_sync_token_sha256",
            "android_attendance_sync_token_sha256",
            "facial_attendance_sync_token",
            "face_attendance_sync_token",
            "android_attendance_sync_token",
        ):
            value = str(settings.get(key) or "").strip()
            if value:
                tokens.append(value)

        tenant_env_key = f"FACIAL_ATTENDANCE_SYNC_TOKEN_{_token_env_suffix(tenant.tenant_id)}"
        branch_env_key = f"FACIAL_ATTENDANCE_SYNC_TOKEN_{_token_env_suffix(tenant.school_code)}_{_token_env_suffix(tenant.branch_code)}"
        for key in (tenant_env_key, branch_env_key):
            value = os.getenv(key, "").strip()
            if value:
                tokens.append(value)

        local_token_hash = _local_sync_token_hash_for_tenant(tenant.tenant_id)
        if local_token_hash:
            tokens.append(local_token_hash)
        return tokens

    tokens = []
    if FACE_SYNC_SETTINGS_PATH.exists():
        try:
            settings = json.loads(FACE_SYNC_SETTINGS_PATH.read_text(encoding="utf-8"))
            for key in ("facial_attendance_sync_token_sha256", "facial_attendance_sync_token"):
                value = str(settings.get(key) or "").strip() if isinstance(settings, dict) else ""
                if value:
                    tokens.append(value)
        except Exception:
            pass
    token = os.getenv("FACIAL_ATTENDANCE_SYNC_TOKEN", "").strip()
    if token:
        tokens.append(token)
    return tokens


def _token_fingerprint(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _tenant_settings() -> tuple[Any, dict[str, Any]]:
    tenant_id = get_tenant_id()
    tenant = get_tenant_by_id(tenant_id) if tenant_id else None
    if not tenant:
        raise HTTPException(status_code=404, detail="Unable to resolve tenant for facial attendance sync")
    settings = tenant.settings if isinstance(tenant.settings, dict) else {}
    return tenant, settings


def _validate_branch_website_url(branch_url: Optional[str]) -> None:
    branch_url = (branch_url or "").strip()
    if not branch_url or not is_multi_tenant_mode():
        return

    parsed = urlparse(branch_url if "://" in branch_url else f"https://{branch_url}")
    supplied_host = (parsed.hostname or "").strip().lower()
    if not supplied_host:
        raise HTTPException(status_code=400, detail="Branch website URL is invalid")

    tenant, _settings = _tenant_settings()
    allowed_hosts = {str(host).strip().lower() for host in (getattr(tenant, "hostnames", ()) or []) if str(host).strip()}
    if allowed_hosts and supplied_host not in allowed_hosts:
        raise HTTPException(status_code=403, detail="Branch website URL does not match this ERP tenant")


def _is_token_hash(value: str) -> bool:
    return bool(re.fullmatch(r"[0-9a-fA-F]{64}", str(value or "").strip()))


def _sync_settings_public(request: Request) -> dict[str, Any]:
    origin = str(request.base_url).rstrip("/")
    payload: dict[str, Any] = {
        "backend_url": origin,
        "website_url": origin,
        "sync_api_path": "api/face-attendance/sync",
        "sync_endpoint": f"{origin}/api/face-attendance/sync",
        "has_token": False,
        "token_fingerprint": "",
        "token_last_updated_at": "",
        "multi_tenant_mode": is_multi_tenant_mode(),
    }

    if is_multi_tenant_mode():
        tenant, settings = _tenant_settings()
        hostnames = list(getattr(tenant, "hostnames", ()) or [])
        primary_host = hostnames[0] if hostnames else ""
        branch_origin = f"{request.url.scheme}://{primary_host}" if primary_host else origin
        token_hash = str(
            settings.get("facial_attendance_sync_token_sha256")
            or settings.get("face_attendance_sync_token_sha256")
            or settings.get("android_attendance_sync_token_sha256")
            or ""
        ).strip()
        raw_token = str(
            settings.get("facial_attendance_sync_token")
            or settings.get("face_attendance_sync_token")
            or settings.get("android_attendance_sync_token")
            or ""
        ).strip()
        local_token_info = _local_sync_token_info_for_tenant(tenant.tenant_id)
        local_token_hash = str(local_token_info.get("facial_attendance_sync_token_sha256") or "").strip()
        resolved_token_hash = token_hash or local_token_hash or (_token_fingerprint(raw_token) if raw_token else "")
        payload.update({
            "tenant_id": tenant.tenant_id,
            "school_code": tenant.school_code,
            "branch_code": tenant.branch_code,
            "display_name": tenant.display_name,
            "website_url": branch_origin,
            "backend_url": branch_origin,
            "sync_endpoint": f"{branch_origin}/api/face-attendance/sync",
            "hostnames": hostnames,
            "has_token": bool(resolved_token_hash or raw_token),
            "token_fingerprint": resolved_token_hash,
            "token_last_updated_at": str(
                settings.get("facial_attendance_sync_token_updated_at")
                or local_token_info.get("facial_attendance_sync_token_updated_at")
                or ""
            ),
            "token_storage": "tenant_registry" if token_hash else ("local_settings" if local_token_hash else ""),
        })
        return payload

    settings = {}
    if FACE_SYNC_SETTINGS_PATH.exists():
        try:
            loaded = json.loads(FACE_SYNC_SETTINGS_PATH.read_text(encoding="utf-8"))
            settings = loaded if isinstance(loaded, dict) else {}
        except Exception:
            settings = {}
    token_hash = str(settings.get("facial_attendance_sync_token_sha256") or "").strip()
    raw_token = os.getenv("FACIAL_ATTENDANCE_SYNC_TOKEN", "").strip()
    payload.update({
        "tenant_id": "",
        "school_code": "",
        "branch_code": "",
        "display_name": "Single Tenant ERP",
        "has_token": bool(token_hash or raw_token),
        "token_fingerprint": token_hash or (_token_fingerprint(raw_token) if raw_token else ""),
        "token_last_updated_at": str(settings.get("facial_attendance_sync_token_updated_at") or ""),
    })
    return payload


def _load_registry_payload() -> dict[str, Any]:
    import CoreAdminRouter
    return CoreAdminRouter._read_tenant_registry_payload()


def _load_legacy_registry_payload() -> dict[str, Any]:
    if not TENANT_REGISTRY_PATH.exists():
        raise HTTPException(status_code=500, detail="Tenant registry file is not configured on this server")
    try:
        payload = json.loads(TENANT_REGISTRY_PATH.read_text(encoding="utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Tenant registry file could not be read") from exc
    if isinstance(payload, list):
        return {"tenants": payload}
    if not isinstance(payload, dict) or not isinstance(payload.get("tenants"), list):
        raise HTTPException(status_code=500, detail="Tenant registry format is invalid")
    return payload


def _save_registry_payload(payload: dict[str, Any]) -> None:
    import CoreAdminRouter
    CoreAdminRouter._write_tenant_registry_payload(payload)


def _load_local_sync_settings() -> dict[str, Any]:
    if not FACE_SYNC_SETTINGS_PATH.exists():
        return {}
    try:
        loaded = json.loads(FACE_SYNC_SETTINGS_PATH.read_text(encoding="utf-8"))
        return loaded if isinstance(loaded, dict) else {}
    except Exception:
        return {}


def _save_local_sync_settings(settings: dict[str, Any]) -> None:
    try:
        FACE_SYNC_SETTINGS_PATH.write_text(
            json.dumps(settings, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    except OSError as exc:
        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to save facial attendance token. Give the ERP service write access "
                f"to {FACE_SYNC_SETTINGS_PATH} or configure FACIAL_ATTENDANCE_SYNC_TOKEN in the server environment."
            ),
        ) from exc


def _local_sync_token_info_for_tenant(tenant_id: str) -> dict[str, Any]:
    settings = _load_local_sync_settings()
    tenant_tokens = settings.get("tenant_tokens") if isinstance(settings.get("tenant_tokens"), dict) else {}
    token_info = tenant_tokens.get(str(tenant_id or "").strip()) if isinstance(tenant_tokens, dict) else None
    if isinstance(token_info, dict):
        return token_info
    return {}


def _local_sync_token_hash_for_tenant(tenant_id: str) -> str:
    token_info = _local_sync_token_info_for_tenant(tenant_id)
    return str(token_info.get("facial_attendance_sync_token_sha256") or "").strip()


def _save_local_sync_token_hash_for_tenant(tenant_id: str, token_hash: str, updated_at: str) -> None:
    settings = _load_local_sync_settings()
    tenant_tokens = settings.get("tenant_tokens") if isinstance(settings.get("tenant_tokens"), dict) else {}
    tenant_tokens[str(tenant_id or "").strip()] = {
        "facial_attendance_sync_token_sha256": token_hash,
        "facial_attendance_sync_token_updated_at": updated_at,
    }
    settings["tenant_tokens"] = tenant_tokens
    _save_local_sync_settings(settings)


def _save_sync_token_hash(token_hash: str) -> None:
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    if is_multi_tenant_mode():
        tenant, _settings = _tenant_settings()
        payload = _load_registry_payload()
        for row in payload.get("tenants", []):
            if isinstance(row, dict) and str(row.get("tenant_id") or "").strip() == tenant.tenant_id:
                settings = row.get("settings") if isinstance(row.get("settings"), dict) else {}
                settings["facial_attendance_sync_token_sha256"] = token_hash
                settings["facial_attendance_sync_token_updated_at"] = now
                settings.pop("facial_attendance_sync_token", None)
                settings.pop("face_attendance_sync_token", None)
                settings.pop("android_attendance_sync_token", None)
                row["settings"] = settings
                try:
                    _save_registry_payload(payload)
                except PermissionError:
                    _save_local_sync_token_hash_for_tenant(tenant.tenant_id, token_hash, now)
                return
        raise HTTPException(status_code=404, detail="Current tenant was not found in registry")

    settings = _load_local_sync_settings()
    settings["facial_attendance_sync_token_sha256"] = token_hash
    settings["facial_attendance_sync_token_updated_at"] = now
    settings.pop("facial_attendance_sync_token", None)
    _save_local_sync_settings(settings)


def _verify_sync_token(supplied_token: Optional[str]) -> str:
    expected_tokens = _configured_sync_tokens()
    if not expected_tokens:
        raise HTTPException(status_code=503, detail="Facial attendance sync token is not configured")
    supplied_token = (supplied_token or "").strip()
    supplied_hash = _token_fingerprint(supplied_token) if supplied_token else ""
    token_matches = False
    for token in expected_tokens:
        token = str(token or "").strip()
        if _is_token_hash(token):
            token_matches = bool(supplied_hash and hmac.compare_digest(supplied_hash, token.lower()))
        else:
            token_matches = bool(supplied_token and hmac.compare_digest(supplied_token, token))
        if token_matches:
            break
    if not token_matches:
        raise HTTPException(status_code=401, detail="Invalid facial attendance sync token")
    return supplied_hash


def _model_dump(model: BaseModel) -> dict[str, Any]:
    if hasattr(model, "model_dump"):
        return model.model_dump(mode="json")
    return model.dict()


def _faculty_person_type(designation: str, teaching_nonteaching: str = "") -> str:
    value = f"{designation or ''} {teaching_nonteaching or ''}".strip().lower()
    staff_markers = (
        "non teaching",
        "non-teaching",
        "staff",
        "admin",
        "account",
        "office",
        "clerk",
        "driver",
        "helper",
        "attender",
        "security",
        "warden",
        "librarian",
        "lab assistant",
        "peon",
        "ayah",
        "nurse",
    )
    if any(marker in value for marker in staff_markers):
        return "staff"
    return "teacher"


def _resolve_person_lookup(cursor, person_ids: list[str]) -> dict[str, dict[str, Any]]:
    clean_ids = sorted({str(person_id or "").strip() for person_id in person_ids if str(person_id or "").strip()})
    if not clean_ids:
        return {}

    lookup: dict[str, dict[str, Any]] = {}
    placeholders = ", ".join(["%s"] * len(clean_ids))

    try:
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Course, Section
            FROM studfulldetails
            WHERE Stud_ID IN ({placeholders})
            """,
            tuple(clean_ids),
        )
        for row in cursor.fetchall():
            person_id = str(row.get("Stud_ID") or "").strip()
            if not person_id:
                continue
            course = str(row.get("Course") or "").strip()
            section = str(row.get("Section") or "").strip()
            group_label = " ".join(part for part in (course, section) if part).strip()
            lookup[person_id] = {
                "person_id": person_id,
                "person_name": row.get("Stud_Name") or person_id,
                "person_type": "student",
                "group_label": group_label,
                "course": course,
                "section": section,
                "department": "",
                "designation": "Student",
            }
    except Exception:
        pass

    remaining_ids = [person_id for person_id in clean_ids if person_id not in lookup]
    if remaining_ids:
        faculty_placeholders = ", ".join(["%s"] * len(remaining_ids))
        try:
            cursor.execute(
                f"""
                SELECT
                    f.Facultyid,
                    f.Faculty_Name,
                    f.Last_Name,
                    f.Designation,
                    f.department
                FROM faculty f
                WHERE f.Facultyid IN ({faculty_placeholders})
                """,
                tuple(remaining_ids),
            )
            for row in cursor.fetchall():
                person_id = str(row.get("Facultyid") or "").strip()
                if not person_id:
                    continue
                first_name = str(row.get("Faculty_Name") or "").strip()
                last_name = str(row.get("Last_Name") or "").strip()
                person_name = " ".join(part for part in (first_name, last_name) if part).strip() or person_id
                designation = str(row.get("Designation") or "").strip()
                department = str(row.get("department") or "").strip()
                group_label = " / ".join(part for part in (department, designation) if part).strip()
                lookup[person_id] = {
                    "person_id": person_id,
                    "person_name": person_name,
                    "person_type": _faculty_person_type(designation, department),
                    "group_label": group_label,
                    "course": "",
                    "section": "",
                    "department": department,
                    "designation": designation,
                }
        except Exception:
            pass

    return lookup


def _unknown_person(person_id: str, supplied_name: str = "") -> dict[str, Any]:
    clean_id = str(person_id or "").strip()
    return {
        "person_id": clean_id,
        "person_name": (supplied_name or "").strip() or clean_id,
        "person_type": "unknown",
        "group_label": "Not found in ERP master",
        "course": "",
        "section": "",
        "department": "",
        "designation": "",
    }


def _resolve_student_name(cursor, student_id: str, supplied_name: str = "") -> str:
    resolved_name = (supplied_name or "").strip()
    if resolved_name:
        return resolved_name

    try:
        cursor.execute(
            """
            SELECT Stud_Name
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
            """,
            (student_id,),
        )
        row = cursor.fetchone() or {}
        return (row.get("Stud_Name") or student_id).strip() or student_id
    except Exception:
        return student_id


def _normalize_embeddings(embeddings: list[float]) -> tuple[list[float], str]:
    if not embeddings:
        raise HTTPException(status_code=400, detail="face_embeddings is required")
    if len(embeddings) != 192:
        raise HTTPException(status_code=400, detail="face_embeddings must contain exactly 192 floats")

    normalized: list[float] = []
    for value in embeddings:
        try:
            normalized.append(round(float(value), 8))
        except Exception as exc:
            raise HTTPException(status_code=400, detail="face_embeddings must contain numeric values") from exc

    embeddings_json = json.dumps(normalized, ensure_ascii=False, separators=(",", ":"))
    return normalized, embeddings_json


def _resolve_face_hash(embeddings_json: str) -> str:
    return hashlib.sha256(embeddings_json.encode("utf-8")).hexdigest()


def _resolve_event_key(item: FaceAttendanceItem, device_key: str = "") -> str:
    if item.event_id:
        return item.event_id.strip()
    signature = "|".join(
        [
            item.student_id.strip(),
            device_key or _resolve_device_key(item.device_id, item.device_name),
            _normalize_datetime(item.attendance_time).isoformat(timespec="seconds"),
            f"{item.latitude if item.latitude is not None else ''}",
            f"{item.longitude if item.longitude is not None else ''}",
            item.location_text.strip(),
        ]
    )
    return hashlib.sha256(signature.encode("utf-8")).hexdigest()


def _get_all_face_users(cursor) -> list[dict[str, Any]]:
    cursor.execute(
        """
        SELECT
            student_id,
            student_name,
            face_embeddings,
            embedding_length,
            face_hash,
            source_device_id,
            source_device_name,
            last_synced_at
        FROM face_attendance_users
        ORDER BY student_name ASC, student_id ASC
        """
    )
    rows = cursor.fetchall()
    person_lookup = _resolve_person_lookup(cursor, [str(row.get("student_id") or "").strip() for row in rows])
    users = []
    for row in rows:
        person_id = str(row.get("student_id") or "").strip()
        person_info = person_lookup.get(person_id) or _unknown_person(person_id, row.get("student_name") or "")
        embeddings_raw = row.get("face_embeddings") or "[]"
        try:
            embeddings = json.loads(embeddings_raw)
        except Exception:
            embeddings = []
        last_synced_at = row.get("last_synced_at")
        users.append(
            {
                "id": row.get("student_id") or "",
                "name": row.get("student_name") or "",
                "person_id": person_id,
                "person_name": person_info.get("person_name") or row.get("student_name") or "",
                "person_type": person_info.get("person_type") or "unknown",
                "group_label": person_info.get("group_label") or "",
                "department": person_info.get("department") or "",
                "designation": person_info.get("designation") or "",
                "face_embeddings": embeddings,
                "embedding_length": int(row.get("embedding_length") or 0),
                "face_hash": row.get("face_hash") or "",
                "source_device_id": row.get("source_device_id") or "",
                "source_device_name": row.get("source_device_name") or "",
                "last_synced_at": last_synced_at.isoformat(sep=" ") if last_synced_at else None,
            }
        )
    return users


def _get_face_devices(cursor) -> list[dict[str, Any]]:
    cursor.execute(
        """
        SELECT
            device_id,
            device_name,
            last_seen_at,
            last_sync_ip,
            status,
            notes,
            created_at,
            updated_at
        FROM face_attendance_devices
        ORDER BY last_seen_at DESC, device_name ASC
        """
    )
    devices = []
    for row in cursor.fetchall():
        device_id = row.get("device_id") or ""
        latest_payload: dict[str, Any] = {}
        today_scans = 0
        try:
            cursor.execute(
                """
                SELECT payload_json
                FROM face_attendance_records
                WHERE device_id = %s
                ORDER BY attendance_time DESC, id DESC
                LIMIT 1
                """,
                (device_id,),
            )
            payload_row = cursor.fetchone() or {}
            loaded_payload = json.loads(payload_row.get("payload_json") or "{}")
            latest_payload = loaded_payload if isinstance(loaded_payload, dict) else {}
            cursor.execute(
                """
                SELECT COUNT(*) AS today_scans
                FROM face_attendance_records
                WHERE device_id = %s AND attendance_date = CURDATE()
                """,
                (device_id,),
            )
            today_scans = int((cursor.fetchone() or {}).get("today_scans") or 0)
        except Exception:
            latest_payload = {}
            today_scans = 0
        devices.append(
            {
                "device_id": device_id,
                "device_name": row.get("device_name") or "",
                "last_seen_at": row.get("last_seen_at").isoformat(sep=" ") if row.get("last_seen_at") else None,
                "last_sync_ip": row.get("last_sync_ip") or "",
                "status": row.get("status") or "active",
                "notes": row.get("notes") or "",
                "device_manufacturer": latest_payload.get("device_manufacturer") or "",
                "device_model": latest_payload.get("device_model") or "",
                "android_version": latest_payload.get("android_version") or "",
                "app_version": latest_payload.get("app_version") or "",
                "today_scans": today_scans,
                "created_at": row.get("created_at").isoformat(sep=" ") if row.get("created_at") else None,
                "updated_at": row.get("updated_at").isoformat(sep=" ") if row.get("updated_at") else None,
            }
        )
    return devices


def _enrich_attendance_rows(cursor, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    person_lookup = _resolve_person_lookup(cursor, [str(row.get("student_id") or "").strip() for row in rows])
    enriched: list[dict[str, Any]] = []
    for row in rows:
        person_id = str(row.get("student_id") or "").strip()
        person_info = person_lookup.get(person_id) or _unknown_person(person_id, row.get("student_name") or "")
        row["person_id"] = person_id
        row["person_name"] = person_info.get("person_name") or row.get("student_name") or person_id
        row["person_type"] = person_info.get("person_type") or "unknown"
        row["group_label"] = person_info.get("group_label") or ""
        row["course"] = person_info.get("course") or ""
        row["section"] = person_info.get("section") or ""
        row["department"] = person_info.get("department") or ""
        row["designation"] = person_info.get("designation") or ""
        row["person_exists"] = row["person_type"] != "unknown"
        row["student_exists"] = bool(row.get("student_exists")) or row["person_exists"]
        enriched.append(row)
    return enriched


def ensure_face_attendance_tables(conn) -> None:
    tenant_key = get_tenant_id() or "default"
    if tenant_key in _FACE_ATTENDANCE_TABLES_READY:
        return

    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_devices (
                id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
                device_id          VARCHAR(100) NOT NULL,
                device_name        VARCHAR(150) NOT NULL DEFAULT '',
                last_seen_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                last_sync_ip       VARCHAR(64) NOT NULL DEFAULT '',
                status             VARCHAR(20) NOT NULL DEFAULT 'active',
                notes              VARCHAR(255) NOT NULL DEFAULT '',
                created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_attendance_device (device_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_records (
                id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
                event_key          VARCHAR(128) NOT NULL,
                student_id         VARCHAR(45) NOT NULL,
                student_name       VARCHAR(150) NOT NULL DEFAULT '',
                attendance_time    DATETIME NOT NULL,
                attendance_date    DATE NOT NULL,
                device_id          VARCHAR(100) NOT NULL DEFAULT '',
                device_name        VARCHAR(150) NOT NULL DEFAULT '',
                latitude           DECIMAL(10,7) NULL,
                longitude          DECIMAL(10,7) NULL,
                gps_accuracy_meters DECIMAL(10,2) NULL,
                location_text      VARCHAR(255) NOT NULL DEFAULT '',
                confidence_score   DECIMAL(5,4) NULL,
                source             VARCHAR(60) NOT NULL DEFAULT 'android_face_app',
                remarks            VARCHAR(255) NOT NULL DEFAULT '',
                student_exists     TINYINT(1) NOT NULL DEFAULT 1,
                sync_status        VARCHAR(20) NOT NULL DEFAULT 'synced',
                payload_json       LONGTEXT,
                sync_token         VARCHAR(120) NOT NULL DEFAULT '',
                created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_attendance_event_key (event_key),
                KEY idx_face_attendance_student_date (student_id, attendance_date),
                KEY idx_face_attendance_device_time (device_id, attendance_time),
                KEY idx_face_attendance_date (attendance_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_daily_marks (
                id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
                student_id         VARCHAR(45) NOT NULL,
                student_name       VARCHAR(150) NOT NULL DEFAULT '',
                attendance_date    DATE NOT NULL,
                first_seen_at      DATETIME NOT NULL,
                last_seen_at       DATETIME NOT NULL,
                scan_count         INT NOT NULL DEFAULT 1,
                device_id          VARCHAR(100) NOT NULL DEFAULT '',
                device_name        VARCHAR(150) NOT NULL DEFAULT '',
                latitude           DECIMAL(10,7) NULL,
                longitude          DECIMAL(10,7) NULL,
                gps_accuracy_meters DECIMAL(10,2) NULL,
                location_text      VARCHAR(255) NOT NULL DEFAULT '',
                confidence_score   DECIMAL(5,4) NULL,
                student_exists     TINYINT(1) NOT NULL DEFAULT 1,
                latest_event_key   VARCHAR(128) NOT NULL DEFAULT '',
                payload_json       LONGTEXT,
                created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_attendance_daily (student_id, attendance_date),
                KEY idx_face_attendance_daily_date (attendance_date),
                KEY idx_face_attendance_daily_device (device_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_users (
                id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
                student_id          VARCHAR(45) NOT NULL,
                student_name        VARCHAR(150) NOT NULL DEFAULT '',
                face_embeddings      LONGTEXT NOT NULL,
                embedding_length     INT NOT NULL DEFAULT 0,
                face_hash            VARCHAR(128) NOT NULL DEFAULT '',
                source_device_id     VARCHAR(100) NOT NULL DEFAULT '',
                source_device_name   VARCHAR(150) NOT NULL DEFAULT '',
                sync_token           VARCHAR(120) NOT NULL DEFAULT '',
                payload_json         LONGTEXT,
                first_synced_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                last_synced_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_attendance_user_student (student_id),
                KEY idx_face_attendance_user_name (student_name),
                KEY idx_face_attendance_user_hash (face_hash)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_posting_batches (
                id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
                batch_type          VARCHAR(40) NOT NULL,
                date_from           DATE NULL,
                date_to             DATE NULL,
                status              VARCHAR(30) NOT NULL DEFAULT 'draft',
                row_count           INT NOT NULL DEFAULT 0,
                ready_count         INT NOT NULL DEFAULT 0,
                review_count        INT NOT NULL DEFAULT 0,
                total_payable_hours DECIMAL(10,2) NOT NULL DEFAULT 0,
                total_amount        DECIMAL(12,2) NOT NULL DEFAULT 0,
                notes               VARCHAR(500) NOT NULL DEFAULT '',
                summary_json        LONGTEXT,
                rows_json           LONGTEXT,
                created_by          VARCHAR(80) NOT NULL DEFAULT '',
                approved_by         VARCHAR(80) NOT NULL DEFAULT '',
                approved_at         DATETIME NULL,
                locked_at           DATETIME NULL,
                posted_at           DATETIME NULL,
                created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                KEY idx_face_posting_type_status (batch_type, status),
                KEY idx_face_posting_dates (date_from, date_to)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_audit_log (
                id            BIGINT AUTO_INCREMENT PRIMARY KEY,
                action        VARCHAR(80) NOT NULL,
                entity_type   VARCHAR(60) NOT NULL,
                entity_id     VARCHAR(160) NOT NULL DEFAULT '',
                changed_by    VARCHAR(80) NOT NULL DEFAULT '',
                before_json   LONGTEXT,
                after_json    LONGTEXT,
                details_json  LONGTEXT,
                changed_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                KEY idx_face_audit_entity (entity_type, entity_id),
                KEY idx_face_audit_action_time (action, changed_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_corrections (
                id                     BIGINT AUTO_INCREMENT PRIMARY KEY,
                event_key              VARCHAR(128) NOT NULL,
                student_id             VARCHAR(45) NOT NULL DEFAULT '',
                attendance_date        DATE NULL,
                original_json          LONGTEXT,
                corrected_in_time      VARCHAR(30) NOT NULL DEFAULT '',
                corrected_out_time     VARCHAR(30) NOT NULL DEFAULT '',
                corrected_status       VARCHAR(40) NOT NULL DEFAULT '',
                corrected_late_minutes INT NULL,
                reason                 VARCHAR(500) NOT NULL,
                changed_by             VARCHAR(80) NOT NULL DEFAULT '',
                changed_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                KEY idx_face_correction_event (event_key),
                KEY idx_face_correction_date (attendance_date, student_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_workflow (
                id              BIGINT AUTO_INCREMENT PRIMARY KEY,
                workflow_key    VARCHAR(140) NOT NULL,
                attendance_date DATE NOT NULL,
                student_id      VARCHAR(45) NOT NULL DEFAULT '',
                person_type     VARCHAR(30) NOT NULL DEFAULT '',
                stage           VARCHAR(30) NOT NULL DEFAULT 'raw_logs',
                notes           VARCHAR(500) NOT NULL DEFAULT '',
                changed_by      VARCHAR(80) NOT NULL DEFAULT '',
                reviewed_at     DATETIME NULL,
                approved_at     DATETIME NULL,
                payroll_locked_at DATETIME NULL,
                posted_at       DATETIME NULL,
                created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_workflow_key (workflow_key),
                KEY idx_face_workflow_date_stage (attendance_date, stage),
                KEY idx_face_workflow_person (student_id, attendance_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS face_attendance_payroll_rules (
                id                         BIGINT AUTO_INCREMENT PRIMARY KEY,
                rule_name                  VARCHAR(80) NOT NULL DEFAULT 'Default',
                person_type                VARCHAR(30) NOT NULL DEFAULT '',
                group_label                VARCHAR(120) NOT NULL DEFAULT '',
                shift_start                VARCHAR(8) NOT NULL DEFAULT '09:00',
                shift_end                  VARCHAR(8) NOT NULL DEFAULT '16:30',
                grace_minutes              INT NOT NULL DEFAULT 10,
                full_day_hours             DECIMAL(6,2) NOT NULL DEFAULT 7,
                half_day_hours             DECIMAL(6,2) NOT NULL DEFAULT 3.5,
                hourly_rate                DECIMAL(10,2) NOT NULL DEFAULT 0,
                overtime_enabled           TINYINT(1) NOT NULL DEFAULT 1,
                late_deduction_per_minute  DECIMAL(10,2) NOT NULL DEFAULT 0,
                missing_out_policy         VARCHAR(40) NOT NULL DEFAULT 'review',
                is_active                  TINYINT(1) NOT NULL DEFAULT 1,
                created_by                 VARCHAR(80) NOT NULL DEFAULT '',
                created_at                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                KEY idx_face_rules_active (is_active, person_type, group_label)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        conn.commit()
        _FACE_ATTENDANCE_TABLES_READY.add(tenant_key)
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()


def _upsert_device(cursor, device_id: str, device_name: str) -> None:
    cursor.execute(
        """
        INSERT INTO face_attendance_devices (device_id, device_name, last_seen_at, last_sync_ip, status)
        VALUES (%s, %s, NOW(), %s, 'active')
        ON DUPLICATE KEY UPDATE
            device_name = VALUES(device_name),
            last_seen_at = VALUES(last_seen_at),
            last_sync_ip = VALUES(last_sync_ip),
            status = 'active'
        """,
        (device_id, device_name, get_request_ip() or ""),
    )


def _resolve_device_key(device_id: str = "", device_name: str = "") -> str:
    legacy_device_id = str(device_id or "").strip()
    if legacy_device_id:
        return legacy_device_id
    normalized_name = re.sub(r"\s+", " ", str(device_name or "").strip()).casefold()
    identity = normalized_name or "android face device"
    return f"AUTO-{hashlib.sha256(identity.encode('utf-8')).hexdigest()[:24].upper()}"


@router.get("/status")
def face_attendance_status(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor()
        try:
            cursor.execute("SELECT COUNT(*) FROM face_attendance_records")
            records = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT COUNT(*) FROM face_attendance_daily_marks")
            daily_marks = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT COUNT(*) FROM face_attendance_devices")
            devices = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT COUNT(*) FROM face_attendance_users")
            users = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT MAX(attendance_time) FROM face_attendance_records")
            latest_record_time = cursor.fetchone()[0]
            cursor.execute("SELECT MAX(last_synced_at) FROM face_attendance_users")
            latest_user_sync = cursor.fetchone()[0]
        finally:
            cursor.close()
        return {
            "status": "success",
            "records": records,
            "daily_marks": daily_marks,
            "devices": devices,
            "users": users,
            "latest_record_time": latest_record_time.isoformat(sep=" ") if latest_record_time else None,
            "latest_user_sync": latest_user_sync.isoformat(sep=" ") if latest_user_sync else None,
        }
    finally:
        conn.close()


@router.post("/sync")
def sync_face_attendance(
    payload: FaceAttendanceSyncPayload,
    x_facial_attendance_token: Optional[str] = Header(default=None, alias="X-Facial-Attendance-Token"),
    x_branch_website_url: Optional[str] = Header(default=None, alias="X-Branch-Website-Url"),
):
    sync_token = _verify_sync_token(x_facial_attendance_token)
    _validate_branch_website_url(x_branch_website_url)

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_face_attendance_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        processed: list[dict[str, Any]] = []
        seen_record_keys: set[str] = set()
        records_saved = 0
        synced_device_keys: set[str] = set()

        person_ids = sorted({item.student_id.strip() for item in payload.records if item.student_id.strip()})
        person_lookup = _resolve_person_lookup(cursor, person_ids)

        for item in payload.records:
            student_id = item.student_id.strip()
            if not student_id:
                continue

            attendance_time = _normalize_datetime(item.attendance_time)
            attendance_date = attendance_time.date()
            device_key = _resolve_device_key(item.device_id, item.device_name)
            synced_device_keys.add(device_key)
            event_key = _resolve_event_key(item, device_key)
            if event_key in seen_record_keys:
                continue
            seen_record_keys.add(event_key)

            person_info = person_lookup.get(student_id) or _unknown_person(student_id, item.student_name)
            student_name = (item.student_name or "").strip() or person_info.get("person_name") or ""
            student_exists = 1 if person_info.get("person_type") != "unknown" else 0
            item_payload = _model_dump(item)
            item_payload.update({
                "person_id": student_id,
                "person_name": student_name,
                "person_type": person_info.get("person_type") or "unknown",
                "group_label": person_info.get("group_label") or "",
                "department": person_info.get("department") or "",
                "designation": person_info.get("designation") or "",
                "course": person_info.get("course") or "",
                "section": person_info.get("section") or "",
                "device_id": device_key,
            })
            payload_json = _safe_json(item_payload)

            _upsert_device(cursor, device_key, item.device_name.strip())
            cursor.execute(
                """
                INSERT INTO face_attendance_records (
                    event_key, student_id, student_name, attendance_time, attendance_date,
                    device_id, device_name, latitude, longitude, gps_accuracy_meters,
                    location_text, confidence_score, source, remarks, student_exists,
                    sync_status, payload_json, sync_token
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    'synced', %s, %s
                )
                ON DUPLICATE KEY UPDATE event_key = event_key
                """,
                (
                    event_key,
                    student_id,
                    student_name,
                    attendance_time,
                    attendance_date,
                    device_key,
                    item.device_name.strip(),
                    _decimal_or_none(item.latitude),
                    _decimal_or_none(item.longitude),
                    _decimal_or_none(item.gps_accuracy_meters, scale=2),
                    item.location_text.strip(),
                    _decimal_or_none(item.confidence_score, scale=4),
                    item.source.strip() or "android_face_app",
                    item.remarks.strip(),
                    student_exists,
                    payload_json,
                    sync_token,
                ),
            )

            # Only a newly inserted immutable event contributes to daily totals.
            if cursor.rowcount == 1:
                cursor.execute(
                    """
                    INSERT INTO face_attendance_daily_marks (
                        student_id, student_name, attendance_date, first_seen_at, last_seen_at,
                        scan_count, device_id, device_name, latitude, longitude,
                        gps_accuracy_meters, location_text, confidence_score, student_exists,
                        latest_event_key, payload_json
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        1, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s
                    )
                    ON DUPLICATE KEY UPDATE
                        student_name = VALUES(student_name),
                        first_seen_at = LEAST(first_seen_at, VALUES(first_seen_at)),
                        last_seen_at = GREATEST(last_seen_at, VALUES(last_seen_at)),
                        scan_count = scan_count + 1,
                        device_id = VALUES(device_id),
                        device_name = VALUES(device_name),
                        latitude = VALUES(latitude),
                        longitude = VALUES(longitude),
                        gps_accuracy_meters = VALUES(gps_accuracy_meters),
                        location_text = VALUES(location_text),
                        confidence_score = VALUES(confidence_score),
                        student_exists = VALUES(student_exists),
                        latest_event_key = VALUES(latest_event_key),
                        payload_json = VALUES(payload_json)
                    """,
                    (
                        student_id,
                        student_name,
                        attendance_date,
                        attendance_time,
                        attendance_time,
                        device_key,
                        item.device_name.strip(),
                        _decimal_or_none(item.latitude),
                        _decimal_or_none(item.longitude),
                        _decimal_or_none(item.gps_accuracy_meters, scale=2),
                        item.location_text.strip(),
                        _decimal_or_none(item.confidence_score, scale=4),
                        student_exists,
                        event_key,
                        payload_json,
                    ),
                )

            processed.append(
                {
                    "event_key": event_key,
                    "student_id": student_id,
                    "student_name": student_name,
                    "attendance_time": attendance_time.isoformat(sep=" "),
                    "attendance_date": attendance_date.isoformat(),
                    "device_id": device_key,
                    "device_name": item.device_name.strip(),
                    "student_exists": bool(student_exists),
                    "person_id": student_id,
                    "person_name": student_name,
                    "person_type": person_info.get("person_type") or "unknown",
                    "group_label": person_info.get("group_label") or "",
                }
            )
            records_saved += 1

        seen_user_ids: set[str] = set()
        users_saved = 0
        for item in payload.users:
            student_id = item.id.strip()
            if not student_id or student_id in seen_user_ids:
                continue
            seen_user_ids.add(student_id)

            person_info = _resolve_person_lookup(cursor, [student_id]).get(student_id) or _unknown_person(student_id, item.name)
            student_name = (item.name or "").strip() or person_info.get("person_name") or student_id
            embeddings, embeddings_json = _normalize_embeddings(item.face_embeddings)
            face_hash = _resolve_face_hash(embeddings_json)
            user_payload = _model_dump(item)
            source_device_name = item.source_device_name.strip()
            source_device_id = (
                _resolve_device_key(item.source_device_id, source_device_name)
                if item.source_device_id.strip() or source_device_name
                else ""
            )
            if source_device_id:
                _upsert_device(cursor, source_device_id, source_device_name)
                synced_device_keys.add(source_device_id)
                user_payload["source_device_id"] = source_device_id
            cursor.execute(
                """
                INSERT INTO face_attendance_users (
                    student_id, student_name, face_embeddings, embedding_length, face_hash,
                    source_device_id, source_device_name, sync_token, payload_json,
                    first_synced_at, last_synced_at
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    NOW(), NOW()
                )
                ON DUPLICATE KEY UPDATE
                    student_name = VALUES(student_name),
                    face_embeddings = VALUES(face_embeddings),
                    embedding_length = VALUES(embedding_length),
                    face_hash = VALUES(face_hash),
                    source_device_id = VALUES(source_device_id),
                    source_device_name = VALUES(source_device_name),
                    sync_token = VALUES(sync_token),
                    payload_json = VALUES(payload_json),
                    last_synced_at = NOW()
                """,
                (
                    student_id,
                    student_name,
                    embeddings_json,
                    len(embeddings),
                    face_hash,
                    source_device_id,
                    source_device_name,
                    sync_token,
                    _safe_json(user_payload),
                ),
            )
            users_saved += 1

        all_users = _get_all_face_users(cursor)
        audit_device_key = ",".join(sorted(synced_device_keys))[:100] or "token-authenticated-device"
        if records_saved:
            _audit(
                cursor,
                "face_logs_synced",
                "sync",
                audit_device_key,
                None,
                details={"records_saved": records_saved, "device_keys": sorted(synced_device_keys)},
            )
        if users_saved:
            _audit(
                cursor,
                "face_registry_synced",
                "face_registry",
                audit_device_key,
                None,
                details={"users_saved": users_saved, "device_keys": sorted(synced_device_keys)},
            )
        conn.commit()
        return {
            "status": "success",
            "message": "Sync complete.",
            "received": records_saved,
            "users_received": users_saved,
            "all_users": all_users,
            "processed": processed,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/records")
def list_face_attendance_records(
    attendance_date: Optional[date] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    time_from: Optional[str] = Query(default=None),
    time_to: Optional[str] = Query(default=None),
    student_id: Optional[str] = Query(default=None),
    device_id: Optional[str] = Query(default=None),
    person_type: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=1000),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []

        if attendance_date:
            clauses.append("r.attendance_date = %s")
            params.append(attendance_date.isoformat())
        else:
            if date_from:
                clauses.append("r.attendance_date >= %s")
                params.append(date_from.isoformat())
            if date_to:
                clauses.append("r.attendance_date <= %s")
                params.append(date_to.isoformat())
        if time_from and re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", time_from.strip()):
            clauses.append("TIME(r.attendance_time) >= %s")
            params.append(time_from.strip())
        if time_to and re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", time_to.strip()):
            clauses.append("TIME(r.attendance_time) <= %s")
            params.append(time_to.strip())
        if student_id:
            clauses.append("r.student_id = %s")
            params.append(student_id.strip())
        if device_id:
            clauses.append("r.device_id = %s")
            params.append(device_id.strip())

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        fetch_limit = limit
        requested_person_type = str(person_type or "").strip().lower()
        if requested_person_type in {"student", "teacher", "staff", "unknown"}:
            fetch_limit = min(1000, max(limit * 3, limit))

        cursor.execute(
            f"""
            SELECT
                r.id, r.event_key, r.student_id, r.student_name, r.attendance_time, r.attendance_date,
                r.device_id, r.device_name, r.latitude, r.longitude, r.gps_accuracy_meters,
                r.location_text, r.confidence_score, r.source, r.remarks, r.student_exists,
                r.sync_status, r.created_at, r.updated_at,
                d.first_seen_at, d.last_seen_at, d.scan_count AS daily_scan_count
            FROM face_attendance_records r
            LEFT JOIN face_attendance_daily_marks d
                ON d.student_id = r.student_id AND d.attendance_date = r.attendance_date
            {where_sql}
            ORDER BY r.attendance_time DESC, r.id DESC
            LIMIT %s
            """,
            (*params, fetch_limit),
        )
        rows = _enrich_attendance_rows(cursor, cursor.fetchall())
        if requested_person_type in {"student", "teacher", "staff", "unknown"}:
            rows = [row for row in rows if row.get("person_type") == requested_person_type][:limit]
        return {"status": "success", "records": rows}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/devices")
def list_face_attendance_devices(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        devices = _get_face_devices(cursor)
        return {"status": "success", "devices": devices}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/users")
def list_face_attendance_users(
    include_embeddings: bool = Query(default=False),
    limit: int = Query(default=500, ge=1, le=5000),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        users = _get_all_face_users(cursor)[:limit]
        if not include_embeddings:
            for user in users:
                user.pop("face_embeddings", None)
        return {"status": "success", "users": users}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.delete("/users/{student_id}")
def delete_face_attendance_user(
    student_id: str,
    user: dict = Depends(require_roles("admin")),
):
    person_id = str(student_id or "").strip()
    if not person_id:
        raise HTTPException(status_code=400, detail="Person ID is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    cursor = None
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT student_id, student_name, embedding_length, face_hash,
                   source_device_id, source_device_name, last_synced_at
            FROM face_attendance_users
            WHERE student_id=%s
            LIMIT 1
            """,
            (person_id,),
        )
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Registered face not found")

        audit_before = {
            "student_id": existing.get("student_id") or person_id,
            "student_name": existing.get("student_name") or "",
            "embedding_length": int(existing.get("embedding_length") or 0),
            "face_hash": existing.get("face_hash") or "",
            "source_device_id": existing.get("source_device_id") or "",
            "source_device_name": existing.get("source_device_name") or "",
            "last_synced_at": (
                existing.get("last_synced_at").isoformat(sep=" ")
                if existing.get("last_synced_at")
                else None
            ),
        }
        cursor.execute("DELETE FROM face_attendance_users WHERE student_id=%s", (person_id,))
        _audit(
            cursor,
            "face_registry_removed",
            "face_registry",
            person_id,
            user,
            before=audit_before,
            details={
                "attendance_history_retained": True,
                "face_template_removed_from_server": True,
            },
        )
        conn.commit()
        return {
            "status": "success",
            "message": f"Registered face removed for {existing.get('student_name') or person_id}.",
            "removed_user": {
                "id": person_id,
                "name": existing.get("student_name") or "",
            },
            "attendance_history_retained": True,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            if cursor:
                cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/users/duplicates")
def list_face_registry_duplicates(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT face_hash, COUNT(*) AS duplicate_count
            FROM face_attendance_users
            WHERE face_hash <> ''
            GROUP BY face_hash
            HAVING COUNT(*) > 1
            ORDER BY duplicate_count DESC
            """
        )
        hashes = [row.get("face_hash") for row in cursor.fetchall() if row.get("face_hash")]
        groups = []
        for face_hash in hashes:
            cursor.execute(
                """
                SELECT student_id, student_name, source_device_id, source_device_name, embedding_length,
                       first_synced_at, last_synced_at, face_hash
                FROM face_attendance_users
                WHERE face_hash=%s
                ORDER BY last_synced_at DESC
                """,
                (face_hash,),
            )
            raw_rows = cursor.fetchall()
            person_lookup = _resolve_person_lookup(cursor, [str(row.get("student_id") or "").strip() for row in raw_rows])
            rows = []
            for row in raw_rows:
                person_id = str(row.get("student_id") or "").strip()
                person = person_lookup.get(person_id) or _unknown_person(person_id, row.get("student_name") or "")
                rows.append({
                    "id": person_id,
                    "name": row.get("student_name") or person_id,
                    "person_id": person_id,
                    "person_name": person.get("person_name") or row.get("student_name") or person_id,
                    "person_type": person.get("person_type") or "unknown",
                    "group_label": person.get("group_label") or "",
                    "source_device_id": row.get("source_device_id") or "",
                    "source_device_name": row.get("source_device_name") or "",
                    "embedding_length": int(row.get("embedding_length") or 0),
                    "face_hash": row.get("face_hash") or "",
                    "first_synced_at": row.get("first_synced_at").isoformat(sep=" ") if row.get("first_synced_at") else None,
                    "last_synced_at": row.get("last_synced_at").isoformat(sep=" ") if row.get("last_synced_at") else None,
                })
            groups.append({"face_hash": face_hash, "duplicate_count": len(rows), "users": rows})
        return {"status": "success", "duplicate_groups": groups, "duplicate_count": len(groups)}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/payroll-rules")
def list_face_attendance_payroll_rules(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, rule_name, person_type, group_label, shift_start, shift_end, grace_minutes,
                   full_day_hours, half_day_hours, hourly_rate, overtime_enabled,
                   late_deduction_per_minute, missing_out_policy, is_active, created_by, created_at, updated_at
            FROM face_attendance_payroll_rules
            ORDER BY is_active DESC, person_type ASC, group_label ASC, id DESC
            """
        )
        rules = cursor.fetchall()
        if not rules:
            rules = [{
                "id": 0,
                "rule_name": "Default",
                "person_type": "",
                "group_label": "",
                "shift_start": "09:00",
                "shift_end": "16:30",
                "grace_minutes": 10,
                "full_day_hours": 7,
                "half_day_hours": 3.5,
                "hourly_rate": 0,
                "overtime_enabled": True,
                "late_deduction_per_minute": 0,
                "missing_out_policy": "review",
                "is_active": True,
            }]
        return {"status": "success", "rules": rules}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.post("/payroll-rules")
def save_face_attendance_payroll_rule(payload: FaceAttendanceRulePayload, user: dict = Depends(require_roles("admin"))):
    if not re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", payload.shift_start.strip()):
        raise HTTPException(status_code=400, detail="Shift start must be HH:MM")
    if not re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", payload.shift_end.strip()):
        raise HTTPException(status_code=400, detail="Shift end must be HH:MM")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        row = _model_dump(payload)
        cursor.execute(
            """
            INSERT INTO face_attendance_payroll_rules
                (rule_name, person_type, group_label, shift_start, shift_end, grace_minutes,
                 full_day_hours, half_day_hours, hourly_rate, overtime_enabled,
                 late_deduction_per_minute, missing_out_policy, is_active, created_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.rule_name.strip() or "Default",
                payload.person_type.strip().lower(),
                payload.group_label.strip(),
                payload.shift_start.strip()[:5],
                payload.shift_end.strip()[:5],
                payload.grace_minutes,
                payload.full_day_hours,
                payload.half_day_hours,
                payload.hourly_rate,
                1 if payload.overtime_enabled else 0,
                payload.late_deduction_per_minute,
                payload.missing_out_policy.strip() or "review",
                1 if payload.is_active else 0,
                _actor(user),
            ),
        )
        rule_id = cursor.lastrowid
        _audit(cursor, "payroll_rule_saved", "payroll_rule", str(rule_id), user, after=row)
        conn.commit()
        return {"status": "success", "message": "Shift/payroll rule saved.", "rule_id": rule_id}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/posting-batches")
def list_face_attendance_posting_batches(
    batch_type: Optional[str] = Query(default=None),
    limit: int = Query(default=30, ge=1, le=200),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []
        if batch_type:
            clauses.append("batch_type = %s")
            params.append(batch_type.strip())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cursor.execute(
            f"""
            SELECT id, batch_type, date_from, date_to, status, row_count, ready_count, review_count,
                   total_payable_hours, total_amount, notes, created_by, approved_by,
                   approved_at, locked_at, posted_at, created_at, updated_at
            FROM face_attendance_posting_batches
            {where_sql}
            ORDER BY id DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        return {"status": "success", "batches": cursor.fetchall()}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.post("/posting-batches")
def create_face_attendance_posting_batch(
    payload: FaceAttendancePostingBatchPayload,
    user: dict = Depends(require_roles("admin")),
):
    allowed_types = {"faculty_attendance", "student_attendance", "payroll", "exceptions", "daily_inout"}
    batch_type = payload.batch_type.strip().lower()
    if batch_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Unsupported batch type. Allowed: {', '.join(sorted(allowed_types))}")
    allowed_statuses = {"draft", "review", "approved", "locked", "posted"}
    status = payload.status.strip().lower() or "draft"
    if status not in allowed_statuses:
        raise HTTPException(status_code=400, detail=f"Unsupported status. Allowed: {', '.join(sorted(allowed_statuses))}")

    summary = payload.summary or {}
    row_count = int(summary.get("row_count") or len(payload.rows or []))
    ready_count = int(summary.get("ready_count") or 0)
    review_count = int(summary.get("review_count") or 0)
    total_payable_hours = Decimal(str(summary.get("total_payable_hours") or 0)).quantize(Decimal("0.01"))
    total_amount = Decimal(str(summary.get("total_amount") or 0)).quantize(Decimal("0.01"))

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        now_value = datetime.now().replace(microsecond=0)
        cursor.execute(
            """
            INSERT INTO face_attendance_posting_batches
                (batch_type, date_from, date_to, status, row_count, ready_count, review_count,
                 total_payable_hours, total_amount, notes, summary_json, rows_json, created_by,
                 approved_by, approved_at, locked_at, posted_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s)
            """,
            (
                batch_type,
                payload.date_from.isoformat() if payload.date_from else None,
                payload.date_to.isoformat() if payload.date_to else None,
                status,
                row_count,
                ready_count,
                review_count,
                total_payable_hours,
                total_amount,
                payload.notes.strip(),
                _safe_json(summary),
                _safe_json(payload.rows or []),
                user.get("username") or "",
                (user.get("username") or "") if status in {"approved", "locked", "posted"} else "",
                now_value if status in {"approved", "locked", "posted"} else None,
                now_value if status in {"locked", "posted"} else None,
                now_value if status == "posted" else None,
            ),
        )
        batch_id = cursor.lastrowid
        _audit(
            cursor,
            "posting_batch_created",
            "posting_batch",
            str(batch_id),
            user,
            after={"batch_type": batch_type, "status": status, "row_count": row_count},
            details={"date_from": payload.date_from, "date_to": payload.date_to},
        )
        conn.commit()
        return {"status": "success", "message": "Posting batch saved.", "batch_id": batch_id}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.put("/posting-batches/{batch_id}/status")
def update_face_attendance_posting_batch_status(
    batch_id: int,
    payload: FaceAttendancePostingStatusPayload,
    user: dict = Depends(require_roles("admin")),
):
    allowed_statuses = {"draft", "review", "approved", "locked", "posted"}
    status = payload.status.strip().lower()
    if status not in allowed_statuses:
        raise HTTPException(status_code=400, detail=f"Unsupported status. Allowed: {', '.join(sorted(allowed_statuses))}")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id, status, notes FROM face_attendance_posting_batches WHERE id=%s LIMIT 1", (batch_id,))
        before_row = cursor.fetchone()
        if not before_row:
            raise HTTPException(status_code=404, detail="Posting batch not found")
        now_value = datetime.now().replace(microsecond=0)
        cursor.execute(
            """
            UPDATE face_attendance_posting_batches
            SET status=%s,
                notes=%s,
                approved_by=CASE WHEN %s IN ('approved','locked','posted') THEN %s ELSE approved_by END,
                approved_at=CASE WHEN %s IN ('approved','locked','posted') AND approved_at IS NULL THEN %s ELSE approved_at END,
                locked_at=CASE WHEN %s IN ('locked','posted') AND locked_at IS NULL THEN %s ELSE locked_at END,
                posted_at=CASE WHEN %s = 'posted' AND posted_at IS NULL THEN %s ELSE posted_at END
            WHERE id=%s
            """,
            (
                status,
                payload.notes.strip(),
                status,
                user.get("username") or "",
                status,
                now_value,
                status,
                now_value,
                status,
                now_value,
                batch_id,
            ),
        )
        _audit(
            cursor,
            "posting_batch_status_changed",
            "posting_batch",
            str(batch_id),
            user,
            before=before_row,
            after={"status": status, "notes": payload.notes.strip()},
        )
        conn.commit()
        return {"status": "success", "message": f"Posting batch marked {status}."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/audit")
def list_face_attendance_audit(
    entity_type: Optional[str] = Query(default=None),
    entity_id: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []
        if entity_type:
            clauses.append("entity_type=%s")
            params.append(entity_type.strip())
        if entity_id:
            clauses.append("entity_id=%s")
            params.append(entity_id.strip())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cursor.execute(
            f"""
            SELECT id, action, entity_type, entity_id, changed_by, before_json, after_json, details_json, changed_at
            FROM face_attendance_audit_log
            {where_sql}
            ORDER BY changed_at DESC, id DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        return {"status": "success", "audit": cursor.fetchall()}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.post("/records/{event_key}/correction")
def create_face_attendance_correction(
    event_key: str,
    payload: FaceAttendanceCorrectionPayload,
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, event_key, student_id, student_name, attendance_time, attendance_date,
                   device_id, device_name, confidence_score, remarks, sync_status
            FROM face_attendance_records
            WHERE event_key=%s
            LIMIT 1
            """,
            (event_key,),
        )
        original = cursor.fetchone()
        if not original:
            raise HTTPException(status_code=404, detail="Face attendance event not found")
        cursor.execute(
            """
            INSERT INTO face_attendance_corrections
                (event_key, student_id, attendance_date, original_json, corrected_in_time,
                 corrected_out_time, corrected_status, corrected_late_minutes, reason, changed_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                event_key,
                original.get("student_id") or "",
                original.get("attendance_date"),
                _safe_json(original),
                payload.corrected_in_time.strip(),
                payload.corrected_out_time.strip(),
                payload.corrected_status.strip(),
                payload.corrected_late_minutes,
                payload.reason.strip(),
                _actor(user),
            ),
        )
        correction_id = cursor.lastrowid
        after = _model_dump(payload)
        _audit(cursor, "attendance_corrected", "attendance_event", event_key, user, before=original, after=after, details={"correction_id": correction_id})
        conn.commit()
        return {"status": "success", "message": "Correction saved with audit trail.", "correction_id": correction_id}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/corrections")
def list_face_attendance_corrections(
    attendance_date: Optional[date] = Query(default=None),
    student_id: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []
        if attendance_date:
            clauses.append("attendance_date=%s")
            params.append(attendance_date.isoformat())
        if student_id:
            clauses.append("student_id=%s")
            params.append(student_id.strip())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cursor.execute(
            f"""
            SELECT id, event_key, student_id, attendance_date, corrected_in_time, corrected_out_time,
                   corrected_status, corrected_late_minutes, reason, changed_by, changed_at
            FROM face_attendance_corrections
            {where_sql}
            ORDER BY changed_at DESC, id DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        return {"status": "success", "corrections": cursor.fetchall()}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


def _workflow_key(attendance_date: date, student_id: str, person_type: str) -> str:
    person = str(student_id or "").strip() or "ALL"
    return f"{attendance_date.isoformat()}|{person_type or 'all'}|{person}"


@router.get("/workflow")
def list_face_attendance_workflow(
    attendance_date: Optional[date] = Query(default=None),
    stage: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []
        if attendance_date:
            clauses.append("attendance_date=%s")
            params.append(attendance_date.isoformat())
        if stage:
            clauses.append("stage=%s")
            params.append(stage.strip())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cursor.execute(
            f"""
            SELECT id, workflow_key, attendance_date, student_id, person_type, stage, notes, changed_by,
                   reviewed_at, approved_at, payroll_locked_at, posted_at, created_at, updated_at
            FROM face_attendance_workflow
            {where_sql}
            ORDER BY updated_at DESC, id DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        return {"status": "success", "stages": WORKFLOW_LABELS, "workflow": cursor.fetchall()}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.post("/workflow")
def save_face_attendance_workflow(
    payload: FaceAttendanceWorkflowPayload,
    user: dict = Depends(require_roles("admin")),
):
    stage = payload.stage.strip().lower()
    if stage not in WORKFLOW_STAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported stage. Allowed: {', '.join(sorted(WORKFLOW_STAGES))}")
    key = _workflow_key(payload.attendance_date, payload.student_id, payload.person_type)
    now_value = datetime.now().replace(microsecond=0)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM face_attendance_workflow WHERE workflow_key=%s LIMIT 1", (key,))
        before = cursor.fetchone()
        cursor.execute(
            """
            INSERT INTO face_attendance_workflow
                (workflow_key, attendance_date, student_id, person_type, stage, notes, changed_by,
                 reviewed_at, approved_at, payroll_locked_at, posted_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s,
                    CASE WHEN %s IN ('reviewed','approved','payroll_locked','posted') THEN %s ELSE NULL END,
                    CASE WHEN %s IN ('approved','payroll_locked','posted') THEN %s ELSE NULL END,
                    CASE WHEN %s IN ('payroll_locked','posted') THEN %s ELSE NULL END,
                    CASE WHEN %s='posted' THEN %s ELSE NULL END)
            ON DUPLICATE KEY UPDATE
                stage=VALUES(stage),
                notes=VALUES(notes),
                changed_by=VALUES(changed_by),
                reviewed_at=CASE WHEN VALUES(stage) IN ('reviewed','approved','payroll_locked','posted') AND reviewed_at IS NULL THEN VALUES(reviewed_at) ELSE reviewed_at END,
                approved_at=CASE WHEN VALUES(stage) IN ('approved','payroll_locked','posted') AND approved_at IS NULL THEN VALUES(approved_at) ELSE approved_at END,
                payroll_locked_at=CASE WHEN VALUES(stage) IN ('payroll_locked','posted') AND payroll_locked_at IS NULL THEN VALUES(payroll_locked_at) ELSE payroll_locked_at END,
                posted_at=CASE WHEN VALUES(stage)='posted' AND posted_at IS NULL THEN VALUES(posted_at) ELSE posted_at END
            """,
            (
                key,
                payload.attendance_date.isoformat(),
                payload.student_id.strip(),
                payload.person_type.strip().lower(),
                stage,
                payload.notes.strip(),
                _actor(user),
                stage,
                now_value,
                stage,
                now_value,
                stage,
                now_value,
                stage,
                now_value,
            ),
        )
        _audit(cursor, "workflow_stage_changed", "attendance_workflow", key, user, before=before or {}, after={"stage": stage, "notes": payload.notes})
        conn.commit()
        return {"status": "success", "message": f"Attendance moved to {WORKFLOW_LABELS[stage]}.", "workflow_key": key}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/conflicts")
def list_face_attendance_conflicts(
    attendance_date: Optional[date] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    limit: int = Query(default=500, ge=1, le=1000),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clauses = []
        params: list[Any] = []
        if attendance_date:
            clauses.append("attendance_date=%s")
            params.append(attendance_date.isoformat())
        else:
            if date_from:
                clauses.append("attendance_date >= %s")
                params.append(date_from.isoformat())
            if date_to:
                clauses.append("attendance_date <= %s")
                params.append(date_to.isoformat())
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cursor.execute(
            f"""
            SELECT id, event_key, student_id, student_name, attendance_time, attendance_date,
                   device_id, device_name, confidence_score, latitude, longitude, sync_status, remarks
            FROM face_attendance_records
            {where_sql}
            ORDER BY attendance_time DESC, id DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        rows = _enrich_attendance_rows(cursor, cursor.fetchall())
        grouped: dict[str, list[dict[str, Any]]] = {}
        for row in rows:
            key = f"{row.get('attendance_date')}|{row.get('student_id')}"
            grouped.setdefault(key, []).append(row)
        conflicts: list[dict[str, Any]] = []
        for items in grouped.values():
            sorted_items = sorted(items, key=lambda row: str(row.get("attendance_time") or ""))
            first = sorted_items[0]
            scan_count = len(sorted_items)
            if first.get("person_type") == "unknown":
                conflicts.append({"severity": "High", "type": "Student/Faculty ID Mismatch", "message": "ERP cannot resolve this scanned ID.", "row": first})
            if scan_count == 1:
                conflicts.append({"severity": "High", "type": "Missing Out-Time", "message": "Only one scan found for the day.", "row": first})
            if scan_count > 2:
                conflicts.append({"severity": "Medium", "type": "Duplicate In/Out", "message": f"{scan_count} scans found. Review first/last pairing.", "row": first})
            for row in sorted_items:
                if row.get("confidence_score") is not None and float(row.get("confidence_score") or 0) < 0.60:
                    conflicts.append({"severity": "Medium", "type": "Low Confidence Scan", "message": "Face confidence below 60%.", "row": row})

        cursor.execute(
            """
            SELECT c.event_key, c.student_id, c.attendance_date, c.corrected_status, c.reason, r.event_key AS scan_event
            FROM face_attendance_corrections c
            LEFT JOIN face_attendance_records r ON r.event_key = c.event_key
            WHERE LOWER(c.corrected_status) IN ('absent','on leave','leave') AND r.event_key IS NOT NULL
            ORDER BY c.changed_at DESC
            LIMIT 200
            """
        )
        for row in cursor.fetchall():
            conflicts.append({"severity": "High", "type": "Face Scan Exists But Marked Absent", "message": row.get("reason") or "Correction conflicts with raw scan.", "row": row})

        try:
            cursor.execute(
                """
                SELECT b.FacultyID, b.OnDate, MIN(b.OnTime) AS first_punch, MAX(b.OnTime) AS last_punch
                FROM biofacultyattendance b
                LEFT JOIN face_attendance_records r ON r.student_id = b.FacultyID AND r.attendance_date = b.OnDate
                WHERE r.event_key IS NULL
                GROUP BY b.FacultyID, b.OnDate
                ORDER BY b.OnDate DESC
                LIMIT 200
                """
            )
            for row in cursor.fetchall():
                conflicts.append({"severity": "Medium", "type": "Biometric Present But No Face Scan", "message": "Faculty biometric punch exists without Android face scan.", "row": row})
        except Exception:
            pass
        return {"status": "success", "conflicts": conflicts[:limit]}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/devices/health")
def list_face_attendance_device_health(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        devices = _get_face_devices(cursor)
        now_value = datetime.now()
        name_counts: dict[str, int] = {}
        for device in devices:
            name_counts[device.get("device_name") or device.get("device_id") or ""] = name_counts.get(device.get("device_name") or device.get("device_id") or "", 0) + 1
        for device in devices:
            device_id = device.get("device_id") or ""
            cursor.execute(
                """
                SELECT
                    SUM(CASE WHEN sync_status='pending' THEN 1 ELSE 0 END) AS pending_logs,
                    SUM(CASE WHEN sync_status NOT IN ('synced','pending') THEN 1 ELSE 0 END) AS failed_logs,
                    COUNT(*) AS total_logs
                FROM face_attendance_records
                WHERE device_id=%s
                """,
                (device_id,),
            )
            counts = cursor.fetchone() or {}
            last_seen = datetime.fromisoformat(device["last_seen_at"]) if device.get("last_seen_at") else None
            hours_since = round((now_value - last_seen).total_seconds() / 3600, 1) if last_seen else None
            health = "Healthy"
            if not last_seen or (hours_since is not None and hours_since > 24):
                health = "Stale"
            if int(counts.get("failed_logs") or 0) > 0:
                health = "Failed Logs"
            if name_counts.get(device.get("device_name") or device.get("device_id") or "", 0) > 1:
                health = "Duplicate Device Name"
            device.update(
                {
                    "pending_logs": int(counts.get("pending_logs") or 0),
                    "failed_logs": int(counts.get("failed_logs") or 0),
                    "total_logs": int(counts.get("total_logs") or 0),
                    "hours_since_seen": hours_since,
                    "battery_level": "",
                    "network_type": "",
                    "health_status": health,
                    "is_duplicate_device_name": name_counts.get(device.get("device_name") or device.get("device_id") or "", 0) > 1,
                }
            )
        return {"status": "success", "devices": devices}
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()


@router.get("/sync-settings")
def get_face_attendance_sync_settings(
    request: Request,
    user: dict = Depends(require_roles("admin")),
):
    return {"status": "success", "settings": _sync_settings_public(request)}


@router.post("/sync-settings/token")
def save_face_attendance_sync_token(
    payload: FaceSyncTokenPayload,
    request: Request,
    user: dict = Depends(require_roles("admin")),
):
    token = secrets.token_urlsafe(32) if payload.generate else (payload.token or "").strip()
    if len(token) < 24:
        raise HTTPException(status_code=400, detail="Token must be at least 24 characters")

    token_hash = _token_fingerprint(token)
    _save_sync_token_hash(token_hash)
    settings = _sync_settings_public(request)
    settings["token_fingerprint"] = token_hash
    settings["has_token"] = True
    conn = database.get_db_connection()
    if conn:
        try:
            ensure_face_attendance_tables(conn)
            cursor = conn.cursor(dictionary=True)
            _audit(cursor, "sync_token_changed", "sync_settings", "token", user, after={"token_fingerprint": token_hash})
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
        finally:
            try:
                cursor.close()
            except Exception:
                pass
            conn.close()
    return {
        "status": "success",
        "message": "Face attendance sync token saved for this branch.",
        "token": token,
        "settings": settings,
    }


@router.get("/sync-bootstrap")
def get_face_attendance_sync_bootstrap(
    device_id: Optional[str] = Query(default=None),
    include_embeddings: bool = Query(default=True),
    x_facial_attendance_token: Optional[str] = Header(default=None, alias="X-Facial-Attendance-Token"),
    x_branch_website_url: Optional[str] = Header(default=None, alias="X-Branch-Website-Url"),
):
    _verify_sync_token(x_facial_attendance_token)
    _validate_branch_website_url(x_branch_website_url)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_face_attendance_tables(conn)
        cursor = conn.cursor(dictionary=True)
        devices = _get_face_devices(cursor)
        users = _get_all_face_users(cursor)
        if not include_embeddings:
            for user in users:
                user.pop("face_embeddings", None)

        recent_records_query = """
            SELECT
                event_key, student_id, student_name, attendance_time, attendance_date,
                device_id, device_name, confidence_score, location_text, student_exists
            FROM face_attendance_records
        """
        params: list[Any] = []
        if device_id:
            recent_records_query += " WHERE device_id = %s"
            params.append(device_id.strip())
        recent_records_query += " ORDER BY attendance_time DESC, id DESC LIMIT 50"
        cursor.execute(recent_records_query, tuple(params))
        recent_records = cursor.fetchall()

        return {
            "status": "success",
            "requested_device_id": (device_id or "").strip(),
            "device_count": len(devices),
            "user_count": len(users),
            "devices": devices,
            "users": users,
            "recent_records": recent_records,
        }
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        conn.close()
