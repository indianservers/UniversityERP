import os
os.environ.setdefault('ERP_AUTH_SECRET','transport-capacity-tests-only')
import unittest
from unittest.mock import MagicMock,patch
from fastapi import HTTPException
import TransportRouter as transport

class TransportCapacityTests(unittest.TestCase):
    def run_assignment(self,occupied):
        conn=MagicMock();cursor=conn.cursor.return_value
        cursor.fetchone.side_effect=[(1,),('RouteA',),(1,),(1,),(1,),(occupied,)]
        payload=transport.AssignmentPayload(stud_id='QA',in_route_no='RouteA',in_stop='Stop')
        with patch.object(transport,'_get_conn',return_value=conn):
            if occupied:
                with self.assertRaises(HTTPException) as caught:transport.upsert_assignment(payload,{'role':'admin'})
                self.assertEqual(caught.exception.status_code,409)
                self.assertFalse(any('INSERT INTO transport_transport' in call.args[0] for call in cursor.execute.call_args_list))
                conn.rollback.assert_called_once()
            else:
                self.assertEqual(transport.upsert_assignment(payload,{'role':'admin'})['status'],'success')
                conn.commit.assert_called_once()
        conn.close.assert_called_once()
    def test_full_route_rejects_new_occupant(self):self.run_assignment(1)
    def test_free_route_accepts_new_occupant(self):self.run_assignment(0)
