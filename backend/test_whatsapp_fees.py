import io
import json
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
import WhatsAppFees as wa


class WhatsAppFeeTests(unittest.TestCase):
    def config(self):
        return {'api_base_url':'https://graph.facebook.com/v23.0', 'sender_phone':'123456', 'access_token':'private-test-token', 'default_country_code':'+91', 'allow_text':1, 'fee_options_json':json.dumps({'payment_template':'fee_received','pending_template':'fee_due'})}

    def cursor(self):
        cursor = Mock()
        cursor.fetchone.return_value = self.config()
        return cursor

    def test_phone_normalization_rejects_multiple_recipients(self):
        self.assertEqual(wa.normalize_phone('9876543210', '+91'), '919876543210')
        self.assertEqual(wa.normalize_phone('+44 7911 123456', '+91'), '447911123456')
        with self.assertRaises(ValueError): wa.normalize_phone('9876543210,9123456789', '+91')

    def test_unconfigured_schools_do_not_queue_automatic_notifications(self):
        cursor = self.cursor()
        config = self.config(); config['access_token'] = ''
        cursor.fetchone.return_value = config
        self.assertIsNone(wa.enqueue_fee(cursor, '1', 'payment', ['Student', '100', '1'], '1', 'admin'))
        self.assertEqual(cursor.execute.call_count, 1)

    @patch('WhatsAppFees.urlopen')
    def test_payment_uses_approved_template_and_ordered_values(self, transport):
        transport.return_value.__enter__.return_value = io.BytesIO(b'{"messages":[{"id":"wamid.test"}]}')
        row = {'mobile_number':'9876543210','attachment_json':json.dumps({'fee_event':'payment','parameters':['Student','500.00','101']})}
        self.assertEqual(wa.send_whatsapp(self.cursor(),row),'wamid.test')
        request = transport.call_args.args[0]
        payload = json.loads(request.data)
        self.assertEqual(payload['template']['name'],'fee_received')
        self.assertEqual([p['text'] for p in payload['template']['components'][0]['parameters']],['Student','500.00','101'])
        self.assertEqual(payload['to'],'919876543210')

    @patch('WhatsAppFees.urlopen')
    def test_missing_template_does_not_send(self, transport):
        cursor=self.cursor(); config=self.config();config['fee_options_json']='{}';cursor.fetchone.return_value=config
        with self.assertRaisesRegex(ValueError,'approved'): wa.send_whatsapp(cursor,{'mobile_number':'9876543210','attachment_json':'{"fee_event":"pending","parameters":[]} '})
        transport.assert_not_called()

    @patch('WhatsAppFees.urlopen')
    def test_provider_failure_does_not_expose_response_or_token(self, transport):
        transport.side_effect=HTTPError('https://graph.facebook.com',401,'secret provider details',{},None)
        with self.assertRaisesRegex(ValueError,'HTTP 401') as exc: wa.send_whatsapp(self.cursor(),{'mobile_number':'9876543210','rendered_message':'Connection test'})
        self.assertNotIn('private-test-token',str(exc.exception))
        self.assertNotIn('secret provider',str(exc.exception))

    @patch('WhatsAppFees.send_whatsapp',side_effect=ValueError('Rejected'))
    def test_failed_send_is_recorded_for_queue_retry(self, send):
        conn=Mock();cursor=conn.cursor.return_value;cursor.fetchone.return_value={'id':8,'status':'waiting'}
        self.assertEqual(wa.dispatch_fee(conn,8),'failed')
        self.assertTrue(any("status='failed'" in c.args[0] for c in cursor.execute.call_args_list))
        conn.commit.assert_called_once()

    @patch('WhatsAppFees.send_whatsapp')
    def test_already_sent_is_not_sent_again(self, send):
        conn=Mock();conn.cursor.return_value.fetchone.return_value={'id':8,'status':'sent'}
        self.assertEqual(wa.dispatch_fee(conn,8),'sent');send.assert_not_called()

    @patch('WhatsAppFees.urlopen')
    def test_token_is_not_forwarded_to_custom_host(self, transport):
        cursor=self.cursor();config=self.config();config['api_base_url']='https://example.com';cursor.fetchone.return_value=config
        with self.assertRaises(ValueError): wa.send_whatsapp(cursor,{'mobile_number':'9876543210'})
        transport.assert_not_called()

if __name__ == '__main__': unittest.main()
