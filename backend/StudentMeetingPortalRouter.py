"""Audience-specific meeting collaboration. Admin CRUD stays in StudentSupportRouter."""
import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from AuthRouter import get_current_parent, require_roles
from StudentSupportRouter import _get_conn, ensure_support_tables, decode_record, record_history, read_portal_responses as response_rows

router = APIRouter(prefix="/api/student-support", tags=["Meeting Portals"])
teacher_access = require_roles("faculty")

class PortalVersion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notes_revision: int = Field(ge=1)
    response_version: int = Field(ge=0)

class FeedbackPayload(PortalVersion):
    feedback: str = Field(min_length=1, max_length=8000)
    parent_rating: int | None = Field(default=None, ge=1, le=5)
    parent_response: Literal["confirmed", "declined", "no_response"] | None = None

    @model_validator(mode="after")
    def validate_feedback(self):
        if not self.feedback.strip():
            raise ValueError("Feedback cannot be blank")
        return self

class FollowupPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)
    status: Literal["open", "in_progress", "awaiting_parent", "completed"]
    outcome: str = Field(default="", max_length=4000)

    @model_validator(mode="after")
    def validate_outcome(self):
        if self.status == "completed" and not self.outcome.strip():
            raise ValueError("Completed follow-ups require an outcome")
        return self

# Deliberate allowlist: never serialize admin details, private student notes, contact logs or audit snapshots.
PUBLIC_FIELDS = ("id", "stud_id", "student_name", "course", "section", "kind", "title", "teacher",
                 "meeting_date", "start_time", "duration_minutes", "location", "mode", "status",
                 "strengths", "concerns", "parent_summary", "agenda", "next_review", "category",
                 "priority", "attendance", "archived_at", "version", "notes_revision")


def parent_linked(cursor, username, stud_id):
    cursor.execute("SELECT stud_id FROM Parent_Student_Map WHERE parent_username=%s AND stud_id=%s LIMIT 1", (username, stud_id))
    return bool(cursor.fetchone())


def authorized_record(cursor, record_id, user, audience, lock=False):
    cursor.execute("""SELECT r.*, s.Stud_Name AS student_name, s.Course AS course, s.Section AS section
        FROM student_support_records r JOIN studfulldetails s ON s.Stud_ID=r.stud_id
        WHERE r.id=%s AND r.deleted_at IS NULL""" + (" FOR UPDATE" if lock else ""), (record_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Meeting not found")
    record = decode_record(row)
    username = user["username"]
    allowed = parent_linked(cursor, username, record["stud_id"]) if audience == "parent" else record["teacher"].casefold() == username.casefold()
    if not allowed:
        raise HTTPException(404, "Meeting not found")
    return record


def can_update_action(action, record, user, audience):
    if record.get("archived_at"):
        return False
    role = action.get("owner_role", "staff")
    assigned = str(action.get("owner_username") or "").strip()
    return role == audience and (not assigned or assigned.casefold() == user["username"].casefold())


def portal_view(record, responses, user, audience):
    result = {k:record.get(k) for k in PUBLIC_FIELDS}
    result["notes_revision"] = record.get("notes_revision") or 1
    result["actions"] = [{**{k:a.get(k) for k in ("text","owner","due_date","status","outcome","owner_role")},
                           "index":i, "can_update":can_update_action(a,record,user,audience)}
                          for i,a in enumerate(record.get("actions") or [])]
    visible = [dict(r) for r in responses if audience == "teacher" or r["audience"] == "teacher" or r["username"] == user["username"]]
    for r in visible:
        if r.get("acknowledged_at"):
            r["acknowledged_at"] = r["acknowledged_at"].isoformat() + "Z"
    result["responses"] = visible
    result["my_response"] = next((r for r in visible if r["audience"] == audience and r["username"] == user["username"]), {"version":0})
    result["read_only"] = bool(record.get("archived_at"))
    return result


def list_portal(user, audience, stud_id=""):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        cursor = conn.cursor(dictionary=True)
        if audience == "parent" and not parent_linked(cursor,user["username"],stud_id):
            raise HTTPException(403, "Student is not linked to this parent")
        sql = """SELECT r.*, s.Stud_Name AS student_name, s.Course AS course, s.Section AS section
            FROM student_support_records r JOIN studfulldetails s ON s.Stud_ID=r.stud_id
            WHERE r.deleted_at IS NULL"""
        params = []
        if audience == "parent" or stud_id:
            sql += " AND r.stud_id=%s"; params.append(stud_id)
        if audience == "teacher":
            sql += " AND r.teacher=%s"; params.append(user["username"])
        cursor.execute(sql+" ORDER BY r.meeting_date DESC,r.id DESC", tuple(params))
        records = [decode_record(r) for r in cursor.fetchall()]
        return {"status":"success", "meetings":[portal_view(r,response_rows(cursor,r["id"]),user,audience) for r in records]}
    finally:
        conn.close()


@router.get("/parent/students/{stud_id}")
def parent_meetings(stud_id: str, user: dict = Depends(get_current_parent)):
    return list_portal(user,"parent",stud_id)


@router.get("/teacher/records")
def teacher_meetings(stud_id: str = "", user: dict = Depends(teacher_access)):
    return list_portal(user,"teacher",stud_id)


def edit_response(record_id, payload, user, audience, operation):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        conn.start_transaction(isolation_level="READ COMMITTED")
        cursor = conn.cursor(dictionary=True)
        record = authorized_record(cursor,record_id,user,audience,lock=True)
        if record.get("archived_at"):
            raise HTTPException(409,"Archived meetings are read-only")
        if operation != "delete_feedback" and payload.notes_revision != record["notes_revision"]:
            raise HTTPException(409,"Notes changed. Refresh and read the current notes before responding.")
        cursor.execute("INSERT IGNORE INTO student_support_responses (record_id,audience,username) VALUES (%s,%s,%s)", (record_id,audience,user["username"]))
        cursor.execute("SELECT version FROM student_support_responses WHERE record_id=%s AND audience=%s AND username=%s FOR UPDATE", (record_id,audience,user["username"]))
        if cursor.fetchone()["version"] != payload.response_version:
            raise HTTPException(409,"Your response changed. Refresh before trying again.")
        if operation == "feedback":
            if audience == "teacher" and (payload.parent_rating is not None or payload.parent_response is not None):
                raise HTTPException(422,"Only parents can submit parent ratings or confirmations")
            cursor.execute("""UPDATE student_support_responses SET feedback=%s,parent_rating=%s,
                parent_response=COALESCE(%s,parent_response),version=version+1
                WHERE record_id=%s AND audience=%s AND username=%s""",
                (payload.feedback.strip(),payload.parent_rating,payload.parent_response,record_id,audience,user["username"]))
        elif operation == "acknowledged":
            cursor.execute("""UPDATE student_support_responses SET acknowledged_revision=%s,
                acknowledged_at=UTC_TIMESTAMP(),version=version+1 WHERE record_id=%s AND audience=%s AND username=%s""",
                (record["notes_revision"],record_id,audience,user["username"]))
        else:
            cursor.execute("""UPDATE student_support_responses SET feedback=NULL,parent_rating=NULL,version=version+1
                WHERE record_id=%s AND audience=%s AND username=%s""", (record_id,audience,user["username"]))
        rows = response_rows(cursor,record_id)
        own = next(r for r in rows if r["username"] == user["username"] and r["audience"] == audience)
        record_history(cursor,record_id,"portal_"+operation,user,{"audience":audience,"notes_revision":record["notes_revision"],"response":own})
        conn.commit()
        return {"status":"success", "meeting":portal_view(record,rows,user,audience)}
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()


def update_followup(record_id, action_index, payload, user, audience):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        conn.start_transaction(isolation_level="READ COMMITTED")
        cursor = conn.cursor(dictionary=True)
        record = authorized_record(cursor,record_id,user,audience,lock=True)
        if record.get("archived_at"):
            raise HTTPException(409,"Archived meetings are read-only")
        if record["version"] != payload.version:
            raise HTTPException(409,"Meeting changed. Refresh before updating this follow-up.")
        actions = record.get("actions") or []
        if action_index < 0 or action_index >= len(actions):
            raise HTTPException(404,"Follow-up not found")
        if not can_update_action(actions[action_index],record,user,audience):
            raise HTTPException(403,"You can only update follow-ups assigned to you")
        actions[action_index].update(status=payload.status,outcome=payload.outcome.strip())
        cursor.execute("SELECT details FROM student_support_records WHERE id=%s",(record_id,))
        details = json.loads(cursor.fetchone()["details"])
        details["actions"] = actions
        cursor.execute("UPDATE student_support_records SET details=%s,version=version+1,updated_by=%s WHERE id=%s",
                       (json.dumps(details,ensure_ascii=False),user["username"],record_id))
        record["version"] += 1
        record_history(cursor,record_id,"portal_followup",user,{"audience":audience,"action_index":action_index,"action":actions[action_index],"version":record["version"]})
        rows = response_rows(cursor,record_id)
        conn.commit()
        return {"status":"success", "meeting":portal_view(record,rows,user,audience)}
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()


# Separate dependencies intentionally prevent a parent cookie from authorising staff APIs or vice versa.
@router.put("/parent/records/{record_id}/feedback")
def parent_feedback(record_id: int, payload: FeedbackPayload, user: dict = Depends(get_current_parent)):
    return edit_response(record_id,payload,user,"parent","feedback")

@router.put("/teacher/records/{record_id}/feedback")
def teacher_feedback(record_id: int, payload: FeedbackPayload, user: dict = Depends(teacher_access)):
    return edit_response(record_id,payload,user,"teacher","feedback")

@router.post("/parent/records/{record_id}/acknowledge")
def parent_acknowledge(record_id: int, payload: PortalVersion, user: dict = Depends(get_current_parent)):
    return edit_response(record_id,payload,user,"parent","acknowledged")

@router.post("/teacher/records/{record_id}/acknowledge")
def teacher_acknowledge(record_id: int, payload: PortalVersion, user: dict = Depends(teacher_access)):
    return edit_response(record_id,payload,user,"teacher","acknowledged")

@router.delete("/parent/records/{record_id}/feedback")
def parent_delete_feedback(record_id: int, response_version: int = Query(ge=0), user: dict = Depends(get_current_parent)):
    return edit_response(record_id,PortalVersion(notes_revision=1,response_version=response_version),user,"parent","delete_feedback")

@router.delete("/teacher/records/{record_id}/feedback")
def teacher_delete_feedback(record_id: int, response_version: int = Query(ge=0), user: dict = Depends(teacher_access)):
    return edit_response(record_id,PortalVersion(notes_revision=1,response_version=response_version),user,"teacher","delete_feedback")

@router.patch("/parent/records/{record_id}/actions/{action_index}")
def parent_followup(record_id: int, action_index: int, payload: FollowupPayload, user: dict = Depends(get_current_parent)):
    return update_followup(record_id,action_index,payload,user,"parent")

@router.patch("/teacher/records/{record_id}/actions/{action_index}")
def teacher_followup(record_id: int, action_index: int, payload: FollowupPayload, user: dict = Depends(teacher_access)):
    return update_followup(record_id,action_index,payload,user,"teacher")
