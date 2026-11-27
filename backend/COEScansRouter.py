"""Private intake, verification and assignment of college answer scripts."""
from datetime import date, datetime
from hashlib import sha256
import base64
import os
import shutil
import time
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import Field
from starlette.responses import Response
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

import database
import COEStorage
from AuthRouter import _sign_payload, _verify_signed_payload, get_current_user
from CollegeAcademicsRouter import AcademicInput, ShortCode, json_object, workspace
from COERouter import Label, audit, check_offering

router = APIRouter(prefix="/api/coe", tags=["COE answer scripts"])
MAX_PDF = 8 * 1024 * 1024
TABLES = ("coe_scan_batches", "coe_scripts", "coe_script_versions", "coe_scan_exceptions", "coe_assignment_settings",
          "coe_unavailable_faculty", "coe_faculty_labels", "coe_faculty_inbox",
          "coe_shift_checkpoints", "coe_scan_issue_receipts", "coe_document_access")


def _document_key() -> bytes | None:
    return _decode_document_key(os.getenv("ERP_COE_DOCUMENT_KEY", ""))


def _decode_document_key(value: str) -> bytes | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        key = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    except Exception as exc:
        raise RuntimeError("ERP_COE_DOCUMENT_KEY must be URL-safe base64.") from exc
    if len(key) not in (16, 24, 32):
        raise RuntimeError("ERP_COE_DOCUMENT_KEY must decode to 16, 24 or 32 bytes.")
    return key


def encrypt_document(raw: bytes) -> tuple[bytes, bool]:
    key = _document_key()
    if not key:
        return raw, False
    nonce = os.urandom(12)
    return nonce + AESGCM(key).encrypt(nonce, raw, None), True


def decrypt_document(raw: bytes, encrypted: bool) -> bytes:
    if not encrypted:
        return raw
    key = _document_key()
    if not key or len(raw) < 13:
        raise HTTPException(503, "Encrypted answer-sheet storage is not configured.")
    try:
        return AESGCM(key).decrypt(raw[:12], raw[12:], None)
    except Exception as exc:
        raise HTTPException(503, "Answer-sheet decryption failed.") from exc


def _decrypt_with_key(raw: bytes, key: bytes) -> bytes:
    if len(raw) < 13:
        raise RuntimeError("Encrypted answer-sheet content is malformed.")
    try:
        return AESGCM(key).decrypt(raw[:12], raw[12:], None)
    except Exception as exc:
        raise RuntimeError("Answer-sheet decryption failed during key rotation.") from exc


def _encrypt_with_key(raw: bytes, key: bytes) -> bytes:
    nonce = os.urandom(12)
    return nonce + AESGCM(key).encrypt(nonce, raw, None)


def document_content(row: dict) -> bytes:
    """Read the encrypted blob from object storage when configured, else DB fallback."""
    key = row.get("storage_key")
    if key and row.get("storage_backend") == "s3":
        try:
            return COEStorage.get(key)
        except Exception:
            # The encrypted DB copy is the deliberate recovery path.
            pass
    return row.get("pdf") or b""


def persist_object(script_id: int, digest: bytes, stored: bytes) -> tuple[str | None, str | None]:
    if not COEStorage.configured():
        return None, None
    key = f"coe/answer-sheets/{script_id}/{digest.hex()}.bin"
    try:
        return key, COEStorage.put(key, stored)
    except Exception:
        # Keep the encrypted database blob authoritative until object storage is ready.
        return None, None


def ensure_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_scan_batches (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, offering_id BIGINT NOT NULL,
            label VARCHAR(45) NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'draft',
            note VARCHAR(500) NOT NULL DEFAULT '', created_by VARCHAR(50) NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY (id, offering_id), FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_scripts (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, batch_id BIGINT NOT NULL, offering_id BIGINT NOT NULL,
            attempt_id BIGINT DEFAULT NULL, digest BINARY(32) NOT NULL, pdf LONGBLOB NOT NULL,
            verified BOOLEAN NOT NULL DEFAULT FALSE, withdrawn BOOLEAN NOT NULL DEFAULT FALSE,
            evaluator_id INT DEFAULT NULL, due_date DATE DEFAULT NULL,
            FOREIGN KEY (batch_id, offering_id) REFERENCES coe_scan_batches(id, offering_id),
            FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id),
            UNIQUE KEY (offering_id, digest), UNIQUE KEY (offering_id, attempt_id),
            INDEX (evaluator_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_script_versions (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, script_id BIGINT NOT NULL,
            version_no INT NOT NULL, digest BINARY(32) NOT NULL, pdf LONGBLOB NOT NULL,
            filename VARCHAR(255) DEFAULT NULL, reason VARCHAR(500) NOT NULL DEFAULT '',
            created_by VARCHAR(120) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_coe_script_version(script_id, version_no),
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id) ON DELETE CASCADE,
            INDEX idx_coe_script_versions_digest(digest)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_document_access (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, script_id BIGINT NOT NULL,
            version_id BIGINT DEFAULT NULL, username VARCHAR(120) NOT NULL,
            action VARCHAR(24) NOT NULL, ip_address VARCHAR(64) DEFAULT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id) ON DELETE CASCADE,
            FOREIGN KEY (version_id) REFERENCES coe_script_versions(id) ON DELETE SET NULL,
            INDEX idx_coe_document_access_script(script_id, created_at),
            INDEX idx_coe_document_access_user(username, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_scan_exceptions (
            offering_id BIGINT NOT NULL, attempt_id BIGINT NOT NULL,
            status VARCHAR(12) NOT NULL, note VARCHAR(500) NOT NULL,
            PRIMARY KEY (offering_id, attempt_id),
            FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id),
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        database._ensure_columns(cursor, "coe_scripts", {
            "filename": "filename VARCHAR(255) NULL", "opened_at": "opened_at DATETIME NULL",
            "retention_until": "retention_until DATE NULL", "sealed_at": "sealed_at DATETIME NULL",
            "content_purged_at": "content_purged_at DATETIME NULL",
            "content_encrypted": "content_encrypted BOOLEAN NOT NULL DEFAULT FALSE",
            "storage_backend": "storage_backend VARCHAR(16) NULL",
            "storage_key": "storage_key VARCHAR(512) NULL",
            "storage_etag": "storage_etag VARCHAR(255) NULL",
        })
        database._ensure_columns(cursor, "coe_script_versions", {
            "content_encrypted": "content_encrypted BOOLEAN NOT NULL DEFAULT FALSE",
            "storage_backend": "storage_backend VARCHAR(16) NULL",
            "storage_key": "storage_key VARCHAR(512) NULL",
            "storage_etag": "storage_etag VARCHAR(255) NULL",
        })
        for statement in (
            """CREATE TABLE IF NOT EXISTS coe_assignment_settings (
                offering_id BIGINT PRIMARY KEY, default_due_date DATE NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
            """CREATE TABLE IF NOT EXISTS coe_unavailable_faculty (
                offering_id BIGINT NOT NULL, evaluator_id INT NOT NULL,
                PRIMARY KEY (offering_id,evaluator_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
            """CREATE TABLE IF NOT EXISTS coe_faculty_labels (
                evaluator_id INT PRIMARY KEY, display_name VARCHAR(100) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
            """CREATE TABLE IF NOT EXISTS coe_faculty_inbox (
                id BIGINT PRIMARY KEY AUTO_INCREMENT, evaluator_id INT NOT NULL, offering_id BIGINT NOT NULL,
                script_id BIGINT NOT NULL, event VARCHAR(24) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                read_at DATETIME NULL, INDEX (evaluator_id,read_at,id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
            """CREATE TABLE IF NOT EXISTS coe_shift_checkpoints (
                user_id INT NOT NULL, academic_year VARCHAR(45) NOT NULL, after_id BIGINT NOT NULL,
                started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id,academic_year)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
            """CREATE TABLE IF NOT EXISTS coe_scan_issue_receipts (
                issue_id BIGINT PRIMARY KEY, username VARCHAR(50) NOT NULL,
                acknowledged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
        ):
            cursor.execute(statement)
    conn.commit()


class BatchInput(AcademicInput):
    label: Label


class MatchInput(AcademicInput):
    student_id: ShortCode
    verified: bool


class Note(AcademicInput):
    note: str = Field(min_length=1, max_length=500)


class ExceptionInput(Note):
    student_id: ShortCode
    status: Literal["absent", "missing", "withheld", "malpractice", "clear"]


class Assignment(AcademicInput):
    evaluator_id: Annotated[int, Field(gt=0)] | None
    due_date: date | None = None
    keep_due_date: bool = False


class BatchAssignment(Assignment):
    script_ids: list[Annotated[int, Field(gt=0)]] = Field(min_length=1, max_length=200)


class SplitAssignment(AcademicInput):
    groups: list[BatchAssignment] = Field(min_length=1, max_length=200)


class DueDateSetting(AcademicInput):
    due_date: date | None


class RetentionSetting(AcademicInput):
    retention_until: date | None


class RetentionRun(AcademicInput):
    apply: bool = False


class KeyRotationRun(AcademicInput):
    apply: bool = False
    limit: int = Field(default=250, ge=1, le=1000)


class Availability(AcademicInput):
    unavailable: bool


class FacultyLabel(AcademicInput):
    display_name: str = Field(max_length=100)


class MoveUntouched(AcademicInput):
    from_evaluator: Annotated[int, Field(gt=0)]
    to_evaluator: Annotated[int, Field(gt=0)]


def notify_faculty(cursor, evaluator, paper, script, event):
    if evaluator is not None:
        cursor.execute("""INSERT INTO coe_faculty_inbox (evaluator_id,offering_id,script_id,event)
            VALUES (%s,%s,%s,%s)""", (evaluator,paper,script,event))


def require_intake(user: dict = Depends(get_current_user)):
    if user["role"] not in ("coe", "coe_scanner"):
        raise HTTPException(403, "Scanning access required.")
    return user


def require_controller(user: dict = Depends(get_current_user)):
    if user["role"] != "coe":
        raise HTTPException(403, "Controller of Examinations access required.")
    return user


def require_evaluator(user: dict = Depends(get_current_user)):
    if user["role"] != "coe_evaluator":
        raise HTTPException(403, "Faculty evaluator access required.")
    return user


def check_paper(cursor, offering_id, user):
    check_offering(cursor, offering_id)
    if user["role"] == "coe_scanner":
        cursor.execute("""SELECT 1 FROM coe_paper_duties
            WHERE offering_id=%s AND role='coe_scanner' AND user_id=%s""", (offering_id, user["id"]))
        if cursor.fetchone() is None:
            raise HTTPException(404, "Paper not found.")


def batch_row(cursor, batch_id, user):
    cursor.execute("SELECT id, offering_id, label, status, note FROM coe_scan_batches WHERE id=%s", (batch_id,))
    batch = cursor.fetchone()
    if not batch:
        raise HTTPException(404, "Scan batch not found.")
    check_paper(cursor, batch["offering_id"], user)
    return batch


def require_editable(batch):
    if batch["status"] not in ("draft", "returned"):
        raise HTTPException(409, "This batch is locked. Ask the Controller to return it.")


def script_row(cursor, batch_id, script_id):
    cursor.execute("SELECT id, attempt_id, withdrawn FROM coe_scripts WHERE id=%s AND batch_id=%s", (script_id, batch_id))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Script not found.")
    return row


def attempt_for(cursor, offering_id, student_id):
    cursor.execute("""SELECT a.id FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
        WHERE a.offering_id=%s AND CAST(e.student_id AS BINARY)=CAST(%s AS BINARY)""", (offering_id, student_id))
    rows = cursor.fetchall()
    if len(rows) != 1:
        raise HTTPException(422, "Enter a student ID with exactly one registration for this paper.")
    return rows[0]["id"]


@router.get("/scans/papers")
def scan_papers(user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT o.id, o.name, o.academic_year, s.code, s.title, c.department
            FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_curricula c ON c.id=s.curriculum_id
            WHERE %s='coe' OR EXISTS (SELECT 1 FROM coe_paper_duties d WHERE d.offering_id=o.id
                AND d.role='coe_scanner' AND d.user_id=%s)
            ORDER BY o.academic_year DESC, o.name, s.code""", (user["role"], user["id"]))
        return cursor.fetchall()


@router.get("/scans/papers/{offering_id}/batches")
def list_batches(offering_id: int, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("""SELECT b.id, b.label, b.status, b.note, COUNT(s.id) AS scripts
            FROM coe_scan_batches b LEFT JOIN coe_scripts s ON s.batch_id=b.id
            WHERE b.offering_id=%s GROUP BY b.id, b.label, b.status, b.note ORDER BY b.id DESC""", (offering_id,))
        batches = cursor.fetchall()
        cursor.execute("""SELECT e.student_id, x.status, x.note FROM coe_scan_exceptions x
            JOIN college_exam_attempts a ON a.id=x.attempt_id JOIN college_enrolments e ON e.id=a.enrolment_id
            WHERE x.offering_id=%s ORDER BY e.student_id""", (offering_id,))
        exceptions = cursor.fetchall()
        cursor.execute("""SELECT COUNT(*) AS registered, COUNT(s.id) AS matched,
            (SELECT COUNT(*) FROM coe_scripts x WHERE x.offering_id=%s AND x.withdrawn=0) AS scanned
            FROM college_exam_attempts a LEFT JOIN coe_scripts s
            ON s.offering_id=a.offering_id AND s.attempt_id=a.id AND s.withdrawn=0
            WHERE a.offering_id=%s""", (offering_id, offering_id))
        return {"batches": batches, "exceptions": exceptions, "coverage": cursor.fetchone()}


@router.get("/scans/papers/{offering_id}/script")
def find_script(offering_id: int, student: ShortCode, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("""SELECT s.id, s.batch_id, b.label, s.filename, s.verified
            FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
            JOIN college_exam_attempts a ON a.id=s.attempt_id
            JOIN college_enrolments e ON e.id=a.enrolment_id
            WHERE s.offering_id=%s AND e.student_id=%s AND s.withdrawn=0""", (offering_id, student))
        return cursor.fetchone()


@router.post("/scans/papers/{offering_id}/batches", status_code=201)
def create_batch(offering_id: int, payload: BatchInput, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("INSERT INTO coe_scan_batches (offering_id,label,created_by) VALUES (%s,%s,%s)",
                       (offering_id, payload.label, user["username"]))
        batch_id = cursor.lastrowid
        audit(cursor, offering_id, user, "Scan batch created", {"batch_id": batch_id, "label": payload.label})
        return {"id": batch_id}


@router.put("/scans/papers/{offering_id}/exceptions")
def record_exception(offering_id: int, payload: ExceptionInput, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        attempt = attempt_for(cursor, offering_id, payload.student_id)
        holds = {"withheld", "malpractice"}
        cursor.execute("SELECT status FROM coe_scan_exceptions WHERE offering_id=%s AND attempt_id=%s",
                       (offering_id, attempt))
        existing = cursor.fetchone()
        if payload.status in holds or (existing and existing["status"] in holds):
            if user["role"] != "coe":
                raise HTTPException(403, "Only the Controller can record or clear a result hold.")
            cursor.execute("""SELECT 1 FROM college_exam_result_versions WHERE attempt_id=%s
                AND status='published' LIMIT 1""", (attempt,))
            if cursor.fetchone():
                raise HTTPException(409, "A published result cannot be placed on hold through scan intake.")
        if payload.status == "clear":
            cursor.execute("DELETE FROM coe_scan_exceptions WHERE offering_id=%s AND attempt_id=%s", (offering_id, attempt))
        else:
            if payload.status not in holds:
                cursor.execute("SELECT 1 FROM coe_scripts WHERE offering_id=%s AND attempt_id=%s AND withdrawn=0",
                               (offering_id, attempt))
                if cursor.fetchone():
                    raise HTTPException(409, "This student already has a matched script.")
            cursor.execute("""INSERT INTO coe_scan_exceptions (offering_id,attempt_id,status,note)
                VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE status=%s,note=%s""",
                           (offering_id, attempt, payload.status, payload.note, payload.status, payload.note))
        audit(cursor, offering_id, user, "Scan exception updated", payload.model_dump())
        return {"status": payload.status}


@router.get("/scans/batches/{batch_id}")
def batch_detail(batch_id: int, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        cursor.execute("""SELECT s.id, s.filename, s.verified, s.withdrawn, s.evaluator_id, s.due_date,
            s.opened_at, e.student_id
            FROM coe_scripts s LEFT JOIN college_exam_attempts a ON a.id=s.attempt_id
            LEFT JOIN college_enrolments e ON e.id=a.enrolment_id WHERE s.batch_id=%s ORDER BY s.id""", (batch_id,))
        return {**batch, "scripts": cursor.fetchall()}


def pdf_bytes(upload):
    raw = upload.file.read(MAX_PDF + 1)
    if len(raw) > MAX_PDF:
        raise HTTPException(413, "Each script PDF must be 8 MiB or smaller.")
    if not raw.startswith(b"%PDF-") or not raw.rstrip().endswith(b"%%EOF"):
        raise HTTPException(422, "Upload a complete PDF scan.")
    return raw


def scan_filename(upload):
    return (upload.filename or "").replace("\\", "/").rsplit("/", 1)[-1][:255] or None


@router.post("/scans/batches/{batch_id}/scripts", status_code=201)
def upload_script(batch_id: int, upload: Annotated[UploadFile, File()], user: dict = Depends(require_intake)):
    raw = pdf_bytes(upload)
    digest = sha256(raw).digest()
    stored, encrypted = encrypt_document(raw)
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        require_editable(batch)
        cursor.execute("SELECT id FROM coe_scripts WHERE offering_id=%s AND digest=%s", (batch["offering_id"], digest))
        if cursor.fetchone():
            raise HTTPException(409, "This PDF was already uploaded for this paper.")
        cursor.execute("INSERT INTO coe_scripts (batch_id,offering_id,digest,pdf,filename,content_encrypted) VALUES (%s,%s,%s,%s,%s,%s)",
                       (batch_id, batch["offering_id"], digest, stored, scan_filename(upload), encrypted))
        script_id = cursor.lastrowid
        storage_key, storage_etag = persist_object(script_id, digest, stored)
        if storage_key:
            cursor.execute("UPDATE coe_scripts SET storage_backend='s3',storage_key=%s,storage_etag=%s WHERE id=%s",
                           (storage_key, storage_etag, script_id))
        cursor.execute("""INSERT INTO coe_script_versions
            (script_id,version_no,digest,pdf,filename,reason,created_by,content_encrypted,storage_backend,storage_key,storage_etag)
            VALUES(%s,1,%s,%s,%s,'original scan',%s,%s,%s,%s,%s)""",
                       (script_id, digest, stored, scan_filename(upload), user.get("username") or "unknown", encrypted,
                        "s3" if storage_key else None, storage_key, storage_etag))
        audit(cursor, batch["offering_id"], user, "Scan uploaded", {"batch_id": batch_id, "script_id": script_id})
        return {"id": script_id}


@router.put("/scans/batches/{batch_id}/scripts/{script_id}")
def match_script(batch_id: int, script_id: int, payload: MatchInput, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        require_editable(batch)
        if script_row(cursor, batch_id, script_id)["withdrawn"]:
            raise HTTPException(409, "Upload a replacement for a withdrawn script.")
        offering = batch["offering_id"]
        attempt = attempt_for(cursor, offering, payload.student_id)
        cursor.execute("SELECT id, batch_id FROM coe_scripts WHERE offering_id=%s AND attempt_id=%s AND id<>%s",
                       (offering, attempt, script_id))
        existing = cursor.fetchone()
        if existing:
            raise HTTPException(409, {"message":"Another scan is already matched to this registration.", **existing})
        cursor.execute("SELECT 1 FROM coe_scan_exceptions WHERE offering_id=%s AND attempt_id=%s AND status IN ('absent','missing')",
                       (offering, attempt))
        if cursor.fetchone():
            raise HTTPException(409, "Clear the absence or missing-script record before matching.")
        cursor.execute("UPDATE coe_scripts SET attempt_id=%s, verified=%s WHERE id=%s", (attempt, payload.verified, script_id))
        audit(cursor, offering, user, "Scan match updated", {"script_id": script_id, **payload.model_dump()})
        return {"id": script_id}


@router.delete("/scans/batches/{batch_id}/scripts/{script_id}")
def remove_script(batch_id: int, script_id: int, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        require_editable(batch)
        script_row(cursor, batch_id, script_id)
        cursor.execute("UPDATE coe_scripts SET withdrawn=1, evaluator_id=NULL, due_date=NULL WHERE id=%s", (script_id,))
        audit(cursor, batch["offering_id"], user, "Scan withdrawn", {
            "script_id": script_id,
            "retained_versions": True,
        })
        return {"id": script_id, "withdrawn": True}


@router.put("/scans/batches/{batch_id}/scripts/{script_id}/file")
def replace_script(batch_id: int, script_id: int, upload: Annotated[UploadFile, File()],
                   user: dict = Depends(require_intake)):
    raw = pdf_bytes(upload)
    digest = sha256(raw).digest()
    stored, encrypted = encrypt_document(raw)
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        require_editable(batch)
        script = script_row(cursor, batch_id, script_id)
        if script["withdrawn"]:
            raise HTTPException(409, "Upload a new script to replace a withdrawn booklet.")
        cursor.execute("SELECT id FROM coe_scripts WHERE offering_id=%s AND digest=%s",
                       (batch["offering_id"], digest))
        duplicate = cursor.fetchone()
        if duplicate:
            if duplicate["id"] == script_id:
                return {"id": script_id, "replaced": False}
            raise HTTPException(409, "This PDF was already uploaded for this paper.")
        cursor.execute("SELECT digest,pdf,filename,COALESCE((SELECT MAX(version_no) FROM coe_script_versions WHERE script_id=%s),0) AS version_no FROM coe_scripts WHERE id=%s",
                       (script_id, script_id))
        previous = cursor.fetchone()
        next_version = int(previous["version_no"] or 0) + 1
        storage_key, storage_etag = persist_object(script_id, digest, stored)
        cursor.execute("""INSERT INTO coe_script_versions
            (script_id,version_no,digest,pdf,filename,reason,created_by,content_encrypted,storage_backend,storage_key,storage_etag)
            VALUES(%s,%s,%s,%s,%s,'replacement scan',%s,%s,%s,%s,%s)""",
                       (script_id, next_version, digest, stored, scan_filename(upload), user.get("username") or "unknown", encrypted,
                        "s3" if storage_key else None, storage_key, storage_etag))
        cursor.execute("UPDATE coe_scripts SET digest=%s, pdf=%s, filename=%s, content_encrypted=%s, storage_backend=%s, storage_key=%s, storage_etag=%s, verified=0, sealed_at=NULL WHERE id=%s",
                       (digest, stored, scan_filename(upload), encrypted, "s3" if storage_key else None, storage_key,
                        storage_etag, script_id))
        audit(cursor, batch["offering_id"], user, "Scan replaced", {"batch_id": batch_id, "script_id": script_id})
        return {"id": script_id, "replaced": True}


@router.get("/scans/scripts/{script_id}/versions")
def script_versions(script_id: int, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT s.offering_id FROM coe_scripts s WHERE s.id=%s""", (script_id,))
        script = cursor.fetchone()
        if not script:
            raise HTTPException(404, "Answer script not found.")
        check_paper(cursor, script["offering_id"], user)
        cursor.execute("""SELECT id,version_no,digest,filename,reason,created_by,created_at
            FROM coe_script_versions WHERE script_id=%s ORDER BY version_no DESC""", (script_id,))
        rows = cursor.fetchall()
        for row in rows:
            row["digest"] = row["digest"].hex() if isinstance(row["digest"], (bytes, bytearray)) else row["digest"]
        return {"script_id": script_id, "versions": rows}


@router.post("/scans/batches/{batch_id}/submit")
def submit_batch(batch_id: int, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        require_editable(batch)
        cursor.execute("""SELECT COUNT(*) AS total, SUM(verified AND attempt_id IS NOT NULL) AS ready
            FROM coe_scripts WHERE batch_id=%s AND withdrawn=0""", (batch_id,))
        count = cursor.fetchone()
        if not count["total"] or count["total"] != count["ready"]:
            raise HTTPException(409, "Match and verify every scan before submitting this batch.")
        cursor.execute("UPDATE coe_scan_batches SET status='submitted', note='' WHERE id=%s", (batch_id,))
        audit(cursor, batch["offering_id"], user, "Scan batch submitted", {"batch_id": batch_id})
        return {"status": "submitted"}


@router.post("/scans/batches/{batch_id}/approve")
def approve_batch(batch_id: int, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        if batch["status"] != "submitted":
            raise HTTPException(409, "Only submitted batches can be approved.")
        cursor.execute("UPDATE coe_scan_batches SET status='approved' WHERE id=%s", (batch_id,))
        cursor.execute("""UPDATE coe_scripts SET sealed_at=COALESCE(sealed_at,CURRENT_TIMESTAMP)
            WHERE batch_id=%s AND withdrawn=0""", (batch_id,))
        audit(cursor, batch["offering_id"], user, "Scan batch approved", {"batch_id": batch_id})
        return {"status": "approved"}


@router.post("/scans/batches/{batch_id}/return")
def return_batch(batch_id: int, payload: Note, user: dict = Depends(require_controller)):
    from COEEvaluationRouter import guard_scan_changes

    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        if batch["status"] not in ("submitted", "approved"):
            raise HTTPException(409, "Only submitted or approved batches can be returned.")
        guard_scan_changes(cursor, batch_id)
        cursor.execute("UPDATE coe_scripts SET evaluator_id=NULL, due_date=NULL, verified=0 WHERE batch_id=%s", (batch_id,))
        cursor.execute("UPDATE coe_scan_batches SET status='returned', note=%s WHERE id=%s", (payload.note, batch_id))
        audit(cursor, batch["offering_id"], user, "Scan batch returned", {"batch_id": batch_id, "note": payload.note})
        return {"status": "returned"}


@router.get("/scans/papers/{offering_id}/evaluators")
def evaluators(offering_id: int, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        has_evaluation = database._table_exists(cursor,"coe_evaluations")
        state = "e.state" if has_evaluation else "NULL"
        join = "LEFT JOIN coe_evaluations e ON e.script_id=s.id" if has_evaluation else ""
        cursor.execute(f"""SELECT u.id, u.username, COALESCE(l.display_name,u.username) AS display_name, COUNT(s.id) AS workload,
            SUM(s.id IS NOT NULL AND COALESCE({state},'') NOT IN ('submitted','approved','escalated')) AS remaining,
            SUM(s.id IS NOT NULL AND COALESCE({state},'') IN ('submitted','approved','escalated')) AS completed,
            SUM(s.id IS NOT NULL AND s.opened_at IS NULL AND COALESCE({state},'reset')='reset') AS untouched,
            MAX(a.evaluator_id IS NOT NULL) AS unavailable
            FROM coe_paper_duties d
            JOIN ERP_Users u ON u.id=d.user_id AND u.role='coe_evaluator' AND u.is_active=1
            LEFT JOIN coe_scripts s ON s.offering_id=d.offering_id AND s.evaluator_id=u.id
                AND s.withdrawn=0 AND s.verified=1
            {join}
            LEFT JOIN coe_unavailable_faculty a ON a.offering_id=d.offering_id AND a.evaluator_id=u.id
            LEFT JOIN coe_faculty_labels l ON l.evaluator_id=u.id
            WHERE d.offering_id=%s AND d.role='coe_evaluator' GROUP BY u.id,u.username,l.display_name
            ORDER BY display_name,u.username""", (offering_id,))
        return cursor.fetchall()


def eligible_evaluator(cursor, paper, evaluator, *, available=True):
    cursor.execute("""SELECT u.id FROM coe_paper_duties d JOIN ERP_Users u
        ON u.id=d.user_id AND u.role='coe_evaluator' AND u.is_active=1
        LEFT JOIN coe_unavailable_faculty a ON a.offering_id=d.offering_id AND a.evaluator_id=u.id
        WHERE d.offering_id=%s AND d.role='coe_evaluator' AND u.id=%s
        AND (%s=0 OR a.evaluator_id IS NULL)""", (paper,evaluator,available))
    if not cursor.fetchone():
        raise HTTPException(422, "Choose an available evaluator assigned to this paper.")


@router.get("/scans/papers/{offering_id}/assignment-settings")
def assignment_settings(offering_id: int, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("SELECT default_due_date FROM coe_assignment_settings WHERE offering_id=%s",(offering_id,))
        return cursor.fetchone() or {"default_due_date":None}


@router.put("/scans/papers/{offering_id}/assignment-settings")
def save_assignment_settings(offering_id: int, payload: DueDateSetting, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("""INSERT INTO coe_assignment_settings VALUES (%s,%s)
            ON DUPLICATE KEY UPDATE default_due_date=%s""",(offering_id,payload.due_date,payload.due_date))
        audit(cursor,offering_id,user,"Default due date updated",payload.model_dump(mode="json"))
        return {"default_due_date":payload.due_date}


@router.put("/scans/papers/{offering_id}/evaluators/{evaluator_id}/availability")
def save_availability(offering_id: int, evaluator_id: int, payload: Availability, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        check_paper(cursor, offering_id, user)
        eligible_evaluator(cursor,offering_id,evaluator_id,available=False)
        if payload.unavailable:
            cursor.execute("INSERT IGNORE INTO coe_unavailable_faculty VALUES (%s,%s)",(offering_id,evaluator_id))
        else:
            cursor.execute("DELETE FROM coe_unavailable_faculty WHERE offering_id=%s AND evaluator_id=%s",(offering_id,evaluator_id))
        audit(cursor,offering_id,user,"Evaluator availability updated",{"evaluator_id":evaluator_id,"unavailable":payload.unavailable})
        return payload


@router.put("/scans/papers/{offering_id}/evaluators/{evaluator_id}/name")
def save_faculty_name(offering_id: int, evaluator_id: int, payload: FacultyLabel,
                      user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        check_paper(cursor,offering_id,user)
        eligible_evaluator(cursor,offering_id,evaluator_id,available=False)
        name = payload.display_name.strip()
        if name:
            cursor.execute("""INSERT INTO coe_faculty_labels VALUES (%s,%s)
                ON DUPLICATE KEY UPDATE display_name=%s""",(evaluator_id,name,name))
        else:
            cursor.execute("DELETE FROM coe_faculty_labels WHERE evaluator_id=%s",(evaluator_id,))
        return {"display_name":name}


@router.post("/scans/papers/{offering_id}/move-untouched")
def move_untouched(offering_id: int, payload: MoveUntouched, user: dict = Depends(require_controller)):
    if payload.from_evaluator == payload.to_evaluator:
        raise HTTPException(422,"Choose a different evaluator.")
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        check_paper(cursor,offering_id,user)
        eligible_evaluator(cursor,offering_id,payload.to_evaluator)
        cursor.execute("""SELECT s.id FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
            LEFT JOIN coe_evaluations e ON e.script_id=s.id
            WHERE s.offering_id=%s AND s.evaluator_id=%s AND b.status='approved' AND s.verified=1
            AND s.withdrawn=0 AND s.attempt_id IS NOT NULL AND s.opened_at IS NULL
            AND COALESCE(e.state,'reset')='reset' ORDER BY s.id LIMIT 200 FOR UPDATE""",(offering_id,payload.from_evaluator))
        ids = [row["id"] for row in cursor.fetchall()]
        if ids:
            placeholders = ",".join(["%s"]*len(ids))
            cursor.execute(f"UPDATE coe_scripts SET evaluator_id=%s WHERE id IN ({placeholders})",(payload.to_evaluator,*ids))
            for script_id in ids:
                notify_faculty(cursor,payload.to_evaluator,offering_id,script_id,"Reassigned")
            audit(cursor,offering_id,user,"Untouched scripts reassigned",{"script_ids":ids,**payload.model_dump()})
        return {"assigned":len(ids)}


def apply_assignments(batch_id, groups, user, *, unassigned_only=False):
    from COEEvaluationRouter import guard_scan_changes

    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        if batch["status"] != "approved":
            raise HTTPException(409, "Only approved scripts can be assigned.")
        cursor.execute("SELECT default_due_date FROM coe_assignment_settings WHERE offering_id=%s",(batch["offering_id"],))
        setting = cursor.fetchone() or {}
        assigned = 0
        for payload in groups:
            ids = tuple(dict.fromkeys(payload.script_ids))
            placeholders = ",".join(["%s"] * len(ids))
            cursor.execute(f"""SELECT id, evaluator_id, due_date FROM coe_scripts WHERE batch_id=%s AND withdrawn=0
                AND verified=1 AND attempt_id IS NOT NULL AND id IN ({placeholders}) FOR UPDATE""",
                           (batch_id, *ids))
            rows = cursor.fetchall()
            if len(rows) != len(ids):
                raise HTTPException(409, "Choose matched and verified scripts in this approved batch.")
            if unassigned_only and any(row["evaluator_id"] is not None for row in rows):
                raise HTTPException(409, "An assignment changed. Reopen the batch and preview the split again.")
            guard_scan_changes(cursor, batch_id, ids, moving_to=payload.evaluator_id)
            if payload.evaluator_id is not None:
                eligible_evaluator(cursor,batch["offering_id"],payload.evaluator_id)
            updates = []
            for row in rows:
                due = payload.due_date
                if payload.evaluator_id is None:
                    due = None
                elif due is None:
                    due = (row["due_date"] if payload.keep_due_date else None) or setting.get("default_due_date")
                changed = row["evaluator_id"] != payload.evaluator_id
                updates.append((changed,payload.evaluator_id,due,row["id"]))
                if changed:
                    notify_faculty(cursor,payload.evaluator_id,batch["offering_id"],row["id"],
                        "Assigned" if row["evaluator_id"] is None else "Reassigned")
            cursor.executemany("""UPDATE coe_scripts SET opened_at=IF(%s,NULL,opened_at),evaluator_id=%s,
                due_date=%s WHERE id=%s""",updates)
            audit(cursor, batch["offering_id"], user, "Script assignments updated", payload.model_dump(mode="json"))
            assigned += len(ids)
        return {"assigned": assigned}


@router.put("/scans/batches/{batch_id}/assignments")
def assign_scripts(batch_id: int, payload: BatchAssignment, user: dict = Depends(require_controller)):
    return apply_assignments(batch_id, [payload], user)


@router.put("/scans/batches/{batch_id}/split-assignments")
def split_assignments(batch_id: int, payload: SplitAssignment, user: dict = Depends(require_controller)):
    ids = [script_id for group in payload.groups for script_id in group.script_ids]
    if len(ids) > 200 or len(set(ids)) != len(ids) or any(group.evaluator_id is None for group in payload.groups):
        raise HTTPException(422, "Choose up to 200 distinct scripts and an evaluator for each group.")
    return apply_assignments(batch_id, payload.groups, user, unassigned_only=True)


@router.post("/scans/batches/{batch_id}/scripts/{script_id}/withdraw")
def withdraw_script(batch_id: int, script_id: int, payload: Note, user: dict = Depends(require_controller)):
    from COEEvaluationRouter import guard_scan_changes

    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        script = script_row(cursor, batch_id, script_id)
        if batch["status"] != "approved" or script["withdrawn"]:
            raise HTTPException(409, "Only active approved scripts can be withdrawn.")
        guard_scan_changes(cursor, batch_id, (script_id,))
        cursor.execute("""UPDATE coe_scripts SET attempt_id=NULL, evaluator_id=NULL, due_date=NULL,
            withdrawn=1 WHERE id=%s""", (script_id,))
        audit(cursor, batch["offering_id"], user, "Scan withdrawn",
              {"script_id": script_id, "attempt_id": script["attempt_id"], "note": payload.note})
        return {"id": script_id}


def pdf_response(raw, script_id, download=False):
    return Response(raw, media_type="application/pdf", headers={
        "Cache-Control": "private, no-store",
        "Content-Disposition": f'{"attachment" if download else "inline"}; filename="script-{script_id}.pdf"',
        "Content-Security-Policy": "sandbox",
        "X-Content-Type-Options": "nosniff",
    })


def record_document_access(cursor, script_id, version_id, user, action, request=None):
    ip = None
    if request is not None and getattr(request, "client", None):
        ip = request.client.host
    cursor.execute("""INSERT INTO coe_document_access
        (script_id,version_id,username,action,ip_address) VALUES (%s,%s,%s,%s,%s)""",
        (script_id, version_id, user.get("username") or str(user.get("id", "system")), action, ip))


@router.get("/scans/batches/{batch_id}/scripts/{script_id}/file")
def intake_file(batch_id: int, script_id: int, download: bool = False, access_token: str = "",
                user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        batch_row(cursor, batch_id, user)
        if access_token:
            claims = _verify_signed_payload(access_token)
            if not claims or claims.get("purpose") != "coe-pdf" or int(claims.get("batch_id", 0)) != batch_id or int(claims.get("script_id", 0)) != script_id \
                    or claims.get("username") != user.get("username"):
                raise HTTPException(403, "This document link is invalid or expired.")
        cursor.execute("SELECT pdf,storage_backend,storage_key,content_purged_at,content_encrypted FROM coe_scripts WHERE id=%s AND batch_id=%s", (script_id, batch_id))
        row = cursor.fetchone()
        if not row or row.get("content_purged_at"):
            raise HTTPException(404, "Script not found.")
        record_document_access(cursor, script_id, None, user, "download" if download else "view")
        return pdf_response(decrypt_document(document_content(row), bool(row.get("content_encrypted"))), script_id, download)


@router.post("/scans/batches/{batch_id}/scripts/{script_id}/file-token")
def issue_file_token(batch_id: int, script_id: int, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True) as cursor:
        batch_row(cursor, batch_id, user)
        cursor.execute("SELECT id FROM coe_scripts WHERE id=%s AND batch_id=%s", (script_id, batch_id))
        if not cursor.fetchone():
            raise HTTPException(404, "Script not found.")
        expires = int(time.time()) + 300
        token = _sign_payload({"purpose": "coe-pdf", "batch_id": batch_id, "script_id": script_id,
                               "username": user.get("username"), "exp": expires})
        record_document_access(cursor, script_id, None, user, "token_issued")
        return {"token": token, "expires_at": expires}


@router.put("/scans/batches/{batch_id}/scripts/{script_id}/retention")
def set_script_retention(batch_id: int, script_id: int, payload: RetentionSetting,
                         user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        batch = batch_row(cursor, batch_id, user)
        script = script_row(cursor, batch_id, script_id)
        cursor.execute("UPDATE coe_scripts SET retention_until=%s WHERE id=%s", (payload.retention_until, script_id))
        audit(cursor, batch["offering_id"], user, "Answer-sheet retention updated", {
            "script_id": script_id, "retention_until": payload.retention_until.isoformat()
            if payload.retention_until else None})
        return {"script_id": script_id, "retention_until": payload.retention_until}


@router.post("/scans/retention/run")
def run_retention(payload: RetentionRun, user: dict = Depends(require_controller)):
    """Preview or apply expired-content policy while retaining hashes and audit history."""
    with workspace(write=payload.apply, coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT s.id,s.offering_id
            FROM coe_scripts s
            WHERE s.retention_until IS NOT NULL AND s.retention_until < CURRENT_DATE
              AND s.content_purged_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM coe_evaluations e
                              WHERE e.script_id=s.id AND e.evaluation_state IN
                              ('draft','submitted','second_pending','returned'))
            ORDER BY s.id LIMIT 1000""")
        rows = cursor.fetchall()
        ids = [row["id"] for row in rows]
        if not payload.apply:
            return {"dry_run": True, "eligible": len(ids), "script_ids": ids}
        return _purge_retention_rows(cursor, rows, user)


def _purge_retention_rows(cursor, rows, user):
    for row in rows:
        cursor.execute("UPDATE coe_scripts SET pdf=%s, content_purged_at=CURRENT_TIMESTAMP WHERE id=%s",
                       (b"", row["id"]))
        cursor.execute("UPDATE coe_script_versions SET pdf=%s WHERE script_id=%s", (b"", row["id"]))
        audit(cursor, row["offering_id"], user, "Answer-sheet content purged", {
            "script_id": row["id"], "retention_policy": "expired", "hashes_retained": True})
    return {"dry_run": False, "purged": len(rows), "script_ids": [row["id"] for row in rows]}


def apply_retention_maintenance(limit: int = 1000):
    """Run bounded retention from the trusted maintenance scheduler, with the same audit path."""
    system_user = {"username": "system-retention", "role": "system"}
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT s.id,s.offering_id
            FROM coe_scripts s
            WHERE s.retention_until IS NOT NULL AND s.retention_until < CURRENT_DATE
              AND s.content_purged_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM coe_evaluations e
                              WHERE e.script_id=s.id AND e.evaluation_state IN
                              ('draft','submitted','second_pending','returned'))
            ORDER BY s.id LIMIT %s""", (max(1, min(int(limit), 5000)),))
        return _purge_retention_rows(cursor, cursor.fetchall(), system_user)


@router.post("/scans/encryption/rotate")
def rotate_document_key(payload: KeyRotationRun, user: dict = Depends(require_controller)):
    """Preview or rotate encrypted blobs using ERP_COE_DOCUMENT_OLD_KEY -> current key."""
    current = _document_key()
    old = _decode_document_key(os.getenv("ERP_COE_DOCUMENT_OLD_KEY", ""))
    if not current or not old:
        raise HTTPException(503, "Configure both ERP_COE_DOCUMENT_KEY and ERP_COE_DOCUMENT_OLD_KEY before rotation.")
    with workspace(write=payload.apply, coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT id,offering_id,pdf,storage_backend,storage_key FROM coe_scripts
            WHERE content_encrypted=1 AND content_purged_at IS NULL ORDER BY id LIMIT %s""", (payload.limit,))
        scripts = cursor.fetchall()
        if not payload.apply:
            return {"dry_run": True, "eligible": len(scripts), "script_ids": [row["id"] for row in scripts]}
        for row in scripts:
            plaintext = _decrypt_with_key(row["pdf"], old)
            reencrypted = _encrypt_with_key(plaintext, current)
            etag = COEStorage.put(row["storage_key"], reencrypted) if row.get("storage_backend") == "s3" and row.get("storage_key") else None
            cursor.execute("UPDATE coe_scripts SET pdf=%s,storage_etag=COALESCE(%s,storage_etag) WHERE id=%s", (reencrypted, etag, row["id"]))
            cursor.execute("SELECT id,pdf,storage_backend,storage_key FROM coe_script_versions WHERE script_id=%s AND content_encrypted=1",
                           (row["id"],))
            for version in cursor.fetchall():
                version_blob = _encrypt_with_key(_decrypt_with_key(version["pdf"], old), current)
                version_etag = COEStorage.put(version["storage_key"], version_blob) if version.get("storage_backend") == "s3" and version.get("storage_key") else None
                cursor.execute("UPDATE coe_script_versions SET pdf=%s,storage_etag=COALESCE(%s,storage_etag) WHERE id=%s",
                               (version_blob, version_etag, version["id"]))
            audit(cursor, row["offering_id"], user, "Answer-sheet encryption key rotated", {
                "script_id": row["id"], "versions_reencrypted": True})
        return {"dry_run": False, "rotated": len(scripts), "script_ids": [row["id"] for row in scripts]}


@router.get("/storage-health")
def storage_health(user: dict = Depends(require_controller)):
    """Expose COE document-processing readiness without exposing document content."""
    with workspace(coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT COUNT(*) AS n FROM coe_scripts
            WHERE retention_until IS NOT NULL AND retention_until < CURRENT_DATE
              AND content_purged_at IS NULL""")
        retention_due = int((cursor.fetchone() or {}).get("n") or 0)
        cursor.execute("SELECT COUNT(*) AS n FROM coe_scripts WHERE content_encrypted=1")
        encrypted = int((cursor.fetchone() or {}).get("n") or 0)
        cursor.execute("SELECT COUNT(*) AS n FROM coe_scripts")
        total = int((cursor.fetchone() or {}).get("n") or 0)
    bucket = os.getenv("ERP_COE_STORAGE_BUCKET", "").strip()
    endpoint = os.getenv("ERP_COE_STORAGE_ENDPOINT", "").strip()
    return {
        "encryption": {"configured": _document_key() is not None, "encrypted_scripts": encrypted, "total_scripts": total},
        "object_storage": {"configured": bool(bucket), "bucket_configured": bool(bucket), "endpoint_configured": bool(endpoint),
                           **COEStorage.health(),
                           "backend": "s3-compatible" if bucket else "database"},
        "ocr": {"pdftotext": bool(shutil.which("pdftotext")), "pdftoppm": bool(shutil.which("pdftoppm")),
                "tesseract": bool(shutil.which("tesseract"))},
        "retention": {"expired_content_pending": retention_due},
        "access": {"session_required": True, "signed_tokens_ttl_seconds": 300},
    }


FACULTY_SCOPE = """FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
    JOIN coe_paper_duties d ON d.offering_id=s.offering_id AND d.role='coe_evaluator' AND d.user_id=s.evaluator_id
    WHERE s.evaluator_id=%s AND b.status='approved' AND s.verified=1 AND s.withdrawn=0 AND s.attempt_id IS NOT NULL"""


Queue = Literal["all", "ready", "draft", "returned", "submitted", "overdue"]
QueueSort = Literal["recent", "due"]


def queue_filter(queue, today):
    ready = "COALESCE(evaluation_state,'second_pending')='second_pending'"
    open_work = f"({ready} OR evaluation_state IN ('draft','returned'))"
    overdue = f"({open_work} AND due_date < %s)"
    return {
        "all": ("1=1", ()), "ready": (ready, ()), "draft": ("evaluation_state='draft'", ()),
        "returned": ("evaluation_state='returned'", ()), "submitted": ("evaluation_state='submitted'", ()),
        "overdue": (overdue, (today,)),
    }[queue]


@router.get("/evaluation/scripts")
def evaluation_scripts(
    before: int = Query(default=0, ge=0),
    queue: Queue = "all",
    sort: QueueSort = "recent",
    user: dict = Depends(require_evaluator),
):
    with workspace(coe=True, coe_scans=True) as cursor:
        state = ("(SELECT e.state FROM coe_evaluations e WHERE e.script_id=s.id AND e.state<>'reset')"
                 if database._table_exists(cursor, "coe_evaluations") else "NULL")
        today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        ready = "COALESCE(evaluation_state,'second_pending')='second_pending'"
        open_work = f"({ready} OR evaluation_state IN ('draft','returned'))"
        overdue = f"({open_work} AND due_date < %s)"
        scoped = f"SELECT s.id, s.offering_id, s.due_date, {state} AS evaluation_state " + FACULTY_SCOPE
        cursor.execute(f"""SELECT COUNT(*) AS total, COALESCE(SUM({ready}),0) AS ready,
            COALESCE(SUM(evaluation_state='draft'),0) AS draft, COALESCE(SUM(evaluation_state='returned'),0) AS returned,
            COALESCE(SUM(evaluation_state='submitted'),0) AS submitted, COALESCE(SUM({overdue}),0) AS overdue
            FROM ({scoped}) AS assigned""", (today, user["id"]))
        counts = cursor.fetchone()
        condition, params = queue_filter(queue, today)
        tail = ("ORDER BY due_date IS NULL,due_date,id DESC LIMIT 51 OFFSET %s" if sort == "due"
                else "AND (%s=0 OR id<%s) ORDER BY id DESC LIMIT 51")
        cursor.execute(f"""SELECT assigned.*, COALESCE({overdue},0) AS overdue
            FROM ({scoped}) AS assigned WHERE {condition} {tail}""",
                       (today, user["id"], *params, *((before,) if sort == "due" else (before, before))))
        scripts = cursor.fetchall()
        rows = scripts[:50]
        for offering_id in {row["offering_id"] for row in rows}:
            cursor.execute("""SELECT o.name, o.academic_year, sub.code, sub.title, p.setup
                FROM college_exam_offerings o JOIN college_subjects sub ON sub.id=o.subject_id
                LEFT JOIN coe_paper_setups p ON p.offering_id=o.id WHERE o.id=%s""", (offering_id,))
            paper = cursor.fetchone()
            paper["setup"] = json_object(paper["setup"])
            for row in rows:
                if row["offering_id"] == offering_id:
                    row["paper"] = paper
        next_page = (before + 50 if sort == "due" else rows[-1]["id"]) if len(scripts) > 50 else None
        return {"rows": rows, "next": next_page, "counts": counts}


@router.get("/evaluation/scripts/{script_id}/next")
def next_script(script_id: int, queue: Queue = "all", sort: QueueSort = "recent", user: dict = Depends(require_evaluator)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT s.offering_id,s.due_date " + FACULTY_SCOPE + " AND s.id=%s", (user["id"], script_id))
        current = cursor.fetchone()
        if current is None:
            raise HTTPException(404, "Script not found.")
        condition, params = queue_filter(queue, datetime.now(ZoneInfo("Asia/Kolkata")).date())
        available = """SELECT s.id,s.due_date,(SELECT e.state FROM coe_evaluations e
            WHERE e.script_id=s.id AND e.state<>'reset') AS evaluation_state """ + FACULTY_SCOPE
        order = "ORDER BY (id<%s) DESC,id DESC"
        order_params = (script_id,)
        if sort == "due":
            order = """ORDER BY CASE WHEN %s IS NULL THEN due_date IS NULL AND id<%s
                ELSE due_date IS NULL OR due_date>%s OR (due_date=%s AND id<%s) END DESC,
                due_date IS NULL,due_date,id DESC"""
            due = current["due_date"]
            order_params = (due, script_id, due, due, script_id)
        cursor.execute(f"""SELECT id FROM ({available} AND s.offering_id=%s AND s.id<>%s) AS assigned
            WHERE {condition} AND (evaluation_state IS NULL OR evaluation_state IN ('draft','returned','second_pending'))
            {order} LIMIT 1""", (user["id"], current["offering_id"], script_id, *params, *order_params))
        row = cursor.fetchone()
        return {"next": row["id"] if row else None}


@router.get("/evaluation/scripts/{script_id}/file")
def evaluation_file(script_id: int, download: bool = False, user: dict = Depends(require_evaluator)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        cursor.execute("SELECT s.id,s.pdf,s.storage_backend,s.storage_key,s.opened_at,s.content_purged_at,s.content_encrypted " + FACULTY_SCOPE + " AND s.id=%s", (user["id"], script_id))
        row = cursor.fetchone()
        if not row or row.get("content_purged_at"):
            raise HTTPException(404, "Script not found.")
        if row["opened_at"] is None:
            cursor.execute("UPDATE coe_scripts SET opened_at=CURRENT_TIMESTAMP WHERE id=%s", (script_id,))
        record_document_access(cursor, row["id"], None, user, "download" if download else "view")
        return pdf_response(decrypt_document(document_content(row), bool(row.get("content_encrypted"))), script_id, download)
