import json
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import database
import FacultyHRMRouter
from AuthRouter import require_roles

router = APIRouter(prefix="/api/timetable-builder-v2", tags=["Timetable Builder 2.0"])


class TimetableStatePayload(BaseModel):
    state: dict[str, Any]


DEFAULT_SCHEDULE_DAYS = [
    {"id": "day-1", "label": "Monday", "active": True},
    {"id": "day-2", "label": "Tuesday", "active": True},
    {"id": "day-3", "label": "Wednesday", "active": True},
    {"id": "day-4", "label": "Thursday", "active": True},
    {"id": "day-5", "label": "Friday", "active": True},
    {"id": "day-6", "label": "Saturday", "active": True},
    {"id": "day-7", "label": "Sunday", "active": True},
]

DEFAULT_STATE = {
    "classes": [],
    "rooms": [],
    "subjects": [],
    "teachers": [],
    "mappings": [],
    "timetable": {},
    "savedTimetables": {},
    "currentStep": 1,
    "teacherDraftSubjects": [],
    "teacherDraftUnavailable": [],
    "editingTeacherId": None,
    "generationClassIds": [],
    "constraints": {
        "breakPeriods": [3],
        "defaultLabBlock": 3,
        "maxFacultyConsecutive": 3,
        "avoidLabFirstPeriod": True,
        "avoidLabLastPeriod": True,
        "avoidClassGaps": True,
        "optimizerMode": "greedy",
        "optimizerPasses": 30,
    },
    "scheduleDays": DEFAULT_SCHEDULE_DAYS,
}

DEMO_PREFIX = "demo-tt2-"


def ensure_timetable_v2_tables(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute("CREATE TABLE IF NOT EXISTS timetable2_variants (singleton_id INT PRIMARY KEY, variants_json LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_classes (
                client_id VARCHAR(80) NOT NULL,
                class_name VARCHAR(100) NOT NULL,
                section_name VARCHAR(60) NULL,
                periods_per_day INT NOT NULL DEFAULT 6,
                student_strength INT NOT NULL DEFAULT 40,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_classes_name (class_name, section_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_rooms (
                client_id VARCHAR(80) NOT NULL,
                room_name VARCHAR(120) NOT NULL,
                room_type VARCHAR(30) NOT NULL DEFAULT 'classroom',
                capacity INT NOT NULL DEFAULT 40,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_rooms_type (room_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_subjects (
                client_id VARCHAR(80) NOT NULL,
                subject_name VARCHAR(120) NOT NULL,
                subject_type VARCHAR(20) NOT NULL DEFAULT 'theory',
                priority_name VARCHAR(20) NOT NULL DEFAULT 'flexible',
                weekly_min INT NOT NULL DEFAULT 1,
                weekly_max INT NOT NULL DEFAULT 1,
                per_day_limit INT NOT NULL DEFAULT 1,
                block_size INT NOT NULL DEFAULT 1,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_subjects_name (subject_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_teachers (
                client_id VARCHAR(80) NOT NULL,
                faculty_ref_id VARCHAR(45) NULL,
                teacher_name VARCHAR(140) NOT NULL,
                max_day_load INT NOT NULL DEFAULT 6,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_teachers_ref (faculty_ref_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_teacher_subjects (
                id INT NOT NULL AUTO_INCREMENT,
                teacher_client_id VARCHAR(80) NOT NULL,
                subject_client_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_teacher_subject (teacher_client_id, subject_name),
                KEY idx_timetable2_teacher_subjects_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_teacher_unavailability (
                id INT NOT NULL AUTO_INCREMENT,
                teacher_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_no INT NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_teacher_unavailability (teacher_client_id, day_label, period_no),
                KEY idx_timetable2_teacher_unavailability_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_mappings (
                client_id VARCHAR(80) NOT NULL,
                class_client_id VARCHAR(80) NOT NULL,
                subject_client_id VARCHAR(80) NOT NULL,
                teacher_client_id VARCHAR(80) NOT NULL,
                room_client_id VARCHAR(80) NULL,
                is_primary TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (client_id),
                UNIQUE KEY uq_timetable2_mapping_pair (class_client_id, subject_client_id),
                KEY idx_timetable2_mappings_class (class_client_id),
                KEY idx_timetable2_mappings_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_schedule_days (
                day_id VARCHAR(40) NOT NULL,
                sort_order INT NOT NULL DEFAULT 1,
                day_label VARCHAR(60) NOT NULL,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (day_id),
                KEY idx_timetable2_schedule_days_order (sort_order)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_constraints (
                singleton_id TINYINT(1) NOT NULL,
                break_periods_json TEXT NULL,
                default_lab_block INT NOT NULL DEFAULT 3,
                max_faculty_consecutive INT NOT NULL DEFAULT 3,
                avoid_lab_first_period TINYINT(1) NOT NULL DEFAULT 1,
                avoid_lab_last_period TINYINT(1) NOT NULL DEFAULT 1,
                avoid_class_gaps TINYINT(1) NOT NULL DEFAULT 1,
                optimizer_mode VARCHAR(30) NOT NULL DEFAULT 'greedy',
                optimizer_passes INT NOT NULL DEFAULT 30,
                current_step INT NOT NULL DEFAULT 1,
                generation_class_ids_json TEXT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (singleton_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_draft_slots (
                id INT NOT NULL AUTO_INCREMENT,
                class_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_index INT NOT NULL,
                subject_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NULL,
                teacher_id VARCHAR(80) NULL,
                teacher_name VARCHAR(140) NULL,
                room_id VARCHAR(80) NULL,
                room_name VARCHAR(120) NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_draft_slot (class_client_id, day_label, period_index),
                KEY idx_timetable2_draft_slots_class (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_saved_master (
                class_client_id VARCHAR(80) NOT NULL,
                class_label VARCHAR(140) NULL,
                saved_at DATETIME NULL,
                PRIMARY KEY (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS timetable2_saved_slots (
                id INT NOT NULL AUTO_INCREMENT,
                class_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_index INT NOT NULL,
                subject_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NULL,
                teacher_id VARCHAR(80) NULL,
                teacher_name VARCHAR(140) NULL,
                room_id VARCHAR(80) NULL,
                room_name VARCHAR(120) NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_saved_slot (class_client_id, day_label, period_index),
                KEY idx_timetable2_saved_slots_class (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        conn.commit()
    finally:
        cursor.close()


def _json_load(value: str | None, fallback):
    if not value:
        return fallback
    try:
        return json.loads(value)
    except Exception:
        return fallback


def _normalize_state(raw_state: dict[str, Any] | None) -> dict[str, Any]:
    payload = json.loads(json.dumps(DEFAULT_STATE))
    if not isinstance(raw_state, dict):
        return payload

    payload["classes"] = raw_state.get("classes") if isinstance(raw_state.get("classes"), list) else []
    payload["rooms"] = raw_state.get("rooms") if isinstance(raw_state.get("rooms"), list) else []
    payload["subjects"] = raw_state.get("subjects") if isinstance(raw_state.get("subjects"), list) else []
    payload["teachers"] = raw_state.get("teachers") if isinstance(raw_state.get("teachers"), list) else []
    payload["mappings"] = raw_state.get("mappings") if isinstance(raw_state.get("mappings"), list) else []
    payload["timetable"] = raw_state.get("timetable") if isinstance(raw_state.get("timetable"), dict) else {}
    payload["savedTimetables"] = raw_state.get("savedTimetables") if isinstance(raw_state.get("savedTimetables"), dict) else {}
    payload["variants"] = raw_state.get("variants") if isinstance(raw_state.get("variants"), list) else []
    payload["currentStep"] = max(1, int(raw_state.get("currentStep") or 1))
    payload["generationClassIds"] = raw_state.get("generationClassIds") if isinstance(raw_state.get("generationClassIds"), list) else []
    constraints = raw_state.get("constraints") if isinstance(raw_state.get("constraints"), dict) else {}
    payload["constraints"] = {
        "breakPeriods": constraints.get("breakPeriods") if isinstance(constraints.get("breakPeriods"), list) else [3],
        "defaultLabBlock": max(2, int(constraints.get("defaultLabBlock") or 3)),
        "maxFacultyConsecutive": max(1, int(constraints.get("maxFacultyConsecutive") or 3)),
        "avoidLabFirstPeriod": constraints.get("avoidLabFirstPeriod", True) is not False,
        "avoidLabLastPeriod": constraints.get("avoidLabLastPeriod", True) is not False,
        "avoidClassGaps": constraints.get("avoidClassGaps", True) is not False,
        "optimizerMode": str(constraints.get("optimizerMode") or "greedy"),
        "optimizerPasses": max(5, int(constraints.get("optimizerPasses") or 30)),
    }
    payload["scheduleDays"] = raw_state.get("scheduleDays") if isinstance(raw_state.get("scheduleDays"), list) and raw_state.get("scheduleDays") else DEFAULT_SCHEDULE_DAYS
    payload["teacherDraftSubjects"] = []
    payload["teacherDraftUnavailable"] = []
    payload["editingTeacherId"] = None
    return payload


def _load_state_from_db(conn) -> dict[str, Any]:
    ensure_timetable_v2_tables(conn)
    cursor = conn.cursor(dictionary=True)
    try:
        state = json.loads(json.dumps(DEFAULT_STATE))

        cursor.execute("SELECT client_id, class_name, section_name, periods_per_day, student_strength FROM timetable2_classes ORDER BY class_name, section_name")
        state["classes"] = [
            {
                "id": row.get("client_id"),
                "name": row.get("class_name"),
                "section": row.get("section_name") or "",
                "periods": int(row.get("periods_per_day") or 6),
                "size": int(row.get("student_strength") or 40),
            }
            for row in cursor.fetchall()
        ]

        cursor.execute("SELECT client_id, room_name, room_type, capacity FROM timetable2_rooms ORDER BY room_name")
        state["rooms"] = [
            {
                "id": row.get("client_id"),
                "name": row.get("room_name"),
                "type": row.get("room_type") or "classroom",
                "capacity": int(row.get("capacity") or 40),
            }
            for row in cursor.fetchall()
        ]

        cursor.execute("SELECT client_id, subject_name, subject_type, priority_name, weekly_min, weekly_max, per_day_limit, block_size FROM timetable2_subjects ORDER BY subject_name")
        state["subjects"] = [
            {
                "id": row.get("client_id"),
                "name": row.get("subject_name"),
                "type": row.get("subject_type") or "theory",
                "priority": row.get("priority_name") or "flexible",
                "min": int(row.get("weekly_min") or 1),
                "max": int(row.get("weekly_max") or 1),
                "perDay": int(row.get("per_day_limit") or 1),
                "blockSize": int(row.get("block_size") or 1),
            }
            for row in cursor.fetchall()
        ]

        cursor.execute("SELECT teacher_client_id, subject_client_id, subject_name FROM timetable2_teacher_subjects ORDER BY teacher_client_id, id")
        expertise_map: dict[str, list[str]] = {}
        for row in cursor.fetchall():
            expertise_map.setdefault(row.get("teacher_client_id"), []).append(row.get("subject_name"))

        cursor.execute("SELECT teacher_client_id, day_label, period_no FROM timetable2_teacher_unavailability ORDER BY teacher_client_id, day_label, period_no")
        unavailable_map: dict[str, list[dict]] = {}
        for row in cursor.fetchall():
            unavailable_map.setdefault(row.get("teacher_client_id"), []).append(
                {"day": row.get("day_label"), "period": int(row.get("period_no") or 0)}
            )

        cursor.execute("SELECT client_id, faculty_ref_id, teacher_name, max_day_load FROM timetable2_teachers ORDER BY teacher_name")
        state["teachers"] = [
            {
                "id": row.get("client_id"),
                "facultyId": row.get("faculty_ref_id") or "",
                "name": row.get("teacher_name"),
                "maxDay": int(row.get("max_day_load") or 6),
                "expertise": expertise_map.get(row.get("client_id"), []),
                "unavailable": unavailable_map.get(row.get("client_id"), []),
            }
            for row in cursor.fetchall()
        ]

        cursor.execute("SELECT client_id, class_client_id, subject_client_id, teacher_client_id, room_client_id, is_primary FROM timetable2_mappings ORDER BY class_client_id, client_id")
        state["mappings"] = [
            {
                "id": row.get("client_id"),
                "classId": row.get("class_client_id"),
                "subjectId": row.get("subject_client_id"),
                "teacherId": row.get("teacher_client_id"),
                "roomId": row.get("room_client_id") or "",
                "primary": bool(row.get("is_primary")),
            }
            for row in cursor.fetchall()
        ]

        cursor.execute("SELECT day_id, sort_order, day_label, is_active FROM timetable2_schedule_days ORDER BY sort_order, day_id")
        schedule_days = cursor.fetchall()
        if schedule_days:
            state["scheduleDays"] = [
                {
                    "id": row.get("day_id"),
                    "label": row.get("day_label"),
                    "active": bool(row.get("is_active")),
                }
                for row in schedule_days
            ]

        cursor.execute("SELECT * FROM timetable2_constraints WHERE singleton_id = 1 LIMIT 1")
        constraints_row = cursor.fetchone()
        if constraints_row:
            state["constraints"] = {
                "breakPeriods": _json_load(constraints_row.get("break_periods_json"), [3]),
                "defaultLabBlock": int(constraints_row.get("default_lab_block") or 3),
                "maxFacultyConsecutive": int(constraints_row.get("max_faculty_consecutive") or 3),
                "avoidLabFirstPeriod": bool(constraints_row.get("avoid_lab_first_period")),
                "avoidLabLastPeriod": bool(constraints_row.get("avoid_lab_last_period")),
                "avoidClassGaps": bool(constraints_row.get("avoid_class_gaps")),
                "optimizerMode": constraints_row.get("optimizer_mode") or "greedy",
                "optimizerPasses": int(constraints_row.get("optimizer_passes") or 30),
            }
            state["currentStep"] = int(constraints_row.get("current_step") or 1)
            state["generationClassIds"] = _json_load(constraints_row.get("generation_class_ids_json"), [])

        state["timetable"] = {}
        cursor.execute(
            """
            SELECT class_client_id, day_label, period_index, subject_id, subject_name, teacher_id, teacher_name, room_id, room_name
            FROM timetable2_draft_slots
            ORDER BY class_client_id, day_label, period_index
            """
        )
        for row in cursor.fetchall():
            class_id = row.get("class_client_id")
            day = row.get("day_label")
            state["timetable"].setdefault(class_id, {})
            state["timetable"][class_id].setdefault(day, [])
            slots = state["timetable"][class_id][day]
            period_index = int(row.get("period_index") or 0)
            while len(slots) <= period_index:
                slots.append(None)
            slots[period_index] = {
                "subjectId": row.get("subject_id") or "",
                "subjectName": row.get("subject_name") or "",
                "teacherId": row.get("teacher_id") or "",
                "teacherName": row.get("teacher_name") or "",
                "roomId": row.get("room_id") or "",
                "roomName": row.get("room_name") or "",
            }

        cursor.execute("SELECT class_client_id, class_label, saved_at FROM timetable2_saved_master")
        saved_meta = {row.get("class_client_id"): row for row in cursor.fetchall()}
        state["savedTimetables"] = {}
        cursor.execute(
            """
            SELECT class_client_id, day_label, period_index, subject_id, subject_name, teacher_id, teacher_name, room_id, room_name
            FROM timetable2_saved_slots
            ORDER BY class_client_id, day_label, period_index
            """
        )
        for row in cursor.fetchall():
            class_id = row.get("class_client_id")
            saved = state["savedTimetables"].setdefault(
                class_id,
                {
                    "savedAt": saved_meta.get(class_id, {}).get("saved_at").isoformat() if saved_meta.get(class_id, {}).get("saved_at") else "",
                    "classLabel": saved_meta.get(class_id, {}).get("class_label") or "",
                    "week": {},
                },
            )
            day = row.get("day_label")
            saved["week"].setdefault(day, [])
            slots = saved["week"][day]
            period_index = int(row.get("period_index") or 0)
            while len(slots) <= period_index:
                slots.append(None)
            slots[period_index] = {
                "subjectId": row.get("subject_id") or "",
                "subjectName": row.get("subject_name") or "",
                "teacherId": row.get("teacher_id") or "",
                "teacherName": row.get("teacher_name") or "",
                "roomId": row.get("room_id") or "",
                "roomName": row.get("room_name") or "",
            }

        cursor.execute("SELECT variants_json FROM timetable2_variants WHERE singleton_id = 1")
        row = cursor.fetchone()
        state["variants"] = _json_load(row.get("variants_json"), []) if row else []
        return state
    finally:
        cursor.close()


def _replace_state(conn, raw_state: dict[str, Any]) -> None:
    state = _normalize_state(raw_state)
    ensure_timetable_v2_tables(conn)
    cursor = conn.cursor()
    try:
        replace_order = [
            "DELETE FROM timetable2_teacher_subjects",
            "DELETE FROM timetable2_teacher_unavailability",
            "DELETE FROM timetable2_mappings",
            "DELETE FROM timetable2_saved_slots",
            "DELETE FROM timetable2_saved_master",
            "DELETE FROM timetable2_draft_slots",
            "DELETE FROM timetable2_teachers",
            "DELETE FROM timetable2_subjects",
            "DELETE FROM timetable2_rooms",
            "DELETE FROM timetable2_classes",
            "DELETE FROM timetable2_schedule_days",
        ]
        for sql in replace_order:
            cursor.execute(sql)

        classes = state.get("classes") or []
        if classes:
            cursor.executemany(
                """
                INSERT INTO timetable2_classes (client_id, class_name, section_name, periods_per_day, student_strength)
                VALUES (%s, %s, %s, %s, %s)
                """,
                [
                    (
                        str(item.get("id") or ""),
                        str(item.get("name") or ""),
                        str(item.get("section") or ""),
                        max(1, int(item.get("periods") or 6)),
                        max(1, int(item.get("size") or 40)),
                    )
                    for item in classes
                    if item.get("id") and item.get("name")
                ],
            )

        rooms = state.get("rooms") or []
        if rooms:
            cursor.executemany(
                """
                INSERT INTO timetable2_rooms (client_id, room_name, room_type, capacity)
                VALUES (%s, %s, %s, %s)
                """,
                [
                    (
                        str(item.get("id") or ""),
                        str(item.get("name") or ""),
                        str(item.get("type") or "classroom"),
                        max(1, int(item.get("capacity") or 40)),
                    )
                    for item in rooms
                    if item.get("id") and item.get("name")
                ],
            )

        subjects = state.get("subjects") or []
        if subjects:
            cursor.executemany(
                """
                INSERT INTO timetable2_subjects (client_id, subject_name, subject_type, priority_name, weekly_min, weekly_max, per_day_limit, block_size)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    (
                        str(item.get("id") or ""),
                        str(item.get("name") or ""),
                        str(item.get("type") or "theory"),
                        str(item.get("priority") or "flexible"),
                        max(1, int(item.get("min") or 1)),
                        max(1, int(item.get("max") or item.get("min") or 1)),
                        max(1, int(item.get("perDay") or 1)),
                        max(1, int(item.get("blockSize") or 1)),
                    )
                    for item in subjects
                    if item.get("id") and item.get("name")
                ],
            )

        teachers = state.get("teachers") or []
        if teachers:
            cursor.executemany(
                """
                INSERT INTO timetable2_teachers (client_id, faculty_ref_id, teacher_name, max_day_load)
                VALUES (%s, %s, %s, %s)
                """,
                [
                    (
                        str(item.get("id") or ""),
                        str(item.get("facultyId") or "") or None,
                        str(item.get("name") or ""),
                        max(1, int(item.get("maxDay") or 6)),
                    )
                    for item in teachers
                    if item.get("id") and item.get("name")
                ],
            )

            teacher_subject_rows = []
            teacher_unavailable_rows = []
            subject_id_by_name = {str(item.get("name") or ""): str(item.get("id") or "") for item in subjects}
            for teacher in teachers:
                teacher_id = str(teacher.get("id") or "")
                for subject_name in teacher.get("expertise") or []:
                    clean_name = str(subject_name or "").strip()
                    if not clean_name:
                        continue
                    teacher_subject_rows.append((teacher_id, subject_id_by_name.get(clean_name) or None, clean_name))
                for slot in teacher.get("unavailable") or []:
                    day_label = str(slot.get("day") or "").strip()
                    if not day_label:
                        continue
                    teacher_unavailable_rows.append((teacher_id, day_label, max(0, int(slot.get("period") or 0))))
            if teacher_subject_rows:
                cursor.executemany(
                    """
                    INSERT INTO timetable2_teacher_subjects (teacher_client_id, subject_client_id, subject_name)
                    VALUES (%s, %s, %s)
                    """,
                    teacher_subject_rows,
                )
            if teacher_unavailable_rows:
                cursor.executemany(
                    """
                    INSERT INTO timetable2_teacher_unavailability (teacher_client_id, day_label, period_no)
                    VALUES (%s, %s, %s)
                    """,
                    teacher_unavailable_rows,
                )

        mappings = state.get("mappings") or []
        if mappings:
            cursor.executemany(
                """
                INSERT INTO timetable2_mappings (client_id, class_client_id, subject_client_id, teacher_client_id, room_client_id, is_primary)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                [
                    (
                        str(item.get("id") or ""),
                        str(item.get("classId") or ""),
                        str(item.get("subjectId") or ""),
                        str(item.get("teacherId") or ""),
                        str(item.get("roomId") or "") or None,
                        1 if item.get("primary", True) else 0,
                    )
                    for item in mappings
                    if item.get("id") and item.get("classId") and item.get("subjectId") and item.get("teacherId")
                ],
            )

        schedule_days = state.get("scheduleDays") or DEFAULT_SCHEDULE_DAYS
        cursor.executemany(
            """
            INSERT INTO timetable2_schedule_days (day_id, sort_order, day_label, is_active)
            VALUES (%s, %s, %s, %s)
            """,
            [
                (
                    str(item.get("id") or f"day-{index + 1}"),
                    index + 1,
                    str(item.get("label") or f"Day {index + 1}"),
                    0 if item.get("active") is False else 1,
                )
                for index, item in enumerate(schedule_days)
            ],
        )

        constraints = state.get("constraints") or {}
        cursor.execute(
            """
            REPLACE INTO timetable2_constraints (
                singleton_id, break_periods_json, default_lab_block, max_faculty_consecutive,
                avoid_lab_first_period, avoid_lab_last_period, avoid_class_gaps, optimizer_mode,
                optimizer_passes, current_step, generation_class_ids_json
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                1,
                json.dumps(constraints.get("breakPeriods") or [3]),
                max(2, int(constraints.get("defaultLabBlock") or 3)),
                max(1, int(constraints.get("maxFacultyConsecutive") or 3)),
                0 if constraints.get("avoidLabFirstPeriod") is False else 1,
                0 if constraints.get("avoidLabLastPeriod") is False else 1,
                0 if constraints.get("avoidClassGaps") is False else 1,
                str(constraints.get("optimizerMode") or "greedy"),
                max(5, int(constraints.get("optimizerPasses") or 30)),
                max(1, int(state.get("currentStep") or 1)),
                json.dumps(state.get("generationClassIds") or []),
            ),
        )

        draft_rows = []
        for class_id, week in (state.get("timetable") or {}).items():
            if not isinstance(week, dict):
                continue
            for day_label, slots in week.items():
                if not isinstance(slots, list):
                    continue
                for period_index, slot in enumerate(slots):
                    if not slot:
                        continue
                    draft_rows.append(
                        (
                            str(class_id),
                            str(day_label),
                            period_index,
                            str(slot.get("subjectId") or "") or None,
                            str(slot.get("subjectName") or "") or None,
                            str(slot.get("teacherId") or "") or None,
                            str(slot.get("teacherName") or "") or None,
                            str(slot.get("roomId") or "") or None,
                            str(slot.get("roomName") or "") or None,
                        )
                    )
        if draft_rows:
            cursor.executemany(
                """
                INSERT INTO timetable2_draft_slots (
                    class_client_id, day_label, period_index, subject_id, subject_name,
                    teacher_id, teacher_name, room_id, room_name
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                draft_rows,
            )

        saved_master_rows = []
        saved_slot_rows = []
        for class_id, saved in (state.get("savedTimetables") or {}).items():
            if not isinstance(saved, dict):
                continue
            saved_at = None
            raw_saved_at = str(saved.get("savedAt") or "").strip()
            if raw_saved_at:
                try:
                    saved_at = datetime.fromisoformat(raw_saved_at.replace("Z", "+00:00")).replace(tzinfo=None)
                except Exception:
                    saved_at = None
            saved_master_rows.append((str(class_id), str(saved.get("classLabel") or ""), saved_at))
            for day_label, slots in (saved.get("week") or {}).items():
                if not isinstance(slots, list):
                    continue
                for period_index, slot in enumerate(slots):
                    if not slot:
                        continue
                    saved_slot_rows.append(
                        (
                            str(class_id),
                            str(day_label),
                            period_index,
                            str(slot.get("subjectId") or "") or None,
                            str(slot.get("subjectName") or "") or None,
                            str(slot.get("teacherId") or "") or None,
                            str(slot.get("teacherName") or "") or None,
                            str(slot.get("roomId") or "") or None,
                            str(slot.get("roomName") or "") or None,
                        )
                    )
        if saved_master_rows:
            cursor.executemany(
                "INSERT INTO timetable2_saved_master (class_client_id, class_label, saved_at) VALUES (%s, %s, %s)",
                saved_master_rows,
            )
        if saved_slot_rows:
            cursor.executemany(
                """
                INSERT INTO timetable2_saved_slots (
                    class_client_id, day_label, period_index, subject_id, subject_name,
                    teacher_id, teacher_name, room_id, room_name
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                saved_slot_rows,
            )

        cursor.execute("REPLACE INTO timetable2_variants (singleton_id, variants_json) VALUES (1, %s)", (json.dumps(state.get("variants") or []),))
        conn.commit()
    finally:
        cursor.close()


def _get_lesson_plan_links(cursor) -> dict[str, Any]:
    output = {"summary": [], "available": False}
    try:
        cursor.execute(
            """
            SELECT
                s.class_client_id,
                s.day_label,
                s.period_index,
                s.subject_name,
                s.teacher_id,
                s.teacher_name,
                c.class_name,
                c.section_name,
                COUNT(lp.id) AS lesson_plan_count
            FROM timetable2_saved_slots s
            LEFT JOIN timetable2_classes c ON c.client_id = s.class_client_id
            LEFT JOIN lesson_plan_master lp
                ON lp.Course = c.class_name
               AND COALESCE(lp.Section, '') = COALESCE(c.section_name, '')
               AND COALESCE(lp.SubjectName, '') = COALESCE(s.subject_name, '')
               AND COALESCE(lp.FacultyID, '') = COALESCE(s.teacher_id, '')
            GROUP BY
                s.class_client_id, s.day_label, s.period_index, s.subject_name,
                s.teacher_id, s.teacher_name, c.class_name, c.section_name
            ORDER BY c.class_name, c.section_name, s.day_label, s.period_index
            LIMIT 300
            """
        )
        output["summary"] = [
            {
                "class_client_id": row.get("class_client_id"),
                "course": row.get("class_name"),
                "section": row.get("section_name"),
                "day": row.get("day_label"),
                "period": int(row.get("period_index") or 0) + 1,
                "subject_name": row.get("subject_name"),
                "teacher_id": row.get("teacher_id"),
                "teacher_name": row.get("teacher_name"),
                "lesson_plan_count": int(row.get("lesson_plan_count") or 0),
            }
            for row in cursor.fetchall()
        ]
        output["available"] = True
    except Exception:
        output["summary"] = []
        output["available"] = False
    return output


def _slot(subject_id: str, subject_name: str, teacher_id: str, teacher_name: str, room_id: str, room_name: str) -> dict[str, str]:
    return {
        "subjectId": subject_id,
        "subjectName": subject_name,
        "teacherId": teacher_id,
        "teacherName": teacher_name,
        "roomId": room_id,
        "roomName": room_name,
    }


def _next_numeric_id(cursor, table_name: str, column_name: str = "ID") -> int:
    cursor.execute(f"SELECT COALESCE(MAX({column_name}), 0) AS max_id FROM {table_name}")
    row = cursor.fetchone()
    if isinstance(row, dict):
        return int(row.get("max_id") or 0) + 1
    return int((row or [0])[0] or 0) + 1


def build_demo_timetable_state() -> dict[str, Any]:
    state = _normalize_state(DEFAULT_STATE)
    state["classes"] = [
        {"id": f"{DEMO_PREFIX}class-1a", "name": "I Class", "section": "A", "periods": 6, "size": 38},
        {"id": f"{DEMO_PREFIX}class-1b", "name": "I Class", "section": "B", "periods": 6, "size": 37},
        {"id": f"{DEMO_PREFIX}class-2a", "name": "II Class", "section": "A", "periods": 6, "size": 40},
        {"id": f"{DEMO_PREFIX}class-2b", "name": "II Class", "section": "B", "periods": 6, "size": 41},
        {"id": f"{DEMO_PREFIX}class-6a", "name": "VI Class", "section": "A", "periods": 7, "size": 36},
        {"id": f"{DEMO_PREFIX}class-6b", "name": "VI Class", "section": "B", "periods": 7, "size": 35},
    ]
    state["rooms"] = [
        {"id": f"{DEMO_PREFIX}room-101", "name": "Room 101", "type": "classroom", "capacity": 45},
        {"id": f"{DEMO_PREFIX}room-102", "name": "Room 102", "type": "classroom", "capacity": 45},
        {"id": f"{DEMO_PREFIX}room-201", "name": "Room 201", "type": "classroom", "capacity": 45},
        {"id": f"{DEMO_PREFIX}room-202", "name": "Room 202", "type": "classroom", "capacity": 45},
        {"id": f"{DEMO_PREFIX}room-301", "name": "Room 301", "type": "classroom", "capacity": 40},
        {"id": f"{DEMO_PREFIX}room-302", "name": "Room 302", "type": "classroom", "capacity": 40},
        {"id": f"{DEMO_PREFIX}lab-comp", "name": "Computer Lab", "type": "lab", "capacity": 42},
        {"id": f"{DEMO_PREFIX}lab-sci", "name": "Science Lab", "type": "lab", "capacity": 42},
    ]
    state["subjects"] = [
        {"id": f"{DEMO_PREFIX}sub-math", "name": "Mathematics", "type": "theory", "priority": "core", "min": 5, "max": 6, "perDay": 2, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-eng", "name": "English", "type": "theory", "priority": "core", "min": 5, "max": 6, "perDay": 2, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-hindi", "name": "Hindi", "type": "theory", "priority": "flexible", "min": 4, "max": 5, "perDay": 1, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-evs", "name": "EVS", "type": "theory", "priority": "flexible", "min": 4, "max": 5, "perDay": 1, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-sci", "name": "Science", "type": "theory", "priority": "core", "min": 5, "max": 6, "perDay": 2, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-social", "name": "Social", "type": "theory", "priority": "soft", "min": 4, "max": 5, "perDay": 1, "blockSize": 1},
        {"id": f"{DEMO_PREFIX}sub-comp", "name": "Computer Lab", "type": "lab", "priority": "flexible", "min": 3, "max": 3, "perDay": 1, "blockSize": 2},
        {"id": f"{DEMO_PREFIX}sub-gk", "name": "General Knowledge", "type": "theory", "priority": "soft", "min": 2, "max": 3, "perDay": 1, "blockSize": 1},
    ]
    state["teachers"] = [
        {"id": f"{DEMO_PREFIX}FAC001", "facultyId": f"{DEMO_PREFIX}FAC001", "name": "Anita Sharma", "maxDay": 6, "expertise": ["Mathematics"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC002", "facultyId": f"{DEMO_PREFIX}FAC002", "name": "Ravi Kumar", "maxDay": 6, "expertise": ["English"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC003", "facultyId": f"{DEMO_PREFIX}FAC003", "name": "Suma Reddy", "maxDay": 6, "expertise": ["EVS"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC004", "facultyId": f"{DEMO_PREFIX}FAC004", "name": "Joseph Paul", "maxDay": 6, "expertise": ["Science"], "unavailable": [{"day": "Thursday", "period": 5}]},
        {"id": f"{DEMO_PREFIX}FAC005", "facultyId": f"{DEMO_PREFIX}FAC005", "name": "Meena Das", "maxDay": 6, "expertise": ["Social"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC006", "facultyId": f"{DEMO_PREFIX}FAC006", "name": "Kiran Dev", "maxDay": 5, "expertise": ["Computer Lab"], "unavailable": [{"day": "Tuesday", "period": 0}]},
        {"id": f"{DEMO_PREFIX}FAC007", "facultyId": f"{DEMO_PREFIX}FAC007", "name": "Lakshmi Devi", "maxDay": 6, "expertise": ["Hindi"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC008", "facultyId": f"{DEMO_PREFIX}FAC008", "name": "Arun Varma", "maxDay": 6, "expertise": ["General Knowledge"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC009", "facultyId": f"{DEMO_PREFIX}FAC009", "name": "Pooja Nair", "maxDay": 6, "expertise": ["Mathematics"], "unavailable": []},
        {"id": f"{DEMO_PREFIX}FAC010", "facultyId": f"{DEMO_PREFIX}FAC010", "name": "Nikhil Rao", "maxDay": 6, "expertise": ["English"], "unavailable": [{"day": "Wednesday", "period": 4}]},
        {"id": f"{DEMO_PREFIX}FAC011", "facultyId": f"{DEMO_PREFIX}FAC011", "name": "Farah Khan", "maxDay": 6, "expertise": ["Science"], "unavailable": []},
    ]
    state["scheduleDays"] = [
        {"id": "day-1", "label": "Monday", "active": True},
        {"id": "day-2", "label": "Tuesday", "active": True},
        {"id": "day-3", "label": "Wednesday", "active": True},
        {"id": "day-4", "label": "Thursday", "active": True},
        {"id": "day-5", "label": "Friday", "active": True},
        {"id": "day-6", "label": "Saturday", "active": False},
        {"id": "day-7", "label": "Sunday", "active": False},
    ]
    state["constraints"] = {
        "breakPeriods": [3],
        "defaultLabBlock": 2,
        "maxFacultyConsecutive": 3,
        "avoidLabFirstPeriod": True,
        "avoidLabLastPeriod": False,
        "avoidClassGaps": True,
        "optimizerMode": "greedy",
        "optimizerPasses": 30,
    }
    state["currentStep"] = 7
    state["generationClassIds"] = [item["id"] for item in state["classes"]]

    const_subjects = {item["id"]: item for item in state["subjects"]}
    const_teachers = {item["id"]: item for item in state["teachers"]}
    const_rooms = {item["id"]: item for item in state["rooms"]}
    room_by_class = {
        f"{DEMO_PREFIX}class-1a": f"{DEMO_PREFIX}room-101",
        f"{DEMO_PREFIX}class-1b": f"{DEMO_PREFIX}room-102",
        f"{DEMO_PREFIX}class-2a": f"{DEMO_PREFIX}room-201",
        f"{DEMO_PREFIX}class-2b": f"{DEMO_PREFIX}room-202",
        f"{DEMO_PREFIX}class-6a": f"{DEMO_PREFIX}room-301",
        f"{DEMO_PREFIX}class-6b": f"{DEMO_PREFIX}room-302",
    }
    subject_map_rows = {
        f"{DEMO_PREFIX}class-1a": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC001"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC002"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}FAC003"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
        f"{DEMO_PREFIX}class-1b": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC009"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC010"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}FAC003"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
        f"{DEMO_PREFIX}class-2a": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC001"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC002"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}FAC003"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
        f"{DEMO_PREFIX}class-2b": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC009"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC010"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}FAC003"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
        f"{DEMO_PREFIX}class-6a": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC001"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC002"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}FAC004"), (f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}FAC005"), (f"{DEMO_PREFIX}sub-comp", f"{DEMO_PREFIX}FAC006"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
        f"{DEMO_PREFIX}class-6b": [(f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}FAC009"), (f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}FAC010"), (f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}FAC007"), (f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}FAC011"), (f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}FAC005"), (f"{DEMO_PREFIX}sub-comp", f"{DEMO_PREFIX}FAC006"), (f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}FAC008")],
    }
    state["mappings"] = []
    mapping_index = 1
    for class_id, rows in subject_map_rows.items():
        for subject_id, teacher_id in rows:
            room_id = f"{DEMO_PREFIX}lab-comp" if subject_id == f"{DEMO_PREFIX}sub-comp" else room_by_class[class_id]
            state["mappings"].append(
                {
                    "id": f"{DEMO_PREFIX}map-{mapping_index}",
                    "classId": class_id,
                    "subjectId": subject_id,
                    "teacherId": teacher_id,
                    "roomId": room_id,
                    "primary": True,
                }
            )
            mapping_index += 1

    lower_templates = [
        [f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-eng", None, f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}sub-gk"],
        [f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-math", None, f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-math"],
        [f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-eng", None, f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}sub-evs"],
        [f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-evs", None, f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-math"],
        [f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-gk", None, f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-evs", f"{DEMO_PREFIX}sub-hindi"],
    ]
    upper_templates = [
        [f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-eng", None, f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}sub-comp", f"{DEMO_PREFIX}sub-comp"],
        [f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-math", None, f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}sub-gk", f"{DEMO_PREFIX}sub-social"],
        [f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}sub-eng", None, f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}sub-comp", f"{DEMO_PREFIX}sub-comp"],
        [f"{DEMO_PREFIX}sub-hindi", f"{DEMO_PREFIX}sub-math", None, f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}sub-gk"],
        [f"{DEMO_PREFIX}sub-math", f"{DEMO_PREFIX}sub-gk", None, f"{DEMO_PREFIX}sub-sci", f"{DEMO_PREFIX}sub-eng", f"{DEMO_PREFIX}sub-social", f"{DEMO_PREFIX}sub-hindi"],
    ]
    day_labels = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]

    def render_week(class_id: str, templates: list[list[str | None]], rotation: int = 0):
        mapping_lookup = {row["subjectId"]: row for row in state["mappings"] if row["classId"] == class_id}
        week = {}
        for day_index, day_label in enumerate(day_labels):
            template = templates[(day_index + rotation) % len(templates)]
            slots = []
            for subject_id in template:
                if not subject_id:
                    slots.append(None)
                    continue
                mapping = mapping_lookup[subject_id]
                subject = const_subjects[subject_id]
                teacher = const_teachers[mapping["teacherId"]]
                room = const_rooms[mapping["roomId"]]
                slots.append(_slot(subject_id, subject["name"], teacher["id"], teacher["name"], room["id"], room["name"]))
            week[day_label] = slots
        return week

    state["timetable"] = {
        f"{DEMO_PREFIX}class-1a": render_week(f"{DEMO_PREFIX}class-1a", lower_templates, 0),
        f"{DEMO_PREFIX}class-1b": render_week(f"{DEMO_PREFIX}class-1b", lower_templates, 1),
        f"{DEMO_PREFIX}class-2a": render_week(f"{DEMO_PREFIX}class-2a", lower_templates, 2),
        f"{DEMO_PREFIX}class-2b": render_week(f"{DEMO_PREFIX}class-2b", lower_templates, 3),
        f"{DEMO_PREFIX}class-6a": render_week(f"{DEMO_PREFIX}class-6a", upper_templates, 0),
        f"{DEMO_PREFIX}class-6b": render_week(f"{DEMO_PREFIX}class-6b", upper_templates, 2),
    }
    state["savedTimetables"] = {
        class_id: {
            "savedAt": "2026-04-24T10:30:00",
            "classLabel": next(item["name"] + (" - " + item["section"] if item["section"] else "") for item in state["classes"] if item["id"] == class_id),
            "week": week,
        }
        for class_id, week in state["timetable"].items()
    }
    return state


def seed_demo_faculty_master_and_attendance(conn, demo_state: dict[str, Any]) -> dict[str, int]:
    FacultyHRMRouter.ensure_faculty_hrm_tables(conn)
    cursor = conn.cursor(dictionary=True)
    created = {"faculty": 0, "attendance_rows": 0, "performance_rows": 0}
    try:
        teacher_ids = [str(item.get("facultyId") or item.get("id") or "") for item in demo_state.get("teachers", []) if str(item.get("facultyId") or item.get("id") or "")]
        if not teacher_ids:
            return created
        placeholders = ", ".join(["%s"] * len(teacher_ids))
        cursor.execute(f"DELETE FROM faculty_performance WHERE FacultyID IN ({placeholders})", tuple(teacher_ids))
        cursor.execute(f"DELETE FROM facultyattendance WHERE FacultyID IN ({placeholders})", tuple(teacher_ids))
        cursor.execute(f"DELETE FROM faculty_profile_extended WHERE FacultyID IN ({placeholders})", tuple(teacher_ids))
        cursor.execute(f"DELETE FROM faculty WHERE Facultyid IN ({placeholders})", tuple(teacher_ids))

        faculty_rows = []
        faculty_extended_rows = []
        for teacher in demo_state.get("teachers", []):
            faculty_id = str(teacher.get("facultyId") or teacher.get("id") or "")
            first_name, _, last_name = str(teacher.get("name") or "").partition(" ")
            expertise = list(teacher.get("expertise") or [])
            faculty_rows.append(
                (
                    faculty_id,
                    first_name or faculty_id,
                    last_name or "",
                    "Teacher",
                    "Academics",
                    "B.Ed",
                    "5",
                    "Female" if teacher.get("name", "").split(" ")[0] in {"Anita", "Suma", "Meena", "Lakshmi", "Pooja", "Farah"} else "Male",
                    "1990-06-15",
                    "2023-06-01",
                    "Demo Faculty Quarters",
                    "",
                    f"9000{faculty_id[-4:]}",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "Teaching",
                    "O+",
                    "Full Time",
                    "Demo faculty seeded for timetable integration testing",
                    f"{faculty_id.lower()}@demo.school",
                    1,
                )
            )
            faculty_extended_rows.append(
                (
                    faculty_id,
                    None, None, None, None, None, None, None, None, None, None, None, None,
                    None, None, None, None, None, None, None, None, None,
                    ", ".join(expertise),
                    expertise[0] if expertise else None,
                    expertise[1] if len(expertise) > 1 else None,
                    "Morning",
                    "Timetable Demo Seed",
                    "No",
                    "No",
                    None,
                )
            )

        cursor.executemany(
            """
            INSERT INTO faculty (
                Facultyid, Faculty_Name, Last_Name, Designation, department, Qualification, Experience, Gender, DOB, doj,
                Address, Landline, MobileNo, website, BooksPublished, `National Journals`, `International Journals`,
                Seminars_Conference, Teaching_Nonteaching, BloodGroup, Employment_Type, Remarks, email, Active
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            faculty_rows,
        )
        created["faculty"] = len(faculty_rows)

        cursor.executemany(
            """
            INSERT INTO faculty_profile_extended (
                FacultyID, MaritalStatus, AadhaarNo, PanNo, EmergencyContactName, EmergencyContactNo, AlternateMobile,
                CurrentAddress, PermanentAddress, City, State, Pincode, Country, BankName, BankAccountNo, IFSCCode,
                BranchName, UANNo, PFNo, ESINo, SalaryGrade, ReportingTo, SubjectSpecialization, PrimarySubject,
                SecondarySubject, ShiftName, JoiningSource, TransportRequired, HostelIncharge, BiometricEnrollID
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            faculty_extended_rows,
        )

        performance_rows = []
        next_performance_id = _next_numeric_id(cursor, "faculty_performance", "ID")
        for mapping in demo_state.get("mappings", []):
            cls = next((item for item in demo_state.get("classes", []) if item.get("id") == mapping.get("classId")), None)
            subject = next((item for item in demo_state.get("subjects", []) if item.get("id") == mapping.get("subjectId")), None)
            teacher = next((item for item in demo_state.get("teachers", []) if item.get("id") == mapping.get("teacherId")), None)
            if not cls or not subject or not teacher:
                continue
            performance_rows.append(
                (
                    next_performance_id,
                    teacher.get("facultyId") or teacher.get("id"),
                    cls.get("name"),
                    cls.get("section"),
                    "Timetable Demo",
                    subject.get("name"),
                )
            )
            next_performance_id += 1
        if performance_rows:
            cursor.executemany(
                "INSERT INTO faculty_performance (ID, FacultyID, Course, Section, Exam, SubjectTitle) VALUES (%s, %s, %s, %s, %s, %s)",
                performance_rows,
            )
            created["performance_rows"] = len(performance_rows)

        attendance_dates = ["2026-04-22", "2026-04-23", "2026-04-24"]
        special_status = {
            (f"{DEMO_PREFIX}FAC004", "2026-04-23"): "Half Day",
            (f"{DEMO_PREFIX}FAC006", "2026-04-24"): "On Duty",
            (f"{DEMO_PREFIX}FAC010", "2026-04-22"): "Absent",
        }
        next_attendance_id = _next_numeric_id(cursor, "facultyattendance", "ID")
        attendance_rows = []
        for teacher in demo_state.get("teachers", []):
            faculty_id = teacher.get("facultyId") or teacher.get("id")
            for on_date in attendance_dates:
                attendance_rows.append((next_attendance_id, faculty_id, on_date, special_status.get((faculty_id, on_date), "Present")))
                next_attendance_id += 1
        cursor.executemany(
            "INSERT INTO facultyattendance (ID, FacultyID, OnDate, `Leave`) VALUES (%s, %s, %s, %s)",
            attendance_rows,
        )
        created["attendance_rows"] = len(attendance_rows)
        conn.commit()
        return created
    finally:
        cursor.close()


def seed_demo_lesson_plans(conn, demo_state: dict[str, Any]) -> int:
    cursor = conn.cursor()
    created = 0
    try:
        cursor.execute("DELETE FROM lesson_plan_execution_log WHERE LessonPlanID IN (SELECT id FROM lesson_plan_master WHERE CreatedBy = 'timetable_v2_demo_seed')")
        cursor.execute("DELETE FROM lesson_plan_master WHERE CreatedBy = 'timetable_v2_demo_seed'")
        classes_by_id = {item["id"]: item for item in demo_state.get("classes", [])}
        for class_id, saved in (demo_state.get("savedTimetables") or {}).items():
            cls = classes_by_id.get(class_id)
            if not cls:
                continue
            for day_label, slots in (saved.get("week") or {}).items():
                if not isinstance(slots, list):
                    continue
                for period_index, slot in enumerate(slots):
                    if not slot:
                        continue
                    cursor.execute(
                        """
                        INSERT INTO lesson_plan_master (
                            FacultyID, FacultyName, AcademicYear, LessonDate, Course, Section, SubjectName, Topic,
                            PeriodNo, PlanStatus, ExecutionStatus, TeachingMethod, DeliveryMode, LearningObjective,
                            PlannedActivity, Homework, CoveragePercent, Remarks, NextAction, CreatedBy, UpdatedBy
                        ) VALUES (
                            %s, %s, %s, %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s, %s, %s
                        )
                        """,
                        (
                            slot.get("teacherId"),
                            slot.get("teacherName"),
                            "2025-2026",
                            "2026-04-24",
                            cls.get("name"),
                            cls.get("section"),
                            slot.get("subjectName"),
                            f"{slot.get('subjectName')} - {day_label} P{period_index + 1}",
                            period_index + 1,
                            "planned",
                            "pending",
                            "Lecture" if "Lab" not in (slot.get("subjectName") or "") else "Lab Practice",
                            "Offline",
                            f"Demo learning objective for {slot.get('subjectName')}",
                            f"Demo activity aligned to timetable on {day_label}",
                            f"Demo homework for {slot.get('subjectName')}",
                            0,
                            "Demo lesson plan seeded from timetable test data",
                            "Continue with next aligned topic",
                            "timetable_v2_demo_seed",
                            "timetable_v2_demo_seed",
                        ),
                    )
                    created += 1
        conn.commit()
        return created
    finally:
        cursor.close()


def cleanup_demo_timetable_data(conn) -> dict[str, int]:
    ensure_timetable_v2_tables(conn)
    cursor = conn.cursor()
    counts = {"classes": 0, "teachers": 0, "subjects": 0, "rooms": 0, "mappings": 0, "saved_slots": 0, "lesson_plans": 0, "faculty_master": 0, "faculty_attendance": 0, "faculty_performance": 0}
    try:
        teacher_prefix = f"{DEMO_PREFIX}FAC%"
        cursor.execute("SELECT COUNT(*) FROM timetable2_saved_slots WHERE class_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["saved_slots"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM timetable2_mappings WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["mappings"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM timetable2_classes WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["classes"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM timetable2_teachers WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["teachers"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM timetable2_subjects WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["subjects"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM timetable2_rooms WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        counts["rooms"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM lesson_plan_master WHERE CreatedBy = 'timetable_v2_demo_seed'")
        counts["lesson_plans"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM faculty WHERE Facultyid LIKE %s", (teacher_prefix,))
        counts["faculty_master"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM facultyattendance WHERE FacultyID LIKE %s", (teacher_prefix,))
        counts["faculty_attendance"] = int((cursor.fetchone() or [0])[0])
        cursor.execute("SELECT COUNT(*) FROM faculty_performance WHERE FacultyID LIKE %s", (teacher_prefix,))
        counts["faculty_performance"] = int((cursor.fetchone() or [0])[0])

        cursor.execute("DELETE FROM lesson_plan_execution_log WHERE LessonPlanID IN (SELECT id FROM lesson_plan_master WHERE CreatedBy = 'timetable_v2_demo_seed')")
        cursor.execute("DELETE FROM lesson_plan_master WHERE CreatedBy = 'timetable_v2_demo_seed'")
        cursor.execute("DELETE FROM faculty_performance WHERE FacultyID LIKE %s", (teacher_prefix,))
        cursor.execute("DELETE FROM facultyattendance WHERE FacultyID LIKE %s", (teacher_prefix,))
        cursor.execute("DELETE FROM faculty_profile_extended WHERE FacultyID LIKE %s", (teacher_prefix,))
        cursor.execute("DELETE FROM faculty WHERE Facultyid LIKE %s", (teacher_prefix,))
        cursor.execute("DELETE FROM timetable2_teacher_subjects WHERE teacher_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_teacher_unavailability WHERE teacher_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_mappings WHERE client_id LIKE %s OR class_client_id LIKE %s OR teacher_client_id LIKE %s OR subject_client_id LIKE %s OR room_client_id LIKE %s", (f"{DEMO_PREFIX}%", f"{DEMO_PREFIX}%", f"{DEMO_PREFIX}%", f"{DEMO_PREFIX}%", f"{DEMO_PREFIX}%"))
        cursor.execute("DELETE FROM timetable2_saved_slots WHERE class_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_saved_master WHERE class_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_draft_slots WHERE class_client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_teachers WHERE client_id LIKE %s OR faculty_ref_id LIKE %s", (f"{DEMO_PREFIX}%", f"{DEMO_PREFIX}%"))
        cursor.execute("DELETE FROM timetable2_subjects WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_rooms WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        cursor.execute("DELETE FROM timetable2_classes WHERE client_id LIKE %s", (f"{DEMO_PREFIX}%",))
        conn.commit()
    finally:
        cursor.close()
    return counts


@router.get("/state")
def get_timetable_v2_state(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        state = _load_state_from_db(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            lesson_links = _get_lesson_plan_links(cursor)
        finally:
            cursor.close()
        return {"status": "success", "state": state, "lesson_plan_links": lesson_links}
    finally:
        conn.close()


@router.put("/state")
def save_timetable_v2_state(
    payload: TimetableStatePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _replace_state(conn, payload.state)
        return {"status": "success", "message": "Timetable Builder 2.0 state saved to database."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.delete("/state")
def reset_timetable_v2_state(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_timetable_v2_tables(conn)
        cursor = conn.cursor()
        try:
            for table in [
                "timetable2_variants",
                "timetable2_teacher_subjects",
                "timetable2_teacher_unavailability",
                "timetable2_mappings",
                "timetable2_saved_slots",
                "timetable2_saved_master",
                "timetable2_draft_slots",
                "timetable2_teachers",
                "timetable2_subjects",
                "timetable2_rooms",
                "timetable2_classes",
                "timetable2_schedule_days",
                "timetable2_constraints",
            ]:
                cursor.execute(f"DELETE FROM {table}")
            conn.commit()
        finally:
            cursor.close()
        return {"status": "success", "message": "Timetable Builder 2.0 state cleared."}
    finally:
        conn.close()


@router.post("/seed-demo")
def seed_demo_timetable(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        demo_state = build_demo_timetable_state()
        cleanup_demo_timetable_data(conn)
        _replace_state(conn, demo_state)
        lesson_plan_rows = 0
        faculty_seeded = {"faculty": 0, "attendance_rows": 0, "performance_rows": 0}
        try:
            faculty_seeded = seed_demo_faculty_master_and_attendance(conn, demo_state)
        except Exception:
            conn.rollback()
            _replace_state(conn, demo_state)
        try:
            lesson_plan_rows = seed_demo_lesson_plans(conn, demo_state)
        except Exception:
            conn.rollback()
            _replace_state(conn, demo_state)
        return {
            "status": "success",
            "message": "Demo timetable dataset seeded.",
            "summary": {
                "classes": len(demo_state.get("classes", [])),
                "rooms": len(demo_state.get("rooms", [])),
                "subjects": len(demo_state.get("subjects", [])),
                "teachers": len(demo_state.get("teachers", [])),
                "mappings": len(demo_state.get("mappings", [])),
                "saved_timetables": len(demo_state.get("savedTimetables", {})),
                "faculty_master": faculty_seeded.get("faculty", 0),
                "faculty_attendance_rows": faculty_seeded.get("attendance_rows", 0),
                "faculty_performance_rows": faculty_seeded.get("performance_rows", 0),
                "lesson_plans": lesson_plan_rows,
            },
        }
    finally:
        conn.close()


@router.delete("/cleanup-demo")
def cleanup_demo_timetable(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        removed = cleanup_demo_timetable_data(conn)
        return {"status": "success", "message": "Demo timetable data cleaned.", "removed": removed}
    finally:
        conn.close()


@router.get("/live-data")
def get_live_timetable_data(user: dict = Depends(require_roles("admin", "faculty"))):
    """Read school references without replacing the timetable workspace."""
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        classes = [{"id": "live-class-" + str(i), "name": r["Course"], "section": r["Section"] or "", "periods": 6, "size": 40} for i, r in enumerate(cursor.fetchall())]
        cursor.execute("SELECT Course, Section, COUNT(*) AS strength FROM studfulldetails WHERE COALESCE(Deactive, 0) = 0 GROUP BY Course, Section")
        strengths = {(r["Course"], r["Section"] or ""): int(r["strength"]) for r in cursor.fetchall()}
        # Natural reference keys stay stable when school records are added/reordered.
        import hashlib
        for c in classes:
            c["id"] = "live-class-" + hashlib.sha256(json.dumps([c["name"], c["section"]]).encode()).hexdigest()[:24]
            c["size"] = max(1, strengths.get((c["name"], c["section"]), 1))
        faculty = FacultyHRMRouter.get_faculty_list(cursor)
        teachers = [{"id": "live-faculty-" + str(r["Facultyid"]), "name": r.get("FullName") or r.get("Faculty_Name") or str(r["Facultyid"]), "maxDay": 6, "expertise": [], "unavailable": []} for r in faculty if r.get("Active")]
        cursor.execute("SELECT DISTINCT FacultyID, Course, Section, SubjectTitle FROM faculty_performance WHERE SubjectTitle IS NOT NULL AND SubjectTitle <> ''")
        subjects, mappings = {}, []
        for r in cursor.fetchall():
            name = str(r["SubjectTitle"]).strip()
            sid = "live-subject-" + hashlib.sha256(name.encode()).hexdigest()[:24]
            subjects[sid] = {"id": sid, "name": name, "type": "theory", "priority": "flexible", "min": 1, "max": 5, "perDay": 1, "blockSize": 1}
            teacher = next((t for t in teachers if t["id"] == "live-faculty-" + str(r["FacultyID"])), None)
            cls = next((c for c in classes if c["name"] == r["Course"] and c["section"] == (r["Section"] or "")), None)
            if teacher and name not in teacher["expertise"]:
                teacher["expertise"].append(name)
            if teacher and cls:
                mid = "live-map-" + hashlib.sha256(json.dumps([cls["id"], sid, teacher["id"]]).encode()).hexdigest()[:24]
                if not any(m["id"] == mid for m in mappings):
                    mappings.append({"id": mid, "classId": cls["id"], "subjectId": sid, "teacherId": teacher["id"], "roomId": "", "primary": True})
        return {"classes": classes, "teachers": teachers, "subjects": list(subjects.values()), "mappings": mappings}
    finally:
        cursor.close()
        conn.close()
