"""Tenant-scoped exam seating workspace and publication checks."""
from collections import Counter
from datetime import datetime
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from AuthRouter import require_roles
from database import _column_exists, _table_exists, get_db_connection, is_production_safe_mode
from exam_seating import plan

router = APIRouter(prefix="/api/admin/exam-seating", dependencies=[Depends(require_roles("admin"))])


class WorkspaceUpdate(BaseModel):
    revision: int = Field(ge=0)
    action: str
    rooms: list[dict] = Field(max_length=100)
    rules: dict
    session: dict | None = None


def connection():
    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, "Database unavailable.")
    return conn


def initialize(cursor):
    if _table_exists(cursor, "exam_seating_workspace"):
        return
    if is_production_safe_mode():
        raise HTTPException(503, "Exam Seating requires a school database upgrade.")
    ensure_workspace(cursor)


def ensure_workspace(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS exam_seating_workspace (
            id INT PRIMARY KEY, revision INT NOT NULL, payload LONGTEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)
    cursor.execute("INSERT IGNORE INTO exam_seating_workspace VALUES (1, 0, %s)", (
        json.dumps({"rooms": [], "rules": {
            "bench_limit": 2, "paper": {"mode": "required", "zones": ["bench"]},
            "room_use": "compact", "preserve": True,
        }, "sessions": {}}),
    ))


def read(cursor, lock=False):
    cursor.execute("SELECT revision, payload FROM exam_seating_workspace WHERE id = 1" +
                   (" FOR UPDATE" if lock else ""))
    revision, payload = cursor.fetchone()
    return {"revision": revision, **json.loads(payload)}


def roster(cursor):
    active_filter = "WHERE COALESCE(Deactive, 0) = 0" if _column_exists(cursor, "studfulldetails", "Deactive") else ""
    cursor.execute(f"""
        SELECT CAST(Stud_ID AS CHAR), Stud_Name, Course, Section, AdmnNo
        FROM studfulldetails {active_filter}
        ORDER BY Course, Section, Stud_ID
    """)
    return [
        dict(zip(("id", "name", "course", "section", "number"), (value or "" for value in row)))
        for row in cursor.fetchall()
    ]


@router.get("")
def get_workspace():
    with connection() as conn, conn.cursor() as cursor:
        initialize(cursor)
        conn.commit()
        return {**read(cursor), "roster": roster(cursor)}


def validate_setup(rooms, rules):
    ids = set()
    for room in rooms:
        room_id = room["id"]
        if not isinstance(room_id, str) or not room_id or "/" in room_id or room_id in ids or not room["name"].strip():
            raise ValueError("Each classroom needs a unique ID and a name.")
        ids.add(room_id)
        if not isinstance(room["capacity"], int) or not 1 <= room["capacity"] <= 500:
            raise ValueError("Classroom capacity must be between 1 and 500.")
        benches = room["benches"]
        if not isinstance(benches, list) or len(benches) > 200:
            raise ValueError("A classroom can contain up to 200 benches.")
        positions = set()
        bench_ids = set()
        for bench in benches:
            position = (bench["row"], bench["position"])
            if any(not isinstance(n, int) or not 1 <= n <= 200 for n in position):
                raise ValueError("Bench row and position must be between 1 and 200.")
            bench_id = bench["id"]
            if (not isinstance(bench_id, str) or not bench_id or "/" in bench_id
                    or position in positions or bench_id in bench_ids):
                raise ValueError("Each bench in a classroom needs a distinct position and ID.")
            positions.add(position)
            bench_ids.add(bench_id)
            count = bench["count"]
            if not isinstance(count, int) or not 1 <= count <= 10:
                raise ValueError("Each bench must have between 1 and 10 seats.")
            for key in ("blocked", "accessible", "reserved"):
                if any(not isinstance(n, int) or not 1 <= n <= count for n in bench[key]):
                    raise ValueError(f"{key.title()} seats must exist on their bench.")
    for key, lower, upper in (("bench_limit", 1, 10), ("seat_gap", 0, 9), ("empty_benches", 0, 9), ("spare", 0, 500)):
        value = rules.get(key, lower)
        if not isinstance(value, int) or not lower <= value <= upper:
            raise ValueError(f"Invalid value for {key.replace('_', ' ')}.")
    for key in ("paper", "subject", "course", "section"):
        rule = rules.get(key, {})
        if rule.get("mode", "off") not in ("off", "required", "preferred"):
            raise ValueError(f"Invalid {key} rule.")
        zones = rule.get("zones", [])
        if rule.get("mode", "off") != "off" and not zones:
            raise ValueError(f"Choose at least one adjacency for the {key} rule.")
        if any(zone not in ("bench", "side", "front", "diagonal") for zone in zones):
            raise ValueError(f"Invalid {key} adjacency.")
    if rules.get("spare_mode", "off") not in ("off", "preferred", "required"):
        raise ValueError("Invalid spare seat policy.")


def session_times(session):
    start = datetime.fromisoformat(session["start"])
    end = datetime.fromisoformat(session["end"])
    if start.tzinfo or end.tzinfo or end <= start:
        raise ValueError("Enter a local start and end time, with the end after the start.")
    return start, end


def evaluate(workspace, session, students, generate=False):
    start, end = session_times(session)
    groups = session["groups"]
    room_ids = session["room_ids"]
    if len(groups) > 100:
        raise ValueError("A session can contain up to 100 paper groups.")
    selected_rooms = [room for room in workspace["rooms"] if room["id"] in room_ids and not room.get("unavailable")]
    candidates = []
    for group in groups:
        paper = group["paper"].strip()
        if not paper or not group["course"]:
            raise ValueError("Each paper group needs a class and paper name.")
        excluded = set(group.get("excluded", []))
        candidates.extend({
            **student, "paper": paper, "subject": group.get("subject", "").strip() or paper,
            "room": group.get("room", ""),
        } for student in students if student["course"] == group["course"]
            and (not group["section"] or student["section"] == group["section"])
            and student["id"] not in excluded)

    counts = Counter(student["id"] for student in candidates)
    issues = [f"Student {student_id} is enrolled in multiple papers in this session."
              for student_id, count in counts.items() if count > 1]
    if not candidates:
        issues.append("There are no eligible students in this session.")
    if not selected_rooms:
        issues.append("Select at least one available classroom.")
    if set(room_ids) - {room["id"] for room in selected_rooms}:
        issues.append("Deselect classrooms that were removed or marked unavailable.")
    for student_id, needs in session.get("requirements", {}).items():
        if student_id not in counts:
            issues.append(f"Accommodation student {student_id} is outside the roster.")
        if needs.get("exclusive") and not needs.get("room"):
            issues.append(f"Choose a designated separate classroom for student {student_id}.")
    for pair in session.get("pairs", []):
        if len(pair) != 2 or pair[0] == pair[1] or any(item not in counts for item in pair):
            issues.append("Each student pair needs two distinct student IDs from this session.")
    if any(issue.startswith("Each student pair") for issue in issues):
        session = {**session, "pairs": []}
    for other_id, record in workspace["sessions"].items():
        published = record.get("published")
        if other_id == session["id"] or not published:
            continue
        other_start, other_end = session_times(published["session"])
        if start < other_end and other_start < end:
            overlap = set(room_ids) & set(published["used_rooms"])
            issues.extend(f"Room booking overlaps with {published['session']['name']}: {room['name']}."
                          for room in selected_rooms if room["id"] in overlap)
            conflicts = counts.keys() & published["assignments"].keys()
            issues.extend(f"Student {student_id} overlaps with {published['session']['name']}."
                          for student_id in sorted(conflicts))
    unique_students = {student["id"]: student for student in candidates}
    if len(unique_students) * sum(
        bench["count"] for room in selected_rooms for bench in room["benches"]
    ) > 2_000_000:
        raise ValueError("This session is too large to check at once. Split its room and paper groups into smaller sessions.")
    result = plan(selected_rooms, workspace["rules"], session, unique_students, generate and not issues)
    result["issues"] = issues + result["issues"]
    return result


@router.post("")
def update_workspace(update: WorkspaceUpdate):
    if update.action not in {"setup", "save", "generate", "move", "publish"}:
        raise HTTPException(422, "Invalid seating action.")
    try:
        with connection() as conn, conn.cursor() as cursor:
            initialize(cursor)
            conn.commit()
            conn.start_transaction()
            workspace = read(cursor, lock=True)
            revision = workspace.pop("revision")
            if revision != update.revision:
                raise HTTPException(409, "Another administrator saved changes. Reload the workspace and try again.")
            result = None
            if update.action == "setup":
                validate_setup(update.rooms, update.rules)
                workspace.update(rooms=update.rooms, rules=update.rules)
            else:
                session = update.session
                if not session or not session["name"].strip():
                    raise ValueError("Enter an exam session name.")
                record = workspace["sessions"].get(session["id"], {})
                students = roster(cursor)
                result = evaluate(workspace, session, students, update.action == "generate")
                if update.action == "publish" and result["issues"]:
                    raise ValueError(result["issues"][0])
                if update.action == "move":
                    original = record.get("draft") or {**session, "assignments": {}, "locks": []}
                    before = evaluate(workspace, original, students)
                    new_issues = set(result["issues"]) - set(before["issues"])
                    if new_issues:
                        raise ValueError(sorted(new_issues)[0])
                    original_assignments = original.get("assignments", {})
                    for student_id, seat in session["assignments"].items():
                        if original_assignments.get(student_id) != seat and result["assignments"].get(student_id) != seat:
                            raise ValueError("The requested seat conflicts with the current seating rules.")
                if update.action == "publish" and result["unseated"]:
                    raise ValueError("Assign every eligible student before publishing.")
                if update.action == "publish" or (update.action == "generate" and not result["issues"]):
                    session["assignments"] = result["assignments"]
                record["draft"] = session
                if update.action == "publish":
                    record["published"] = {
                        **result, "session": session,
                        "used_rooms": sorted({result["seats"][seat]["room"] for seat in result["assignments"].values()}),
                    }
                workspace["sessions"][session["id"]] = record
            cursor.execute("UPDATE exam_seating_workspace SET revision = %s, payload = %s WHERE id = 1",
                           (revision + 1, json.dumps(workspace, default=str)))
            conn.commit()
            return {**workspace, "revision": revision + 1, "result": result}
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise HTTPException(422, str(exc) or "Invalid seating configuration.") from exc


@router.post("/check")
def check_draft(session: dict):
    try:
        with connection() as conn, conn.cursor() as cursor:
            initialize(cursor)
            conn.commit()
            return evaluate(read(cursor), session, roster(cursor))
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise HTTPException(422, str(exc) or "Invalid exam session.") from exc
