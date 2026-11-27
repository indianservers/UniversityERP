from CollegeAcademicsRouter import ensure_tables as ensure_college_academic_tables
from typing import Any, Callable

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from pathlib import Path
from datetime import datetime, timezone
import json
import os
import traceback

import AssignmentTrackerRouter
import LessonPlanRouter
import TimetableBuilderV2Router
import FaceAttendanceRouter
import FacultyHRMRouter
import FeePaymentRouter
import InventoryRouter
import EditStudent
from student_insurance import ensure_student_insurance_table
import StatisticsRouter
import TransportRouter
import UserManagementRouter
import CampusOperationsRouter
import UniversityCommunicationRouter
import AlumniRouter
import UniversityOrganizationRouter
from database import (
    DB_CONFIG_PATH,
    MASTER_DB_CONFIG_PATH,
    can_connect_to_database,
    create_school_database,
    ensure_database_and_tables_from_sql,
    ensure_legacy_case_tables,
    ensure_database_exists,
    ensure_master_database_exists,
    ensure_master_tables,
    ensure_notification_tables,
    ensure_school_profile_table,
    ensure_whatsapp_settings_table,
    ensure_payment_gateway_settings_table,
    ensure_sms_settings_table,
    ensure_certificate_templates_table,
    ensure_message_templates_table,
    ensure_sms_bridge_tables,
    ensure_all_columns_exist,
    ensure_all_tables_exist,
    get_existing_tables,
    get_all_tables_and_columns,
    load_schema_snapshot,
    load_column_snapshot,
    get_db_connection,
    get_master_db_connection,
    is_database_configured,
    is_master_database_configured,
    register_school,
    refresh_db_config,
    refresh_master_db_config,
    save_master_db_config,
    save_db_config,
    validate_database_name,
    is_production_safe_mode,
)
from security import hash_password
from drive_document_migration import ensure_drive_document_tables
from AuthRouter import ensure_bootstrap_admin, ensure_parent_profile_tables

router = APIRouter(prefix="/api/setup", tags=["Setup"])
SETUP_ROUTER_BUILD = "20260430-admin-selfheal-v2"
SETUP_DIAGNOSTIC_LOG_PATH = Path(__file__).resolve().parents[1] / "logs" / "backend" / "setup-diagnostics.log"
SETUP_MAINTENANCE_KEY = os.getenv("ERP_SETUP_MAINTENANCE_KEY", "").strip()
LOOPBACK_CLIENTS = {"127.0.0.1", "::1", "localhost"}


class InstallRequest(BaseModel):
    db_host: str = Field(default="127.0.0.1", min_length=1)
    db_port: int = Field(default=3306, ge=1, le=65535)
    db_name: str = Field(min_length=1)
    db_user: str = Field(min_length=1)
    db_password: str = Field(default="")
    school_code: str = Field(min_length=2, max_length=80)
    school_name: str = Field(min_length=2, max_length=255)
    school_db_name: str = Field(min_length=1)
    admin_username: str = Field(default="admin", min_length=3, max_length=50)
    admin_password: str = Field(min_length=8, max_length=255)


class ReinstallRequest(BaseModel):
    db_host: str = Field(default="127.0.0.1", min_length=1)
    db_port: int = Field(default=3306, ge=1, le=65535)
    db_name: str = Field(min_length=1)
    db_user: str = Field(min_length=1)
    db_password: str = Field(default="")
    repair_master: bool = Field(default=True)
    master_db_name: str = Field(default="erp_master", min_length=1)
    school_code: str = Field(default="DEMO", min_length=2, max_length=80)
    school_name: str = Field(default="Demo School", min_length=2, max_length=255)
    save_config: bool = Field(default=True)
    verify_only: bool = Field(default=False)


def _config_write_allowed() -> tuple[bool, str]:
    config_paths = (Path(DB_CONFIG_PATH), Path(MASTER_DB_CONFIG_PATH))
    for config_path in config_paths:
        target = config_path.parent
        try:
            if not target.exists():
                target.mkdir(parents=True, exist_ok=True)
        except Exception as exc:
            return False, f"Config directory is not writable: {exc}"

        writable = os.access(target, os.W_OK)
        if not writable:
            return False, f"Write permission denied for {target}"
    return True, ""


def _database_server_reachable(config: dict[str, object] | None = None) -> bool:
    return can_connect_to_database(config=config, use_database=False)


def _require_setup_maintenance(request: Request, x_setup_maintenance_key: str = Header(default="")) -> None:
    client_host = request.client.host if request.client else ""
    if client_host in LOOPBACK_CLIENTS:
        return
    if SETUP_MAINTENANCE_KEY and x_setup_maintenance_key and x_setup_maintenance_key == SETUP_MAINTENANCE_KEY:
        return
    raise HTTPException(status_code=403, detail="Setup maintenance access is restricted")


def _require_schema_maintenance_allowed() -> None:
    if is_production_safe_mode():
        raise HTTPException(
            status_code=403,
            detail="Schema install/repair endpoints are disabled while PRODUCTION_SAFE_MODE=true",
        )


def _admin_exists() -> bool:
    conn = get_db_connection()
    if not conn:
        return False

    try:
        cursor = conn.cursor()
        try:
            if not is_production_safe_mode():
                # Development/legacy status may self-heal the tenant auth baseline.
                UserManagementRouter._ensure_users_table(cursor)
                ensure_bootstrap_admin(cursor)
                conn.commit()
            cursor.execute("SELECT 1 FROM ERP_Users WHERE LOWER(TRIM(role)) = 'admin' LIMIT 1")
            return cursor.fetchone() is not None
        except Exception:
            conn.rollback()
            return False
        finally:
            cursor.close()
    finally:
        conn.close()


def _core_school_schema_exists() -> bool:
    required_tables = (
        "studfulldetails",
        "academicyear",
        "primarydata_courses",
        "erp_users",
        "erp_sessions",
    )
    existing_tables = _get_existing_tenant_tables()
    return all(table in existing_tables for table in required_tables)


def _get_existing_tenant_tables() -> set[str]:
    master_conn = get_master_db_connection()
    if master_conn:
        try:
            cursor = master_conn.cursor(dictionary=True)
            try:
                cursor.execute(
                    "SELECT id FROM erp_schools WHERE is_active = 1 ORDER BY id LIMIT 1"
                )
                school = cursor.fetchone()
            finally:
                cursor.close()
        finally:
            master_conn.close()

        if school:
            conn = get_db_connection(overrides={"school_id": school["id"]})
            if conn:
                try:
                    return {table.lower() for table in get_existing_tables(conn)}
                finally:
                    conn.close()

    conn = get_db_connection()
    if not conn:
        return set()
    try:
        return {table.lower() for table in get_existing_tables(conn)}
    finally:
        conn.close()


def _tenant_data_exists() -> bool:
    existing_tables = _get_existing_tenant_tables()
    # These tables mean this is an existing school/tenant database even if auth
    # or a newer module schema still needs repair.
    data_tables = {
        "studfulldetails",
        "academicyear",
        "academicyears",
        "primarydata_courses",
        "fees_feestransactions",
        "fees_studentfeesstructure",
        "erp_users",
        "users",
    }
    return any(table in existing_tables for table in data_tables)


def _school_exists() -> bool:
    conn = get_master_db_connection()
    if not conn:
        return False
    try:
        cursor = conn.cursor()
        try:
            cursor.execute("SELECT 1 FROM erp_schools LIMIT 1")
            return cursor.fetchone() is not None
        except Exception:
            return False
        finally:
            cursor.close()
    finally:
        conn.close()


def _get_default_school_record() -> dict[str, object] | None:
    conn = get_master_db_connection()
    if not conn:
        return None
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, school_code, school_name, db_name, db_host, db_port, is_active
                FROM erp_schools
                WHERE is_active = 1
                ORDER BY id
                LIMIT 1
                """
            )
            return cursor.fetchone()
        except Exception:
            return None
        finally:
            cursor.close()
    finally:
        conn.close()


def _build_repair_log(stage: str, message: str, **extra) -> dict[str, object]:
    payload = {"stage": stage, "message": message}
    payload.update(extra)
    return payload


def _redact_setup_payload(value: Any) -> Any:
    if isinstance(value, dict):
        redacted: dict[str, Any] = {}
        for key, item in value.items():
            key_text = str(key).lower()
            if any(token in key_text for token in ("password", "secret", "token", "key")):
                redacted[key] = "***"
            else:
                redacted[key] = _redact_setup_payload(item)
        return redacted
    if isinstance(value, list):
        return [_redact_setup_payload(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_redact_setup_payload(item) for item in value)
    return value


def _append_setup_diagnostic(event: str, payload: dict[str, Any]) -> None:
    try:
        SETUP_DIAGNOSTIC_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "build": SETUP_ROUTER_BUILD,
            "event": event,
            "payload": _redact_setup_payload(payload),
        }
        with SETUP_DIAGNOSTIC_LOG_PATH.open("a", encoding="utf-8") as log_file:
            log_file.write(json.dumps(entry, ensure_ascii=True, default=str) + "\n")
    except Exception:
        # Diagnostics should never break setup/login pages.
        pass


def _safe_count_query(cursor, sql: str, params: tuple[Any, ...] = ()) -> dict[str, Any]:
    try:
        cursor.execute(sql, params)
        row = cursor.fetchone()
        if row is None:
            return {"ok": True, "count": 0}
        if isinstance(row, dict):
            return {"ok": True, "count": int(next(iter(row.values())) or 0)}
        return {"ok": True, "count": int(row[0] or 0)}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def _add_diagnostic_step(
    steps: list[dict[str, Any]],
    name: str,
    ok: bool,
    **details: Any,
) -> None:
    step = {
        "name": name,
        "ok": ok,
        "details": _redact_setup_payload(details),
    }
    steps.append(step)
    _append_setup_diagnostic(f"step:{name}", step)


def _run_setup_diagnostics() -> dict[str, Any]:
    steps: list[dict[str, Any]] = []
    config_path = Path(DB_CONFIG_PATH)
    master_config_path = Path(MASTER_DB_CONFIG_PATH)
    db_config = refresh_db_config()
    master_config = refresh_master_db_config()

    _add_diagnostic_step(
        steps,
        "config_files",
        True,
        config_path=str(config_path),
        config_exists=config_path.exists(),
        master_config_path=str(master_config_path),
        master_config_exists=master_config_path.exists(),
        configured_database=str(db_config.get("database", "")),
        configured_master_database=str(master_config.get("database", "")),
    )

    db_configured = is_database_configured()
    master_configured = is_master_database_configured()
    _add_diagnostic_step(
        steps,
        "config_detection",
        bool(db_configured),
        db_configured=db_configured,
        master_db_configured=master_configured,
    )

    database_connected = False
    try:
        database_connected = can_connect_to_database() if db_configured else False
        _add_diagnostic_step(steps, "tenant_db_connection", database_connected, database_connected=database_connected)
    except Exception as exc:
        _add_diagnostic_step(
            steps,
            "tenant_db_connection",
            False,
            error=str(exc),
            traceback=traceback.format_exc(limit=4),
        )

    master_connected = False
    master_school_rows: list[dict[str, Any]] = []
    try:
        master_conn = get_master_db_connection() if master_configured else None
        master_connected = bool(master_conn)
        if master_conn:
            try:
                cursor = master_conn.cursor(dictionary=True)
                try:
                    cursor.execute(
                        """
                        SELECT id, school_code, school_name, db_name, is_active
                        FROM erp_schools
                        ORDER BY id
                        LIMIT 10
                        """
                    )
                    master_school_rows = cursor.fetchall() or []
                finally:
                    cursor.close()
            finally:
                master_conn.close()
        _add_diagnostic_step(
            steps,
            "master_registry",
            master_connected and bool(master_school_rows),
            master_connected=master_connected,
            school_count=len(master_school_rows),
            schools=master_school_rows,
        )
    except Exception as exc:
        _add_diagnostic_step(
            steps,
            "master_registry",
            False,
            master_connected=master_connected,
            error=str(exc),
            traceback=traceback.format_exc(limit=4),
        )

    tenant_tables: list[str] = []
    if database_connected:
        try:
            conn = get_db_connection()
            if not conn:
                raise RuntimeError("get_db_connection() returned no connection")
            try:
                tenant_tables = sorted(get_existing_tables(conn))
                required_tables = ["studfulldetails", "academicyear", "primarydata_courses", "erp_users", "erp_sessions"]
                existing_lower = {table.lower() for table in tenant_tables}
                _add_diagnostic_step(
                    steps,
                    "tenant_schema",
                    all(table in existing_lower for table in required_tables),
                    table_count=len(tenant_tables),
                    required_tables=required_tables,
                    missing_required=[table for table in required_tables if table not in existing_lower],
                )

                cursor = conn.cursor()
                try:
                    before = _safe_count_query(cursor, "SELECT COUNT(*) FROM ERP_Users WHERE LOWER(TRIM(role)) = 'admin'")
                    if not is_production_safe_mode():
                        UserManagementRouter._ensure_users_table(cursor)
                        ensure_bootstrap_admin(cursor)
                        conn.commit()
                    after = _safe_count_query(cursor, "SELECT COUNT(*) FROM ERP_Users WHERE LOWER(TRIM(role)) = 'admin'")
                    _add_diagnostic_step(
                        steps,
                        "admin_self_heal" if not is_production_safe_mode() else "admin_read_only_check",
                        bool(after.get("ok") and int(after.get("count") or 0) > 0),
                        admin_count_before=before,
                        admin_count_after=after,
                    )
                except Exception as exc:
                    conn.rollback()
                    _add_diagnostic_step(
                        steps,
                        "admin_self_heal",
                        False,
                        error=str(exc),
                        traceback=traceback.format_exc(limit=4),
                    )
                finally:
                    cursor.close()
            finally:
                conn.close()
        except Exception as exc:
            _add_diagnostic_step(
                steps,
                "tenant_schema",
                False,
                error=str(exc),
                traceback=traceback.format_exc(limit=4),
            )

    try:
        final_status = get_setup_status()
        status_ok = bool(final_status.get("installed") and not final_status.get("needs_setup"))
        _add_diagnostic_step(steps, "final_status", status_ok, status=final_status)
    except Exception as exc:
        final_status = {"error": str(exc)}
        _add_diagnostic_step(
            steps,
            "final_status",
            False,
            error=str(exc),
            traceback=traceback.format_exc(limit=4),
        )

    report = {
        "status": "success",
        "setup_router_build": SETUP_ROUTER_BUILD,
        "diagnostic_log_path": str(SETUP_DIAGNOSTIC_LOG_PATH),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "steps": steps,
        "final_status": final_status,
    }
    _append_setup_diagnostic("diagnostics_report", report)
    return report


def _read_setup_diagnostic_log(max_lines: int = 200) -> list[dict[str, Any]]:
    if not SETUP_DIAGNOSTIC_LOG_PATH.exists():
        return []
    try:
        lines = SETUP_DIAGNOSTIC_LOG_PATH.read_text(encoding="utf-8", errors="replace").splitlines()
        selected = lines[-max(1, min(max_lines, 1000)):]
        records: list[dict[str, Any]] = []
        for line in selected:
            try:
                records.append(json.loads(line))
            except Exception:
                records.append({"raw": line})
        return records
    except Exception as exc:
        return [{"error": str(exc)}]


def _run_master_registry_repair(
    *,
    repair_config: dict[str, object],
    master_db_name: str,
    school_code: str,
    school_name: str,
    school_db_name: str,
    save_config: bool,
    verify_only: bool,
) -> dict[str, object]:
    if is_production_safe_mode() and not verify_only:
        raise HTTPException(status_code=403, detail="Master registry repair is disabled while PRODUCTION_SAFE_MODE=true")
    logs: list[dict[str, object]] = []
    master_db_name = validate_database_name(master_db_name)
    school_db_name = validate_database_name(school_db_name)
    school_code = school_code.strip().upper()
    school_name = school_name.strip()
    master_config = {
        "host": repair_config["host"],
        "port": repair_config["port"],
        "database": master_db_name,
        "user": repair_config["user"],
        "password": repair_config["password"],
    }

    if verify_only:
        master_conn = get_master_db_connection(overrides=master_config)
        if not master_conn:
            return {
                "logs": [_build_repair_log("master", "Master registry is not reachable with the supplied details", master_database=master_db_name)],
                "master_verified": False,
                "school_registered": False,
            }
        try:
            cursor = master_conn.cursor(dictionary=True)
            try:
                cursor.execute("SELECT * FROM erp_schools WHERE school_code = %s LIMIT 1", (school_code,))
                row = cursor.fetchone()
            except Exception as exc:
                logs.append(_build_repair_log("master", f"Master database is reachable but registry tables need repair: {exc}", master_database=master_db_name))
                return {"logs": logs, "master_verified": False, "school_registered": False}
            finally:
                cursor.close()
            logs.append(_build_repair_log(
                "master",
                "Master registry verified",
                master_database=master_db_name,
                school_code=school_code,
                school_registered=bool(row),
                registered_db=(row or {}).get("db_name") or "",
            ))
            return {"logs": logs, "master_verified": True, "school_registered": bool(row)}
        finally:
            master_conn.close()

    ensure_master_database_exists(master_config)
    logs.append(_build_repair_log("master", "Master database exists or was created", master_database=master_db_name))

    if save_config:
        save_master_db_config(master_config)
        logs.append(_build_repair_log("master", "Master database configuration saved", config_path=str(MASTER_DB_CONFIG_PATH)))

    master_conn = get_master_db_connection(overrides=master_config)
    if not master_conn:
        raise RuntimeError("Master database was created/saved, but the app could not reconnect")
    try:
        ensure_master_tables(master_conn)
        logs.append(_build_repair_log("master", "Master registry tables ensured"))
    finally:
        master_conn.close()

    school_row = register_school(
        school_code=school_code,
        school_name=school_name,
        db_name=school_db_name,
        db_host=str(repair_config["host"]),
        db_port=int(repair_config["port"]),
    )
    logs.append(_build_repair_log(
        "master",
        "School database registered in master registry",
        school_id=school_row.get("id"),
        school_code=school_row.get("school_code"),
        school_name=school_row.get("school_name"),
        school_database=school_row.get("db_name"),
    ))
    return {"logs": logs, "master_verified": True, "school_registered": True, "school": school_row}


def _get_missing_columns(connection, column_snapshot: dict[str, list[dict]] | None = None) -> dict[str, list[str]]:
    expected_columns = column_snapshot or load_column_snapshot()
    if not expected_columns:
        return {}

    live_schema = get_all_tables_and_columns(connection)
    missing: dict[str, list[str]] = {}
    for table_name, columns in expected_columns.items():
        live_columns = {str(column.get("COLUMN_NAME") or column.get("Field") or "").strip().lower() for column in live_schema.get(table_name, [])}
        expected_names = [str(column.get("name") or "").strip() for column in columns if str(column.get("name") or "").strip()]
        missing_names = [column_name for column_name in expected_names if column_name.lower() not in live_columns]
        if missing_names:
            missing[table_name] = missing_names
    return missing


def _run_database_repair(conn, verify_only: bool = False) -> dict[str, object]:
    if is_production_safe_mode() and not verify_only:
        raise HTTPException(status_code=403, detail="Database repair is disabled while PRODUCTION_SAFE_MODE=true")
    logs: list[dict[str, object]] = []
    schema_snapshot = load_schema_snapshot()
    column_snapshot = load_column_snapshot()
    expected_tables = sorted(schema_snapshot.keys())

    existing_before = set(get_existing_tables(conn))
    missing_before = [table for table in expected_tables if table not in existing_before]
    missing_columns_before = _get_missing_columns(conn, column_snapshot)
    logs.append(_build_repair_log("verify", "Loaded current table inventory", expected_tables=len(expected_tables), existing_tables=len(existing_before), missing_tables=len(missing_before), missing_table_names=missing_before[:200], missing_columns={table: cols[:80] for table, cols in list(missing_columns_before.items())[:200]}))

    created_tables: list[str] = []
    if verify_only:
        logs.append(_build_repair_log("repair", "Verification mode only; no schema changes applied"))
    else:
        created_from_snapshot = ensure_all_tables_exist(conn, schema_snapshot)
        created_exam_tables = ensure_legacy_case_tables(conn)
        ensure_all_columns_exist(conn)
        created_tables.extend(created_from_snapshot)
        created_tables.extend(created_exam_tables)
        logs.append(_build_repair_log("repair", "Applied schema snapshot", created_tables=created_from_snapshot, created_count=len(created_from_snapshot)))
        logs.append(_build_repair_log("legacy_case", "Legacy-cased compatibility tables ensured", created_tables=created_exam_tables, created_count=len(created_exam_tables)))

    from student_unicode_migration import ensure_student_unicode_columns
    from marks_workspace import repair_orphaned_marks_state
    from marks_corrections import ensure_corrections
    from FeeTerms import ensure_fee_terms_schema
    repairs: list[tuple[str, Callable[[object], None]]] = [
        ("student_unicode", ensure_student_unicode_columns),
        ("marks_orphan_state", repair_orphaned_marks_state),
        ("marks_corrections", ensure_corrections),
        ("drive_documents", ensure_drive_document_tables),
        ("notifications", ensure_notification_tables),
        ("university_communication", UniversityCommunicationRouter.ensure_university_communication_tables),
        ("alumni", AlumniRouter.ensure_tables),
        ("university_organization", UniversityOrganizationRouter.ensure_tables),
        ("school_profile", ensure_school_profile_table),
        ("college_academics", ensure_college_academic_tables),
        ("whatsapp_settings", ensure_whatsapp_settings_table),
        ("payment_gateway_settings", ensure_payment_gateway_settings_table),
        ("sms_settings", ensure_sms_settings_table),
        ("certificate_templates", ensure_certificate_templates_table),
        ("message_templates", ensure_message_templates_table),
        ("assignment_tracker", AssignmentTrackerRouter.ensure_assignment_tracker_tables),
        ("lesson_plan", LessonPlanRouter.ensure_lesson_plan_tables),
        ("timetable_builder_v2", TimetableBuilderV2Router.ensure_timetable_v2_tables),
        ("faculty_hrm", FacultyHRMRouter.ensure_faculty_hrm_tables),
        ("inventory", InventoryRouter.ensure_inventory_tables),
        ("fee_audit", FeePaymentRouter.ensure_fee_audit_table),
        ("fee_terms", ensure_fee_terms_schema),
        ("student_deactive", EditStudent.ensure_student_deactive_column),
        ("student_insurance", ensure_student_insurance_table),
        ("transport", TransportRouter.ensure_transport_tables),
        ("face_attendance", FaceAttendanceRouter.ensure_face_attendance_tables),
        ("sms_bridge", ensure_sms_bridge_tables),
        ("campus_operations", CampusOperationsRouter.ensure_campus_operations_tables),
    ]

    cursor = conn.cursor()
    admin_before = False
    admin_after = False
    try:
        try:
            if not verify_only and not is_production_safe_mode():
                UserManagementRouter._ensure_users_table(cursor)
            cursor.execute("SELECT 1 FROM ERP_Users WHERE role = 'admin' LIMIT 1")
            admin_before = cursor.fetchone() is not None
            if not verify_only:
                conn.commit()
        except Exception:
            conn.rollback()
            admin_before = False

        for stage, repair_fn in repairs:
            before = set(get_existing_tables(conn))
            if verify_only:
                logs.append(_build_repair_log(stage, "Skipped module bootstrap in verification mode"))
                continue
            repair_fn(conn)
            after = set(get_existing_tables(conn))
            created = sorted(after - before)
            if created:
                created_tables.extend(created)
            logs.append(_build_repair_log(stage, "Module bootstrap executed", created_tables=created, created_count=len(created)))

        if verify_only:
            logs.append(_build_repair_log("legacy", "Skipped legacy compatibility writes in verification mode"))
        else:
            try:
                UserManagementRouter._ensure_users_table(cursor)
                cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Sessions (username VARCHAR(50), session_id VARCHAR(100), expires BIGINT)")
                ensure_parent_profile_tables(cursor)
                ensure_bootstrap_admin(cursor)
                StatisticsRouter.ensure_homepage_stats_tables(conn)
                conn.commit()
                cursor.execute("SELECT 1 FROM ERP_Users WHERE role = 'admin' LIMIT 1")
                admin_after = cursor.fetchone() is not None
                logs.append(_build_repair_log("legacy", "Legacy compatibility tables and bootstrap admin ensured", admin_before=admin_before, admin_after=admin_after))
            except Exception as exc:
                conn.rollback()
                raise HTTPException(status_code=500, detail=f"Failed to ensure legacy tables: {exc}") from exc
        if verify_only:
            admin_after = admin_before

        existing_final = set(get_existing_tables(conn))
        missing_after = [table for table in expected_tables if table not in existing_final]
        missing_columns_after = _get_missing_columns(conn, column_snapshot)
        logs.append(_build_repair_log("verify", "Verification completed", missing_tables=len(missing_after), missing_table_names=missing_after[:200], missing_columns={table: cols[:80] for table, cols in list(missing_columns_after.items())[:200]}, total_tables=len(existing_final)))

        return {
            "logs": logs,
            "expected_tables": expected_tables,
            "existing_tables": sorted(existing_final),
            "missing_tables_before": missing_before,
            "missing_tables_after": missing_after,
            "missing_columns_before": missing_columns_before,
            "missing_columns_after": missing_columns_after,
            "created_tables": sorted(set(created_tables)),
            "admin_before": admin_before,
            "admin_after": admin_after,
            "verification_passed": len(missing_after) == 0 and len(missing_columns_after) == 0,
        }
    finally:
        cursor.close()


def get_setup_status() -> dict[str, object]:
    db_configured = is_database_configured()
    master_configured = is_master_database_configured()
    master_conn = get_master_db_connection() if master_configured else None
    master_connected = bool(master_conn)
    database_connected = can_connect_to_database() if db_configured else False
    school_exists = _school_exists() if master_connected else False
    admin_exists = _admin_exists() if database_connected else False
    core_schema_exists = _core_school_schema_exists() if database_connected else False
    tenant_data_exists = _tenant_data_exists() if database_connected else False
    tenant_installed = db_configured and database_connected and admin_exists and core_schema_exists
    master_ready = master_configured and master_connected and school_exists
    registry_repair_required = bool(db_configured and database_connected and (tenant_data_exists or tenant_installed) and not master_ready)
    default_school = _get_default_school_record() if master_connected else None
    # Treat an existing tenant database as installed enough to avoid the first-run
    # install wizard. Missing auth/core/module tables belong to the repair flow.
    installed = tenant_installed or (db_configured and database_connected and tenant_data_exists)
    explicit_config_present = bool(db_configured or master_configured)
    empty_configured_school_db = bool(
        db_configured
        and database_connected
        and not tenant_data_exists
        and not admin_exists
        and not core_schema_exists
    )
    auth_repair_required = bool(db_configured and database_connected and tenant_data_exists and core_schema_exists and not admin_exists)
    repair_required = (
        (explicit_config_present and not db_configured)
        or (db_configured and not database_connected)
        or (db_configured and database_connected and tenant_data_exists and not tenant_installed and not auth_repair_required)
        or (db_configured and database_connected and not empty_configured_school_db and not tenant_installed and not auth_repair_required)
    )
    first_run_required = (not explicit_config_present and not installed) or (empty_configured_school_db and not repair_required)
    config_path = Path(DB_CONFIG_PATH)
    master_config_path = Path(MASTER_DB_CONFIG_PATH)
    config_writable, config_error = _config_write_allowed()
    try:
        return {
            "setup_router_build": SETUP_ROUTER_BUILD,
            "db_configured": db_configured,
            "master_db_configured": master_configured,
            "database_connected": database_connected,
            "master_database_connected": master_connected,
            "school_exists": school_exists,
            "default_school_code": (default_school or {}).get("school_code") or "",
            "default_school_name": (default_school or {}).get("school_name") or "",
            "admin_exists": admin_exists,
            "core_schema_exists": core_schema_exists,
            "tenant_data_exists": tenant_data_exists,
            "tenant_installed": tenant_installed,
            "master_ready": master_ready,
            "registry_repair_required": registry_repair_required,
            "auth_repair_required": auth_repair_required,
            "installed": installed,
            "first_run_required": first_run_required,
            "repair_required": repair_required,
            "needs_setup": first_run_required,
            "config_path": str(config_path),
            "master_config_path": str(master_config_path),
            "configured_database": str(refresh_db_config().get("database", "")),
            "configured_master_database": str(refresh_master_db_config().get("database", "")),
            "config_exists": config_path.exists(),
            "master_config_exists": master_config_path.exists(),
            "config_writable": config_writable,
            "config_error": config_error,
            "warnings": [
                warning for warning in [
                    "Master database is not connected. Existing tenant data can run, but fresh login or multi-school operations may fail." if tenant_installed and not master_connected else "",
                    "No school record was found in master database." if tenant_installed and master_connected and not school_exists else "",
                    "Master registry needs repair: register the school database in erp_schools." if registry_repair_required else "",
                    "Tenant database had no admin user; setup status will bootstrap the default admin automatically." if auth_repair_required else "",
                    "Tenant database has existing data but needs schema/auth repair. Use Repair Database, not Install." if repair_required and tenant_data_exists and not tenant_installed else "",
                    "Database configuration exists but the database is not reachable. Use Repair Database to verify credentials or start MySQL." if db_configured and not database_connected else "",
                ] if warning
            ],
        }
    finally:
        if master_conn:
            master_conn.close()


@router.get("/status")
def setup_status(request: Request):
    tenant = getattr(request.state, "tenant", None)
    # A routed school uses its own database, not the legacy default-school
    # registry. Fresh company-managed deployments need no erp_schools table.
    status = {"setup_router_build": SETUP_ROUTER_BUILD} if tenant else get_setup_status()
    if tenant:
        status["default_school_code"] = str(getattr(tenant, "school_code", "") or getattr(tenant, "tenant_id", "") or "").strip().upper()
        status["default_school_name"] = str(getattr(tenant, "display_name", "") or getattr(tenant, "tenant_id", "") or "").strip()
        status["tenant_id"] = str(getattr(tenant, "tenant_id", "") or "").strip()
        status["tenant_branch_code"] = str(getattr(tenant, "branch_code", "") or "").strip()

        tenant_conn = get_db_connection()
        tenant_connected = bool(tenant_conn)
        tenant_tables = set()
        admin_exists = False
        if tenant_conn:
            try:
                tenant_tables = {table.lower() for table in get_existing_tables(tenant_conn)}
                try:
                    cursor = tenant_conn.cursor()
                    try:
                        cursor.execute("SELECT 1 FROM ERP_Users WHERE LOWER(TRIM(role)) = 'admin' LIMIT 1")
                        admin_exists = cursor.fetchone() is not None
                    finally:
                        cursor.close()
                except Exception:
                    admin_exists = False
            finally:
                tenant_conn.close()

        data_tables = {
            "studfulldetails",
            "academicyear",
            "academicyears",
            "primarydata_courses",
            "fees_feestransactions",
            "fees_studentfeesstructure",
            "erp_users",
            "users",
        }
        core_tables = {"studfulldetails", "primarydata_courses", "erp_users"}
        tenant_data_exists = bool(tenant_tables & data_tables)
        core_schema_exists = core_tables.issubset(tenant_tables)
        tenant_installed = tenant_connected and tenant_data_exists and admin_exists
        installed = tenant_installed or (tenant_connected and tenant_data_exists)

        status.update({
            "db_configured": True,
            "database_connected": tenant_connected,
            "admin_exists": admin_exists,
            "core_schema_exists": core_schema_exists,
            "tenant_data_exists": tenant_data_exists,
            "tenant_installed": tenant_installed,
            "installed": installed,
            "first_run_required": False,
            "repair_required": False,
            "needs_setup": False,
            "warnings": [] if installed else status.get("warnings", []),
            "configured_database": str(getattr(tenant, "database_name", "") or status.get("configured_database", "")),
        })
    _append_setup_diagnostic("status", status)
    return status


@router.get("/diagnostics")
def setup_diagnostics(request: Request, x_setup_maintenance_key: str = Header(default="")):
    _require_setup_maintenance(request, x_setup_maintenance_key)
    return _run_setup_diagnostics()


@router.get("/diagnostics/log")
def setup_diagnostics_log(
    request: Request,
    lines: int = Query(default=200, ge=1, le=1000),
    x_setup_maintenance_key: str = Header(default=""),
):
    _require_setup_maintenance(request, x_setup_maintenance_key)
    return {
        "status": "success",
        "setup_router_build": SETUP_ROUTER_BUILD,
        "diagnostic_log_path": str(SETUP_DIAGNOSTIC_LOG_PATH),
        "records": _read_setup_diagnostic_log(lines),
    }


@router.post("/validate", dependencies=[Depends(_require_setup_maintenance)])
def validate_install(payload: InstallRequest):
    try:
        master_db_name = validate_database_name(payload.db_name)
        school_db_name = validate_database_name(payload.school_db_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    master_db_config = {
        "host": payload.db_host.strip(),
        "port": payload.db_port,
        "database": master_db_name,
        "user": payload.db_user.strip(),
        "password": payload.db_password,
    }

    if not master_db_config["host"] or not master_db_config["user"]:
        raise HTTPException(status_code=400, detail="Database host and user are required")
    school_code = payload.school_code.strip().upper()
    school_name = payload.school_name.strip()
    if not school_code or not school_name:
        raise HTTPException(status_code=400, detail="School code and school name are required")

    config_writable, config_error = _config_write_allowed()
    if not config_writable:
        raise HTTPException(status_code=500, detail=config_error)

    if not _database_server_reachable(master_db_config):
        raise HTTPException(status_code=400, detail="Unable to connect to the MySQL server with the supplied host, port, username, and password")

    return {
        "status": "success",
        "message": "Validation passed. Database server is reachable and config file can be written.",
        "config_path": str(DB_CONFIG_PATH),
        "master_config_path": str(MASTER_DB_CONFIG_PATH),
    }


@router.post("/install", dependencies=[Depends(_require_setup_maintenance)])
def install(payload: InstallRequest):
    _require_schema_maintenance_allowed()
    current_status = get_setup_status()
    if current_status["installed"]:
        raise HTTPException(status_code=409, detail="Application is already installed")

    try:
        master_db_name = validate_database_name(payload.db_name)
        school_db_name = validate_database_name(payload.school_db_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    master_db_config = {
        "host": payload.db_host.strip(),
        "port": payload.db_port,
        "database": master_db_name,
        "user": payload.db_user.strip(),
        "password": payload.db_password,
    }

    if not master_db_config["host"] or not master_db_config["user"]:
        raise HTTPException(status_code=400, detail="Database host and user are required")
    school_code = payload.school_code.strip().upper()
    school_name = payload.school_name.strip()
    if not school_code or not school_name:
        raise HTTPException(status_code=400, detail="School code and school name are required")

    config_writable, config_error = _config_write_allowed()
    if not config_writable:
        raise HTTPException(status_code=500, detail=config_error)

    if not _database_server_reachable(master_db_config):
        raise HTTPException(status_code=400, detail="Unable to connect to the MySQL server with the supplied host, port, username, and password")

    try:
        ensure_master_database_exists(master_db_config)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not create or access master database: {exc}") from exc

    try:
        save_master_db_config(master_db_config)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save master database configuration file: {exc}") from exc

    master_conn = get_master_db_connection()
    if not master_conn:
        raise HTTPException(status_code=500, detail="Master database configuration was saved, but the app could not reconnect")

    try:
        ensure_master_tables(master_conn)
        school_row = register_school(
            school_code=school_code,
            school_name=school_name,
            db_name=school_db_name,
            db_host=master_db_config["host"],
            db_port=master_db_config["port"],
        )
        school_db_config = create_school_database(
            school_db_name,
            host=master_db_config["host"],
            port=master_db_config["port"],
            user=master_db_config["user"],
            password=master_db_config["password"],
        )

        save_db_config(school_db_config)

        conn = get_db_connection(overrides={"school_id": school_row["id"]})
        if not conn:
            raise HTTPException(status_code=500, detail="School database was created, but the app could not reconnect")

        try:
            ensure_database_and_tables_from_sql(conn)
            ensure_legacy_case_tables(conn)
            ensure_notification_tables(conn)
            ensure_school_profile_table(conn)
            ensure_college_academic_tables(conn)
            AlumniRouter.ensure_tables(conn)
            UniversityOrganizationRouter.ensure_tables(conn)
            ensure_whatsapp_settings_table(conn)
            ensure_payment_gateway_settings_table(conn)
            ensure_sms_settings_table(conn)
            ensure_certificate_templates_table(conn)
            ensure_message_templates_table(conn)
            AssignmentTrackerRouter.ensure_assignment_tracker_tables(conn)
            FacultyHRMRouter.ensure_faculty_hrm_tables(conn)
            InventoryRouter.ensure_inventory_tables(conn)
            FeePaymentRouter.ensure_fee_audit_table(conn)
            EditStudent.ensure_student_deactive_column(conn)
            ensure_student_insurance_table(conn)
            TransportRouter.ensure_transport_tables(conn)
            FaceAttendanceRouter.ensure_face_attendance_tables(conn)
            ensure_sms_bridge_tables(conn)
            CampusOperationsRouter.ensure_campus_operations_tables(conn)

            cursor = conn.cursor()
            try:
                UserManagementRouter._ensure_users_table(cursor)
                cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Sessions (username VARCHAR(50), session_id VARCHAR(100), expires BIGINT)")
                ensure_parent_profile_tables(cursor)
                cursor.execute(
                    """
                    INSERT INTO ERP_Users (username, password, role)
                    VALUES (%s, %s, 'admin')
                    ON DUPLICATE KEY UPDATE
                        password = VALUES(password),
                        role = 'admin'
                    """,
                    (payload.admin_username.strip(), hash_password(payload.admin_password)),
                )
                conn.commit()
            finally:
                cursor.close()

            verification_report = _run_database_repair(conn, verify_only=True)
            if not verification_report.get("verification_passed"):
                raise HTTPException(
                    status_code=500,
                    detail=(
                        "Installation did not complete the full school schema. "
                        "Please repair the database and retry."
                    ),
                )
        finally:
            conn.close()
    except HTTPException:
        raise
    except Exception as exc:
        if 'conn' in locals() and conn:
            conn.rollback()
        raise HTTPException(status_code=500, detail=f"Installation failed: {exc}") from exc
    finally:
        master_conn.close()

    return {
        "status": "success",
        "message": "Installation completed",
        "login_url": "Login.html",
    }


@router.post("/reinstall")
def reinstall(payload: ReinstallRequest, request: Request, x_setup_maintenance_key: str = Header(default="")):
    _require_setup_maintenance(request, x_setup_maintenance_key)
    if is_production_safe_mode() and not payload.verify_only:
        _require_schema_maintenance_allowed()
    try:
        db_name = validate_database_name(payload.db_name)
        master_db_name = validate_database_name(payload.master_db_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    repair_config = {
        "host": payload.db_host.strip(),
        "port": payload.db_port,
        "database": db_name,
        "user": payload.db_user.strip(),
        "password": payload.db_password,
    }

    if not repair_config["host"] or not repair_config["user"]:
        raise HTTPException(status_code=400, detail="Database host and user are required")
    school_code = payload.school_code.strip().upper()
    school_name = payload.school_name.strip()
    if payload.repair_master and (not school_code or not school_name):
        raise HTTPException(status_code=400, detail="School code and school name are required for master registry repair")

    if not _database_server_reachable(repair_config):
        raise HTTPException(status_code=400, detail="Unable to connect to the MySQL server with the supplied host, port, username, and password")

    if not payload.verify_only:
        try:
            ensure_database_exists(repair_config)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not create or access database: {exc}") from exc

    if payload.save_config:
        try:
            save_db_config(repair_config)
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to save database configuration file: {exc}") from exc

    master_report: dict[str, object] = {"logs": [], "master_verified": False, "school_registered": False}
    if payload.repair_master:
        try:
            master_report = _run_master_registry_repair(
                repair_config=repair_config,
                master_db_name=master_db_name,
                school_code=school_code,
                school_name=school_name,
                school_db_name=db_name,
                save_config=payload.save_config,
                verify_only=payload.verify_only,
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Master registry repair failed: {exc}") from exc

    conn = get_db_connection(overrides=repair_config)
    if not conn:
        raise HTTPException(status_code=500, detail="Database configuration was saved, but the app could not reconnect")

    try:
        repair_report = _run_database_repair(conn, verify_only=payload.verify_only)
        combined_logs = list(master_report.get("logs") or []) + list(repair_report.get("logs") or [])
        verification_passed = bool(repair_report.get("verification_passed"))
        admin_ready = bool(repair_report.get("admin_after"))
        master_ready_after = bool((not payload.repair_master) or master_report.get("school_registered"))
        login_ready = bool(verification_passed and admin_ready and master_ready_after)
        return {
            "status": "success",
            "message": "Database repair completed" if login_ready else "Database repair completed, but login readiness still needs attention",
            "database": db_name,
            "master_database": master_db_name if payload.repair_master else "",
            "master_verified": bool(master_report.get("master_verified")),
            "school_registered": bool(master_report.get("school_registered")),
            "admin_ready": admin_ready,
            "login_ready": login_ready,
            "next_action": "Open Login.html and sign in." if login_ready else "Run Repair Tables once more, then confirm an admin user exists in ERP_Users.",
            "config_saved": bool(payload.save_config),
            **repair_report,
            "logs": combined_logs,
        }
    except HTTPException:
        raise
    except Exception as exc:
        if conn:
            conn.rollback()
        raise HTTPException(status_code=500, detail=f"Repair failed: {exc}") from exc
    finally:
        conn.close()
