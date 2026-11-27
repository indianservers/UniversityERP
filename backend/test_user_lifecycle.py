import os
os.environ.setdefault('ERP_AUTH_SECRET', 'user-lifecycle-tests-only')
import unittest
from contextlib import ExitStack
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
import UserManagementRouter as users
import AuthRouter as auth
from starlette.requests import Request
from starlette.responses import Response


class UserLifecycleTests(unittest.TestCase):
    def test_inactive_parent_cannot_receive_a_login_session(self):
        cursor = MagicMock()
        cursor.fetchone.return_value = {'is_active': 0}
        request = Request({'type': 'http', 'headers': [], 'scheme': 'http', 'path': '/', 'server': ('localhost', 80)})
        response = Response()
        with self.assertRaises(HTTPException) as error:
            auth._create_session(cursor, 'qa_parent', request, response, 'qa_school', 'parent')
        self.assertEqual(error.exception.status_code, 401)
        self.assertFalse(any('INSERT INTO ERP_Sessions' in call.args[0] for call in cursor.execute.call_args_list))
        self.assertNotIn('set-cookie', response.headers)

    def test_invalid_role_username_and_short_password_are_rejected(self):
        for changes in [{'role':'superuser'}, {'username':"x');alert(1);//"}, {'password':'123'}]:
            with self.assertRaises(ValidationError):
                users.CreateUserPayload(**{'username':'qa_test','password':'TestOnly12345','role':'faculty',**changes})

    def test_user_listing_never_creates_demo_accounts(self):
        connection=MagicMock()
        with patch.object(users.database,'get_db_connection',return_value=connection), patch.object(users,'_ensure_users_table'), patch.object(users,'_ensure_user_page_access_table'), patch.object(users,'ensure_sessions_table'), patch.object(users,'seed_default_users') as seed:
            users.list_users({'role':'admin'})
            seed.assert_not_called()

    def test_password_role_and_disable_changes_invalidate_existing_sessions(self):
        for update in [{'password':'NewTestPassword123'}, {'role':'cashier'}, {'is_active':False}]:
            connection=MagicMock()
            cursor=connection.cursor.return_value
            cursor.fetchone.return_value=('qa_target',)
            with ExitStack() as stack:
                stack.enter_context(patch.object(users.database,'get_db_connection',return_value=connection))
                for helper in ['_ensure_users_table','_ensure_user_page_access_table','ensure_sessions_table']:
                    stack.enter_context(patch.object(users,helper))
                users.update_user('qa_target',users.UpdateUserPayload(**update),{'username':'qa_admin','role':'admin'})
            statements=[call.args[0] for call in cursor.execute.call_args_list]
            self.assertIn('DELETE FROM ERP_Sessions WHERE username=%s',statements)
            if 'password' in update or update.get('is_active') is False:
                self.assertIn('DELETE FROM Parent_Device_Tokens WHERE username=%s',statements)

    def test_admin_cannot_disable_or_demote_itself(self):
        for update in [{'is_active':False}, {'role':'staff'}]:
            with self.assertRaises(HTTPException) as error:
                users.update_user('qa_admin',users.UpdateUserPayload(**update),{'username':'qa_admin','role':'admin'})
            self.assertEqual(error.exception.status_code,400)
