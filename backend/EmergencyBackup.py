from __future__ import annotations

import base64
import hashlib
import json
import os
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


PROJECT_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = PROJECT_ROOT / "backend"
EMERGENCY_BACKUP_DIR = PROJECT_ROOT / "backups" / "company-emergency"
EMERGENCY_KEY_PATH = BACKEND_ROOT / ".company_emergency_backup_key"
MAGIC = b"ERP_AES_GCM_BACKUP_V1\n"
AAD = b"AI-School-ERP-company-emergency-backup-v1"


def _utc_stamp() -> str:
    return datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")


def _safe_segment(value: str, fallback: str = "backup") -> str:
    clean = "".join(ch if ch.isalnum() or ch in {"-", "_"} else "-" for ch in str(value or ""))
    clean = clean.strip("-_")
    return clean[:120] or fallback


def get_or_create_emergency_key() -> bytes:
    if EMERGENCY_KEY_PATH.exists():
        raw = EMERGENCY_KEY_PATH.read_text(encoding="utf-8").strip()
        if raw:
            return base64.urlsafe_b64decode(raw.encode("ascii"))

    key = AESGCM.generate_key(bit_length=256)
    EMERGENCY_KEY_PATH.write_text(base64.urlsafe_b64encode(key).decode("ascii"), encoding="utf-8")
    try:
        os.chmod(EMERGENCY_KEY_PATH, 0o600)
    except Exception:
        pass
    return key


def emergency_key_info() -> Dict[str, Any]:
    key = get_or_create_emergency_key()
    encoded = base64.urlsafe_b64encode(key).decode("ascii")
    return {
        "algorithm": "AES-256-GCM",
        "key_base64": encoded,
        "key_sha256": hashlib.sha256(key).hexdigest(),
        "key_file": str(EMERGENCY_KEY_PATH),
        "warning": "Company-only recovery key. Do not share with institute admins.",
    }


def _manifest_path(encrypted_path: Path) -> Path:
    return encrypted_path.with_suffix(encrypted_path.suffix + ".manifest.json")


def _read_manifest(path: Path) -> Dict[str, Any]:
    manifest_path = _manifest_path(path)
    if not manifest_path.exists():
        return {}
    try:
        return json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def list_emergency_backups(limit: int = 100) -> List[Dict[str, Any]]:
    if not EMERGENCY_BACKUP_DIR.exists():
        return []
    backups: List[Dict[str, Any]] = []
    for path in sorted(EMERGENCY_BACKUP_DIR.glob("*.aesgcm"), key=lambda item: item.stat().st_mtime, reverse=True):
        manifest = _read_manifest(path)
        backups.append({
            "file_name": path.name,
            "path": str(path),
            "size_bytes": path.stat().st_size,
            "modified": path.stat().st_mtime,
            **manifest,
        })
    return backups[: max(1, min(int(limit or 100), 500))]


def create_encrypted_emergency_backup(conn, *, reason: str, created_by: str = "") -> Dict[str, Any]:
    from AdminRouter import _create_complete_database_backup, _full_backup_manifest_path

    EMERGENCY_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    sql_backup = _create_complete_database_backup(conn, reason=f"company-emergency-{reason}")
    plain_path = Path(str(sql_backup.get("path") or ""))
    if not plain_path.exists():
        raise RuntimeError("Plain emergency backup was not created")

    plain_bytes = plain_path.read_bytes()
    key = get_or_create_emergency_key()
    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, plain_bytes, AAD)

    database_name = _safe_segment(str(sql_backup.get("database") or "database"), "database")
    safe_reason = _safe_segment(reason, "reset")
    encrypted_path = EMERGENCY_BACKUP_DIR / f"company-emergency-{database_name}-{safe_reason}-{_utc_stamp()}.sql.aesgcm"
    encrypted_path.write_bytes(MAGIC + nonce + ciphertext)

    manifest = {
        "format": "erp-company-emergency-aesgcm-v1",
        "algorithm": "AES-256-GCM",
        "aad": AAD.decode("ascii"),
        "created_at": datetime.utcnow().isoformat() + "Z",
        "created_by": created_by,
        "reason": reason,
        "database": sql_backup.get("database"),
        "original_file_name": sql_backup.get("file_name"),
        "encrypted_file_name": encrypted_path.name,
        "table_count": sql_backup.get("table_count"),
        "row_count": sql_backup.get("row_count"),
        "plaintext_sha256": hashlib.sha256(plain_bytes).hexdigest(),
        "encrypted_sha256": hashlib.sha256(encrypted_path.read_bytes()).hexdigest(),
        "key_sha256": hashlib.sha256(key).hexdigest(),
        "size_bytes": encrypted_path.stat().st_size,
    }
    _manifest_path(encrypted_path).write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")

    for path in [plain_path, _full_backup_manifest_path(plain_path)]:
        try:
            if path.exists():
                path.unlink()
        except Exception:
            pass

    return {
        "file_name": encrypted_path.name,
        "path": str(encrypted_path),
        "manifest": manifest,
    }
