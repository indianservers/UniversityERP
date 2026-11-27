"""Run real MySQL support workflow against a newly created disposable local database."""
import os
import sys
import uuid
from pathlib import Path
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ.setdefault("ERP_AUTH_SECRET", "student-support-local-integration")
import database
import mysql.connector
from fastapi import FastAPI
from fastapi.testclient import TestClient
import StudentSupportRouter as support

config = database.refresh_db_config()
if config["host"] not in ("localhost", "127.0.0.1"):
    raise RuntimeError("Integration check requires local MySQL")
name = "qa_support_" + uuid.uuid4().hex[:16]
server = mysql.connector.connect(**{k: config[k] for k in ("host", "port", "user", "password")})
cur = server.cursor()
cur.execute(f"CREATE DATABASE `{name}` CHARACTER SET utf8mb4")
config = {**config, "database": name}
def connect(): return mysql.connector.connect(**config)
try:
    conn = connect(); cursor = conn.cursor()
    cursor.execute("CREATE TABLE studfulldetails (Stud_ID VARCHAR(45) PRIMARY KEY, Stud_Name VARCHAR(180), Course VARCHAR(60), Section VARCHAR(30), BloodGroup VARCHAR(30))")
    cursor.execute("CREATE TABLE Exams_Marks (Stud_ID VARCHAR(45), AcademicYear VARCHAR(45))")
    cursor.executemany("INSERT INTO studfulldetails VALUES (%s,%s,%s,%s,%s)", [("S1","Student One","6","A",""),("S2","Student Two","7","B","")]); conn.commit()
    support.ensure_student_wellbeing_tables(conn)
    cursor.execute("INSERT INTO grievance_tickets (stud_id,title,status) VALUES ('S1','Academic support','open')")
    grievance_id = cursor.lastrowid; conn.commit(); conn.close()
    app = FastAPI(); app.include_router(support.router)
    app.dependency_overrides[support.access] = lambda: {"username":"qa","role":"admin"}
    with patch.object(support,"_get_conn",side_effect=connect), TestClient(app) as client:
        payload = dict(stud_id="S1",title="Term review",meeting_date="2026-11-06",teacher="teacher1",grievance_id=grievance_id,
            strengths="Reading improved",student_feedback="Need help with fractions",internal_notes="Staff-only observation",
            start_time="09:00",duration_minutes=30,category="academic",priority="high",agenda="Discuss fractions",
            parent_response="confirmed",attendance="present",acknowledged_by="Parent One",acknowledged_on="2026-11-06",parent_rating=4,
            contacts=[dict(occurred_at="2026-11-05T10:00",channel="phone",result="contacted",notes="Parent confirmed")],
            actions=[dict(text="Fractions practice",owner="teacher1",due_date="2026-11-01")])
        created = client.post("/api/student-support/records",json=payload); assert created.status_code == 200, created.text
        record_id = created.json()["record_id"]
        payload["version"] = created.json()["version"]
        detail = client.get(f"/api/student-support/records/{record_id}")
        assert detail.status_code == 200 and detail.json()["record"]["parent_rating"] == 4
        overlapping = client.post("/api/student-support/records",json={**payload,"start_time":"09:15"})
        assert overlapping.status_code == 409, overlapping.text
        assert client.get("/api/student-support/records?q=fractions&priority=high&status=scheduled&date_from=2026-11-06&date_to=2026-11-06").json()["records"][0]["id"] == record_id
        assert client.get("/api/student-support/records?priority=urgent").json()["records"] == []
        assert client.get("/api/student-support/records?date_from=2026-11-07").json()["records"] == []
        assert client.get("/api/student-support/records?date_from=bad").status_code == 422
        assert client.get("/api/student-support/records?date_from=2026-11-07&date_to=2026-11-01").status_code == 400
        # Adjacent appointments are valid and do not collide at the boundary.
        adjacent = client.post("/api/student-support/records",json={**payload,"start_time":"09:30"})
        assert adjacent.status_code == 200, adjacent.text
        adjacent_id = adjacent.json()["record_id"]
        assert client.delete(f"/api/student-support/records/{adjacent_id}?version=1").status_code == 200
        rows = client.get("/api/student-support/records",params={"stud_id":"S1","teacher":"teacher1","course":"6","section":"A"}).json()["records"]
        assert len(rows) == 1 and rows[0]["student_feedback"] == payload["student_feedback"]
        assert rows[0]["actions"][0]["status"] == "open"
        assert client.get("/api/student-support/records?stud_id=S2").json()["records"] == []
        assert client.get("/api/student-support/records?course=7").json()["records"] == []
        assert client.get("/api/student-support/records?teacher=other").json()["records"] == []
        # Closing a meeting must preserve its unfinished follow-up.
        payload["status"] = "completed"
        updated = client.put(f"/api/student-support/records/{record_id}",json=payload)
        assert updated.status_code == 200, updated.text
        stale = client.put(f"/api/student-support/records/{record_id}",json=payload)
        assert stale.status_code == 409, stale.text
        payload["version"] = updated.json()["version"]
        assert client.get("/api/student-support/records").json()["records"][0]["actions"][0]["status"] == "open"
        payload["actions"][0].update(status="completed",outcome="Worksheet reviewed; accuracy improved")
        updated = client.put(f"/api/student-support/records/{record_id}",json=payload)
        assert updated.status_code == 200, updated.text
        stale = client.put(f"/api/student-support/records/{record_id}",json=payload)
        assert stale.status_code == 409, stale.text
        payload["version"] = updated.json()["version"]
        invalid = client.post("/api/student-support/records",json={**payload,"stud_id":"S2"})
        assert invalid.status_code == 400, invalid.text
        assert client.post("/api/student-support/records",json={**payload,"stud_id":"MISSING","grievance_id":None}).status_code == 404
        assert client.put("/api/student-support/records/99999",json=payload).status_code == 404
        feedback = client.post("/api/student-support/records",json={**payload,"kind":"feedback","title":"Individual feedback"})
        assert feedback.status_code == 200
        history = client.get(f"/api/student-support/records/{record_id}/history").json()["history"]
        assert [h["action"] for h in history] == ["updated","updated","created"]
        assert history[0]["snapshot"]["actions"][0]["status"] == "completed"
        # Contact-attempt nested CRUD: create/read above, update/delete below.
        contact_record = client.get(f"/api/student-support/records/{record_id}").json()["record"]
        contact_record["contacts"][0]["notes"] = "Parent requested another review"
        assert client.put(f"/api/student-support/records/{record_id}",json=contact_record).status_code == 200
        contact_record = client.get(f"/api/student-support/records/{record_id}").json()["record"]
        assert contact_record["contacts"][0]["notes"] == "Parent requested another review"
        contact_record["contacts"] = []
        assert client.put(f"/api/student-support/records/{record_id}",json=contact_record).status_code == 200
        assert client.get(f"/api/student-support/records/{record_id}").json()["record"]["contacts"] == []

    # Verify the actual 360 endpoint, with unrelated legacy modules stubbed for this minimal QA schema.
    import StudentDetailedViewRouter as profile
    from AuthRouter import get_current_user
    app.include_router(profile.router)
    app.dependency_overrides[get_current_user] = lambda: {"username":"qa","role":"admin"}
    with patch.object(database,"get_db_connection",side_effect=connect), patch.object(profile,"ensure_exams_academic_year_columns"), patch.object(profile,"resolve_attendance_academic_year",return_value="2026-27"), patch.object(profile.traceback,"print_exc"), TestClient(app) as client:
        response = client.get("/api/studentDetailedView/profile/S1?academic_year=2026-27")
        assert response.status_code == 200, response.text
        assert len(response.json()["data"]["parent_engagement"]["support_records"]) == 2
        app.dependency_overrides[get_current_user] = lambda: {"username":"parent1","role":"parent"}
        response = client.get("/api/studentDetailedView/profile/S1?academic_year=2026-27")
        assert response.json()["data"]["parent_engagement"]["support_records"] == []
    def profile_ids(client, student):
        app.dependency_overrides[get_current_user] = lambda: {"username":"qa","role":"admin"}
        with patch.object(database,"get_db_connection",side_effect=connect), patch.object(profile,"ensure_exams_academic_year_columns"), patch.object(profile,"resolve_attendance_academic_year",return_value="2026-27"), patch.object(profile.traceback,"print_exc"):
            response = client.get(f"/api/studentDetailedView/profile/{student}?academic_year=2026-27")
            assert response.status_code == 200, response.text
            return {r["id"] for r in response.json()["data"]["parent_engagement"]["support_records"]}

    # Exercise the same reader used by the Student 360 profile endpoint.
    conn = connect(); cursor = conn.cursor(dictionary=True)
    profile_rows = support.read_support_records(cursor,stud_id="S1")
    assert len(profile_rows) == 2
    assert all(r["grievance_id"] == grievance_id for r in profile_rows)
    assert profile_rows[0]["actions"][0]["outcome"] == "Worksheet reviewed; accuracy improved"
    cursor.close(); conn.close()
    with patch.object(support,"_get_conn",side_effect=connect), TestClient(app) as client:
        slot = dict(stud_id="S2",title="Appointment",meeting_date="2026-11-09",teacher="slot-teacher",start_time="15:00",duration_minutes=30)
        created = client.post("/api/student-support/records",json=slot)
        assert created.status_code == 200, created.text
        slot_id = created.json()["record_id"]
        assert client.post(f"/api/student-support/records/{slot_id}/archive",json={"version":1}).status_code == 200
        assert client.put(f"/api/student-support/records/{slot_id}",json={**slot,"version":2}).status_code == 409
        assert slot_id in profile_ids(client,"S2")  # Archives remain part of student history.
        assert any(r["id"] == slot_id for r in client.get("/api/student-support/records?scope=archived").json()["records"])
        assert not any(r["id"] == slot_id for r in client.get("/api/student-support/records").json()["records"])
        occupant = client.post("/api/student-support/records",json=slot)
        assert occupant.status_code == 200
        assert client.post(f"/api/student-support/records/{slot_id}/restore",json={"version":2}).status_code == 409
        occupant_id = occupant.json()["record_id"]
        assert client.delete(f"/api/student-support/records/{occupant_id}?version=1").status_code == 200
        assert client.post(f"/api/student-support/records/{slot_id}/restore",json={"version":2}).status_code == 200
        assert client.delete(f"/api/student-support/records/{slot_id}?version=2").status_code == 409
        assert client.delete(f"/api/student-support/records/{slot_id}?version=3").status_code == 200
        assert slot_id not in profile_ids(client,"S2")
        assert any(r["id"] == slot_id for r in client.get("/api/student-support/records?scope=deleted").json()["records"])
        assert not any(r["id"] == slot_id for r in client.get("/api/student-support/records").json()["records"])
        assert client.post(f"/api/student-support/records/{slot_id}/restore",json={"version":4}).status_code == 200
        assert slot_id in profile_ids(client,"S2")
        assert client.post(f"/api/student-support/records/{slot_id}/restore",json={"version":5}).status_code == 409
        assert client.get("/api/student-support/records/999999/history").status_code == 404
        assert client.get("/api/student-support/records/999999").status_code == 404
        assert client.delete("/api/student-support/records/999999?version=1").status_code == 404
        lifecycle_history = client.get(f"/api/student-support/records/{slot_id}/history").json()["history"]
        assert [h["action"] for h in lifecycle_history] == ["restored","deleted","restored","archived","created"]
        assert lifecycle_history[1]["snapshot"]["deleted_at"] is not None
        assert lifecycle_history[0]["snapshot"]["deleted_at"] is None
        # Two simultaneous bookings must not both claim the same teacher slot.
        concurrent_payload = {**slot,"teacher":"concurrency-teacher"}
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: client.post("/api/student-support/records",json=concurrent_payload), range(2)))
        assert sorted(r.status_code for r in results) == [200,409], [(r.status_code,r.text) for r in results]
    print("PASS: real MySQL meeting and contact CRUD; appointment collisions including concurrent bookings; stale edits; filters; audit history; archive/trash/restore; Student 360 API; private-note access")

finally:
    cur.execute(f"DROP DATABASE `{name}`")
    cur.close(); server.close()
    print("Removed disposable QA database")
