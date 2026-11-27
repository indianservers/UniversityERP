import unittest
from unittest.mock import patch, MagicMock
import email_service as mail


class EmailTests(unittest.TestCase):
    def test_brand_and_escaped_canonical_link(self):
        message = mail.render_message('owner@example.com', 'Update', '<script>unsafe</script>', relative_link='/SignupStatus.html#status:token')
        self.assertEqual(str(message['From']), 'BestSchool <info@bestschool.app>')
        self.assertIn('https://bestschool.app/SignupStatus.html#status:token', message.get_body(preferencelist=('plain',)).get_content())
        self.assertIn('&lt;script&gt;', message.get_body(preferencelist=('html',)).get_content())

    def test_untrusted_links_and_addresses(self):
        for link in ('//besterp.app/reset', 'https://evil.test', '/\\evil.test'):
            with self.assertRaises(ValueError):
                mail.render_message('owner@example.com', 'Update', 'Body', relative_link=link)
        with self.assertRaises(ValueError):
            mail.render_message('owner@example.com\nBcc: other@example.com', 'Update', 'Body')

    @patch.dict('os.environ', {'SES_SMTP_USERNAME': 'mock-user', 'SES_SMTP_PASSWORD': 'mock-password'})
    @patch('email_service.smtplib.SMTP')
    def test_required_tls_and_authentication(self, smtp):
        smtp.return_value.__enter__.return_value.noop.return_value = (250, b'OK')
        self.assertTrue(mail.verify_authentication())
        smtp.return_value.starttls.assert_called_once()
        smtp.return_value.login.assert_called_once_with('mock-user', 'mock-password')

    @patch('email_service.connection')
    def test_rejection_surfaces(self, connect):
        connect.return_value.__enter__.return_value.send_message.return_value = {'owner@example.com': (550, b'rejected')}
        with self.assertRaises(RuntimeError):
            mail.send_email('owner@example.com', 'Update', 'Body')


if __name__ == '__main__':
    unittest.main()
