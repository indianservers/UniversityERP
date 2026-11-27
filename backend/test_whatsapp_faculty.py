import unittest
import json
import base64
from unittest.mock import Mock, patch
from fastapi import HTTPException
from MegaCommunicationRouter import QueueCreatePayload, add_to_queue


class FacultyCommunicationTests(unittest.TestCase):
    @patch('MegaCommunicationRouter.ensure_mega_communication_tables')
    @patch('MegaCommunicationRouter.database.get_db_connection')
    def test_bulk_faculty_pdf_is_preserved_per_recipient(self, connect, ensure):
        conn = Mock(); cursor = Mock(); connect.return_value = conn; conn.cursor.return_value = cursor
        cursor.fetchone.return_value = {'Facultyid': 'FAC01'}; cursor.lastrowid = 42
        attachment = json.dumps({'attachments': [{'kind':'file','title':'staff-notice.pdf',
            'mime_type':'application/pdf','data_url':'data:application/pdf;base64,' + base64.b64encode(b'%PDF-1.4\nTest').decode()}]})
        recipients = [dict(faculty_id=identity, recipient_role='faculty', recipient_name=identity,
            mobile_number=mobile, message='Hello '+identity, attachment_json=attachment)
            for identity,mobile in [('FAC01','9000000901'),('FAC02','9000000902')]]
        add_to_queue(self.payload(recipients=recipients), {'role':'admin','username':'qa'})
        inserts = [call.args[1] for call in cursor.execute.call_args_list if 'INSERT INTO mega_communication_queue' in call.args[0]]
        self.assertEqual(len(inserts), 2)
        for index, row in enumerate(inserts):
            self.assertEqual(row[10], 'faculty-FAC0'+str(index+1))
            self.assertEqual(json.loads(row[11]), json.loads(attachment))
            self.assertEqual(row[12], '')
            self.assertEqual(row[18], 'faculty')
    def payload(self, **changes):
        values = dict(audience='faculty', channel='whatsapp', delivery_channels=['whatsapp'],
                      campaign_type='greetings', message='Hello Teacher', workspace_mode='wa_web_style',
                      recipients=[dict(faculty_id='FAC01', recipient_role='faculty', recipient_name='Teacher',
                                       mobile_number='9000000901', message='Hello Teacher')])
        values.update(changes)
        return QueueCreatePayload(**values)

    @patch('MegaCommunicationRouter.ensure_mega_communication_tables')
    @patch('MegaCommunicationRouter.database.get_db_connection')
    def test_faculty_queue_has_own_identity_without_student(self, connect, ensure):
        conn = Mock(); cursor = Mock(); connect.return_value = conn; conn.cursor.return_value = cursor
        cursor.fetchone.return_value = {'Facultyid': 'FAC01'}; cursor.lastrowid = 42
        add_to_queue(self.payload(), {'role': 'admin', 'username': 'qa'})
        insert = next(call for call in cursor.execute.call_args_list if 'INSERT INTO mega_communication_queue' in call.args[0])
        self.assertIn('faculty-FAC01', insert.args[1])
        self.assertEqual(insert.args[1][12], '')  # No student identity.
        conn.commit.assert_called_once()

    @patch('MegaCommunicationRouter.database.get_db_connection')
    def test_student_campaign_and_portal_rejected_before_database(self, connect):
        for changes in ({'campaign_type': 'report'}, {'delivery_channels': ['portal']},
                        {'recipients': [dict(stud_id='C6A01', faculty_id='FAC01')]}):
            with self.assertRaises(HTTPException) as error:
                add_to_queue(self.payload(**changes), {'role': 'admin'})
            self.assertEqual(error.exception.status_code, 400)
        connect.assert_not_called()

    @patch('MegaCommunicationRouter.database.get_db_connection')
    def test_non_admin_cannot_queue_faculty_broadcast(self, connect):
        with self.assertRaises(HTTPException) as error:
            add_to_queue(self.payload(), {'role': 'faculty'})
        self.assertEqual(error.exception.status_code, 403)
        connect.assert_not_called()
