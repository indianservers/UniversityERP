import os
os.environ.setdefault('ERP_AUTH_SECRET', 'master-dependencies-tests-only')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
import AdminRouter


class MasterDependencyTests(unittest.IsolatedAsyncioTestCase):
    async def test_course_with_exam_cannot_be_deleted(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.side_effect = [{'Course': 'QA dependency'}, {'cnt': 0}, {'cnt': 0}, {'cnt': 1}]
        with patch.object(AdminRouter.database, 'get_db_connection', return_value=conn):
            with self.assertRaises(HTTPException) as caught:
                await AdminRouter.delete_setting('courses', '123')
        self.assertEqual(caught.exception.status_code, 400)
        self.assertFalse(any(call.args[0].startswith('DELETE') for call in cursor.execute.call_args_list))
        conn.commit.assert_not_called()
