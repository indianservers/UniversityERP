import os
import sqlite3
import hashlib
import hmac
import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("ERP_AUTH_SECRET", "mobile-sms-tests-only")
from fastapi import FastAPI
from fastapi.testclient import TestClient
import MobileSmsRouter as mobile
import SmsBridgeRouter as bridge
import MegaCommunicationRouter as communication
from AuthRouter import get_current_user


class MobileApiTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(mobile.router)
        self.client = TestClient(self.app)

    def test_provider_webhook_requires_signed_normalized_event(self):
        self.app.include_router(communication.router)
        secret = "provider-webhook-test-secret-0123456789"
        body = json.dumps({"queue_id": 17, "channel": "email", "status": "delivered", "provider_message_id": "m-17"}, separators=(",", ":")).encode()
        with patch.dict(os.environ, {"ERP_COMMUNICATION_WEBHOOK_SECRET": secret}):
            self.assertEqual(self.client.post("/api/mega-communication/provider/webhook", content=body).status_code, 401)
            signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
            connection = MagicMock()
            cursor = connection.cursor.return_value
            cursor.fetchone.return_value = {"id": 17}
            with patch.object(communication.database, "get_db_connection", return_value=connection):
                response = self.client.post("/api/mega-communication/provider/webhook", content=body, headers={"X-ERP-Signature": signature})
            self.assertEqual(response.status_code, 200)
            self.assertIn("delivered", response.text)
            self.assertGreaterEqual(connection.commit.call_count, 1)

    def test_requires_admin(self):
        self.assertEqual(self.client.post("/api/mobile/sms/students", json={}).status_code, 401)
        async def faculty():
            return {"role": "faculty"}
        self.app.dependency_overrides[get_current_user] = faculty
        self.assertEqual(self.client.post("/api/mobile/sms/students", json={}).status_code, 403)

    def test_bulk_cohort_is_complete_beyond_a_display_page(self):
        async def admin():
            return {"role": "admin"}
        self.app.dependency_overrides[get_current_user] = admin
        records = [{"Stud_ID": str(i), "MobileNumber": "", "Address": "private"} for i in range(275)]
        with patch.object(mobile, "search_students", return_value={"total_count": 275, "data": records}):
            result = self.client.post("/api/mobile/sms/recipients", json={"Course": "VI", "Section": "A"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(result.json()["data"]), 275)
        self.assertEqual(result.json()["data"][-1]["Stud_ID"], "274")
        self.assertNotIn("Address", result.json()["data"][0])
        with patch.object(mobile, "search_students", return_value={"total_count": 10001, "data": []}):
            self.assertEqual(self.client.post("/api/mobile/sms/recipients", json={}).status_code, 413)

    def test_channel_readiness_never_exposes_provider_credentials(self):
        connection = MagicMock()
        connection.cursor.return_value.fetchone.return_value = {"sender_phone": "123", "access_token": "private-token"}
        with patch.object(mobile.database, "get_db_connection", return_value=connection):
            result = mobile.channels()
        self.assertTrue(result["whatsapp_business_configured"])
        self.assertNotIn("private-token", str(result))

    def test_group_and_whatsapp_routes_reject_anonymous_requests(self):
        for path in ("/groups", "/channels"):
            self.assertEqual(self.client.get("/api/mobile/sms" + path).status_code, 401)
        self.assertEqual(self.client.post("/api/mobile/sms/recipients", json={}).status_code, 401)

    def test_contact_correction_does_not_overwrite_a_concurrent_edit(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchone.return_value = {"MobileNumber": "+919000000001"}
        with patch.object(mobile.database, "get_db_connection", return_value=connection):
            with self.assertRaises(Exception) as error:
                mobile.correct_contact("student", mobile.ContactCorrection(mobile_number="+919000000002", expected_mobile=""), {"role": "admin"})
        self.assertEqual(error.exception.status_code, 409)
        self.assertFalse(any(call.args[0].lstrip().startswith("UPDATE") for call in cursor.execute.call_args_list))
        connection.rollback.assert_called_once()

    def test_fee_enrichment_keeps_zero_due_students_in_the_roster(self):
        with patch.object(mobile, "search_students", return_value={"total_count": 2, "data": [{"Stud_ID": "one"}, {"Stud_ID": "two"}]}), patch.object(mobile, "get_meta", return_value={"current_academic_year": "2026-2027"}), patch.object(mobile, "fee_head_balances", return_value={}), patch.object(mobile, "preview_fee_reminders", return_value={"rows": [{"Stud_ID": "one", "balance": 2500, "fee_heads": "Tuition"}]}):
            result = mobile.bulk_recipients({}, True, {"role": "admin"})
        self.assertEqual([row["balance"] for row in result["data"]], [2500, 0])
        self.assertEqual(len(result["data"]), 2)

    def test_student_projection_pagination_and_bounds(self):
        async def admin():
            return {"role": "admin"}
        self.app.dependency_overrides[get_current_user] = admin
        records = [{"Stud_ID": str(i), "Stud_Name": "Student", "Student_Aadhar_Number": "private", "Address": "private"} for i in range(4)]
        with patch.object(mobile, "search_students", return_value={"total_count": 4, "data": records}) as search:
            response = self.client.post("/api/mobile/sms/students?offset=1&limit=2", json={"Course": "1"})
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertEqual([r["Stud_ID"] for r in data["data"]], ["1", "2"])
            self.assertEqual(data["total_count"], 4)
            self.assertNotIn("Address", data["data"][0])
            self.assertNotIn("Student_Aadhar_Number", data["data"][0])
            search.assert_called_once_with({"Course": "1"})
        for query in ("offset=-1", "limit=251", "limit=0"):
            self.assertEqual(self.client.post("/api/mobile/sms/students?" + query, json={}).status_code, 422)


class BridgeAckTests(unittest.IsolatedAsyncioTestCase):
    async def test_live_message_queues_for_phone_connected_to_another_worker(self):
        payload = bridge.QueueSmsPayload(require_live=True, recipients=[
            bridge.SmsRecipientPayload(mobile_number="+919000000001", message_body="Test")
        ])
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchall.return_value = [{"device_key": "remote-phone", "capabilities_json": '{"live_send":true}'}]
        cursor.fetchone.return_value = {"message_uuid": "queued-message", "batch_id": "batch", "status": "queued"}
        with patch.object(bridge.database, "get_db_connection", return_value=connection), \
             patch.object(bridge, "_ensure_bridge_tables"), \
             patch.object(bridge.bridge_manager, "broadcast_admin", new_callable=AsyncMock), \
             patch.object(bridge, "_dispatch_pending_messages", new_callable=AsyncMock) as dispatch:
            result = await bridge.queue_messages(payload, {"role": "admin", "username": "admin"})
        self.assertEqual(result["device_key"], "remote-phone")
        self.assertEqual(result["status_breakdown"], {"queued": 1})
        self.assertTrue(any('"live_web_send": true' in str(call.args) for call in cursor.execute.call_args_list))
        dispatch.assert_not_awaited()

    async def test_same_mobile_request_returns_existing_messages_without_reinserting(self):
        import hashlib
        import json
        payload = bridge.QueueSmsPayload(client_request_id="batch-one/0", recipients=[bridge.SmsRecipientPayload(mobile_number="+919000000001", message_body="Test")])
        fingerprint = hashlib.sha256(json.dumps(payload.model_dump(exclude={"client_request_id", "batch_label", "require_live"}), sort_keys=True, ensure_ascii=True).encode()).hexdigest()
        connection = MagicMock(); cursor = connection.cursor.return_value
        cursor.fetchone.side_effect = [{"db": "school"}, {"acquired": 1}]
        cursor.fetchall.return_value = [{"message_uuid": "existing", "batch_id": "same", "status": "delivered", "metadata_json": json.dumps({"client_payload_hash": fingerprint})}]
        with patch.object(bridge.database, "get_db_connection", return_value=connection), patch.object(bridge, "_ensure_bridge_tables"), patch.object(bridge, "_get_default_device_key", return_value="phone"):
            result = await bridge.queue_messages(payload, {"role": "admin", "username": "admin"})
        self.assertTrue(result["reused"])
        self.assertEqual(result["queued_count"], 1)
        self.assertFalse(any("INSERT" in call.args[0] for call in cursor.execute.call_args_list))

    async def test_reusing_request_identifier_for_changed_messages_is_rejected(self):
        connection = MagicMock(); cursor = connection.cursor.return_value
        cursor.fetchone.side_effect = [{"db": "school"}, {"acquired": 1}]
        cursor.fetchall.return_value = [{"metadata_json": '{"client_payload_hash":"different"}'}]
        payload = bridge.QueueSmsPayload(client_request_id="batch-one/0", recipients=[bridge.SmsRecipientPayload(message_body="Changed")])
        with patch.object(bridge.database, "get_db_connection", return_value=connection), patch.object(bridge, "_ensure_bridge_tables"), patch.object(bridge, "_get_default_device_key", return_value="phone"):
            with self.assertRaises(Exception) as error:
                await bridge.queue_messages(payload, {"role": "admin", "username": "admin"})
        self.assertEqual(error.exception.status_code, 409)
        connection.rollback.assert_called_once()

    async def test_ack_is_device_and_attempt_scoped(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchone.return_value = None
        with patch.object(bridge.database, "get_db_connection", return_value=connection), patch.object(bridge, "_ensure_bridge_tables"), patch.object(bridge.bridge_manager, "broadcast_admin", new_callable=AsyncMock):
            await bridge._handle_mobile_ack("phone-a", {"message_uuid": "message", "status": "delivered", "retry_count": 2})
        sql, params = cursor.execute.call_args_list[0].args
        self.assertIn("WHERE message_uuid = %s AND device_key = %s AND retry_count = %s", sql)
        self.assertEqual(params[-3:], ("message", "phone-a", 2))
        connection.commit.assert_called_once()

    async def test_foreign_stale_and_regressive_acks_cannot_change_message(self):
        db = sqlite3.connect(":memory:")
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE sms_bridge_messages (
            message_uuid TEXT, device_key TEXT, status TEXT, retry_count INTEGER,
            ack_code TEXT, ack_message TEXT, device_message_id TEXT,
            accepted_at TEXT, sent_at TEXT, delivered_at TEXT, failed_at TEXT)""")
        db.execute("INSERT INTO sms_bridge_messages (message_uuid, device_key, status, retry_count) VALUES ('message','phone-a','dispatched',2)")
        cursor = db.cursor()
        adapter = MagicMock()
        adapter.cursor.return_value.execute.side_effect = lambda sql, args=(): cursor.execute(sql.replace("%s", "?"), args)
        adapter.cursor.return_value.fetchone.side_effect = lambda: (lambda row: dict(row) if row else None)(cursor.fetchone())
        adapter.commit.side_effect = db.commit
        adapter.rollback.side_effect = db.rollback
        with patch.object(bridge.database, "get_db_connection", return_value=adapter), patch.object(bridge, "_ensure_bridge_tables"), patch.object(bridge.bridge_manager, "broadcast_admin", new_callable=AsyncMock):
            async def ack(phone, status, attempt):
                await bridge._handle_mobile_ack(phone, {"message_uuid": "message", "status": status, "retry_count": attempt})
                return db.execute("SELECT status FROM sms_bridge_messages").fetchone()[0]
            self.assertEqual(await ack("phone-b", "delivered", 2), "dispatched")
            self.assertEqual(await ack("phone-a", "delivered", 1), "dispatched")
            self.assertEqual(await ack("phone-a", "sent", 2), "sent")
            self.assertEqual(await ack("phone-a", "accepted", 2), "sent")
            self.assertEqual(await ack("phone-a", "delivered", 2), "delivered")
            self.assertEqual(await ack("phone-a", "failed", 2), "delivered")
        db.close()


class BirthdayPreviewTests(unittest.TestCase):
    def test_iso_and_legacy_birthdays_respect_class_and_active_filters(self):
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        db.execute('CREATE TABLE studfulldetails (Stud_ID TEXT,Stud_Name TEXT,Course TEXT,Section TEXT,MobileNumber TEXT,DOB TEXT,Father_Name TEXT,Mother_Name TEXT,Deactive INTEGER)')
        for sid, dob, course, active in [('iso', '2013-11-13', 'MOCK', 0), ('legacy', '13-11-2014', 'MOCK', 0), ('other-day', '2013-11-14', 'MOCK', 0), ('other-class', '2013-11-13', 'OTHER', 0), ('inactive', '2013-11-13', 'MOCK', 1)]:
            db.execute('INSERT INTO studfulldetails VALUES (?,?,?,?,?,?,?,?,?)', (sid, sid, course, 'A', '', dob, '', '', active))
        cursor = db.cursor()
        adapter = MagicMock()
        adapter.cursor.return_value.execute.side_effect = lambda sql, args=(): cursor.execute(sql.replace('%s', '?'), args)
        adapter.cursor.return_value.fetchall.side_effect = lambda: [dict(row) for row in cursor.fetchall()]
        with patch.object(communication.database, 'get_db_connection', return_value=adapter), patch.object(communication, 'ensure_student_deactive_column'), patch.object(communication, '_attach_parent_contacts', side_effect=lambda cur, rows, audience: rows):
            result = communication.preview_greetings(kind='birthday', on_date='2026-11-13', course='MOCK', section='A', audience='student', user={'role': 'admin'})
        self.assertEqual({row['Stud_ID'] for row in result['rows']}, {'iso', 'legacy'})
        db.close()


if __name__ == "__main__":
    unittest.main()
