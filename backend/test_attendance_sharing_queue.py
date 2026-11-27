"""Unit tests for attendance queue guards; no provider calls or database writes."""
import ast
import pathlib
import sys
import types
import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import HTTPException

# Load the real guard without bootstrapping the application's database/configuration.
source = pathlib.Path(__file__).with_name('MegaCommunicationRouter.py').read_text(encoding='utf-8')
module = ast.parse(source)
guard = next(node for node in module.body if isinstance(node, ast.FunctionDef) and node.name == '_validate_attendance_target')
namespace = {'HTTPException': HTTPException, 'datetime': datetime}
exec(compile(ast.Module(body=[guard], type_ignores=[]), '<attendance guard>', 'exec'), namespace)
validate = namespace['_validate_attendance_target']

class Cursor:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.sql = []
    def execute(self, sql, args=None):
        self.sql.append((sql, args))
    def fetchone(self):
        return next(self.responses)
    def fetchall(self):
        return next(self.responses)

class AttendanceQueueGuardTests(unittest.TestCase):
    def setUp(self):
        self.payload = SimpleNamespace(source_ref='2026-11-07', scheduled_at=None, audience='parent', channel='whatsapp')
        self.recipient = SimpleNamespace(message='One was absent for II.', mobile_number='919876543210', faculty_id='', stud_id='1', parent_username='parent1', recipient_role='parent')
        # Same contract as the shared sender, isolated so tests cannot invoke it.
        self.provider = types.ModuleType('WhatsAppFees')
        self.provider.normalize_phone = lambda value, country: str(value or '').replace('+', '').replace(' ', '')
        self.patcher = patch.dict(sys.modules, {'WhatsAppFees': self.provider})
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
    def parent_rows(self, preference=None, consent=None):
        return [{'MobileNumber':'919111111111'}, {'Stud_Id':'1'}, {'mobile1':'919876543210','mobile2':'','is_active':1}, {'table':'Parent_Preferences'}, preference, {'table':'Parent_Consents'}, consent or []]
    def test_linked_parent_with_valid_consent(self):
        cursor=Cursor(self.parent_rows({'channel_enabled':1,'attendance_alerts':1,'quiet_hours':''}, [{'consent_status':'accepted'}]))
        validate(cursor,self.payload,self.recipient)
        self.assertTrue(any('stud_attendance_abscents' in sql and 'COALESCE(a.`I`' in sql for sql,_ in cursor.sql))
    def test_unrelated_parent_is_rejected(self):
        with self.assertRaises(HTTPException):
            validate(Cursor([{'MobileNumber':'919111111111'}, {'Stud_Id':'1'}, None]),self.payload,self.recipient)
    def test_opt_out_and_quiet_hours_block_parent(self):
        for prefs in [{'channel_enabled':0,'attendance_alerts':1,'quiet_hours':''}, {'channel_enabled':1,'attendance_alerts':0,'quiet_hours':''}, {'channel_enabled':1,'attendance_alerts':1,'quiet_hours':'22:00-07:00'}]:
            with self.subTest(prefs=prefs), self.assertRaises(HTTPException):
                validate(Cursor(self.parent_rows(prefs)),self.payload,self.recipient)
    def test_declined_consent_blocks_parent(self):
        with self.assertRaises(HTTPException):
            validate(Cursor(self.parent_rows(consent=[{'consent_status':'declined'}])),self.payload,self.recipient)

    def test_sms_uses_sms_preferences_and_consent(self):
        self.payload.channel = 'sms'
        cursor = Cursor(self.parent_rows({'channel_enabled': 1, 'attendance_alerts': 1, 'quiet_hours': ''}))
        validate(cursor, self.payload, self.recipient)
        self.assertTrue(any('sms_enabled AS channel_enabled' in sql for sql, _ in cursor.sql))
        self.assertEqual(cursor.sql[-1][1][-1], 'sms')
    def test_missing_saved_attendance_blocks(self):
        with self.assertRaises(HTTPException):
            validate(Cursor([{'MobileNumber':'919111111111'},None]),self.payload,self.recipient)
    def test_staff_number_must_match_staff_record(self):
        self.payload.audience='faculty'
        self.recipient.faculty_id='F1'
        with self.assertRaises(HTTPException):
            validate(Cursor([{'MobileNo':'919000000000'}]),self.payload,self.recipient)
        validate(Cursor([{'MobileNo':'919876543210'}]),self.payload,self.recipient)
    def test_student_number_must_match_student_record(self):
        self.recipient.recipient_role='student'
        with self.assertRaises(HTTPException):
            validate(Cursor([{'MobileNumber':'919000000000'},{'Stud_Id':'1'}]),self.payload,self.recipient)
    def test_unresolved_placeholder_and_stale_schedule_block(self):
        self.recipient.message='{{Unknown}}'
        with self.assertRaises(HTTPException): validate(Cursor([]),self.payload,self.recipient)
        self.recipient.message='Valid'
        self.payload.scheduled_at=datetime(2026,11,8)
        with self.assertRaises(HTTPException): validate(Cursor([]),self.payload,self.recipient)
if __name__=='__main__': unittest.main()
