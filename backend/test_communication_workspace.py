import json
import base64
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, Mock, patch

from fastapi import HTTPException
from MegaCommunicationRouter import validate_scheduled_at
from WhatsAppFees import send_whatsapp
from UniversityCommunicationRouter import _recipient_can_view


class CommunicationWorkspaceTests(unittest.TestCase):
    @patch('WhatsAppSecrets.decrypt', return_value='test-token')
    @patch('WhatsAppFees.urlopen')
    @patch('WhatsAppFees.settings')
    def test_pdf_upload_then_document_send(self, settings, transport, decrypt):
        settings.return_value = {'api_base_url': 'https://graph.facebook.com/v26.0', 'sender_phone': '12345', 'access_token': 'encrypted', 'allow_pdf': True, 'default_country_code': '91'}
        uploaded, sent = Mock(), Mock()
        uploaded.read.return_value = b'{"id":"media-123"}'
        sent.read.return_value = b'{"messages":[{"id":"message-456"}]}'
        transport.side_effect = [Mock(__enter__=Mock(return_value=uploaded), __exit__=Mock()), Mock(__enter__=Mock(return_value=sent), __exit__=Mock())]
        attachment = {'title': 'test-report.pdf', 'mime_type': 'application/pdf', 'data_url': 'data:application/pdf;base64,' + base64.b64encode(b'%PDF-1.4\nTest').decode()}
        result = send_whatsapp(Mock(), {'mobile_number': '+919618222220', 'rendered_message': 'Test progress report', 'attachment_json': json.dumps({'attachments': [attachment]})})
        self.assertEqual(result, 'message-456')
        upload = transport.call_args_list[0].args[0]
        self.assertTrue(upload.full_url.endswith('/12345/media'))
        self.assertIn(b'%PDF-1.4', upload.data)
        payload = json.loads(transport.call_args_list[1].args[0].data)
        self.assertEqual(payload['document'], {'id': 'media-123', 'caption': 'Test progress report', 'filename': 'test-report.pdf'})
        self.assertEqual(payload['to'], '919618222220')

    def test_schedule_requires_timezone_and_future(self):
        self.assertIsNone(validate_scheduled_at(None))
        for value in (datetime(2020, 1, 1), datetime.now(timezone.utc) - timedelta(seconds=10)):
            with self.assertRaises(HTTPException):
                validate_scheduled_at(value)
        value = datetime.now(timezone(timedelta(hours=5, minutes=30))) + timedelta(days=1)
        self.assertEqual(validate_scheduled_at(value), value.astimezone(timezone.utc).replace(tzinfo=None))

    @patch('WhatsAppSecrets.decrypt', return_value='test-token')
    @patch('WhatsAppFees.urlopen')
    @patch('WhatsAppFees.settings')
    def test_metadata_text_and_provider_ack(self, settings, urlopen, decrypt):
        settings.return_value = {'api_base_url': 'https://graph.facebook.com/v22.0', 'sender_phone': '12345', 'access_token': 'encrypted', 'allow_text': True, 'default_country_code': '91'}
        response = Mock()
        response.read.return_value = b'{"messages":[{"id":"test-message"}]}'
        urlopen.return_value.__enter__.return_value = response
        row = {'mobile_number': '+919618222220', 'rendered_message': 'Generic connection test', 'attachment_json': json.dumps({'student_id': 'test'})}
        self.assertEqual(send_whatsapp(Mock(), row), 'test-message')
        payload = json.loads(urlopen.call_args.args[0].data)
        self.assertEqual(payload['to'], '919618222220')
        self.assertEqual(payload['text']['body'], 'Generic connection test')
        response.read.return_value = b'{}'
        with self.assertRaises(ValueError):
            send_whatsapp(Mock(), row)

    @patch('WhatsAppFees.urlopen')
    @patch('WhatsAppFees.settings')
    def test_media_is_not_silently_dropped(self, settings, urlopen):
        settings.return_value = {'api_base_url': 'https://graph.facebook.com/v22.0', 'sender_phone': '12345', 'access_token': 'encrypted', 'allow_text': True, 'default_country_code': '91'}
        with self.assertRaisesRegex(ValueError, 'Choose a PDF'):
            send_whatsapp(Mock(), {'mobile_number': '+919618222220', 'attachment_json': '{"attachments":[{"title":"report.pdf"}]}'})
        urlopen.assert_not_called()

    def test_direct_recipient_visibility_reuses_tenant_scope(self):
        cursor = MagicMock()
        cursor.fetchone.return_value = {"ok": 1}
        conn = MagicMock()
        row = {"id": 42, "organization_node_id": None}
        self.assertTrue(_recipient_can_view(cursor, row, {"username": "faculty@college", "college_code": "C1"}, conn))
        cursor.execute.assert_called_once()


if __name__ == '__main__':
    unittest.main()
