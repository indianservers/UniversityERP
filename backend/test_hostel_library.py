import os
os.environ.setdefault('ERP_AUTH_SECRET','hostel-library-unit-tests-only')
import json
import unittest
from unittest.mock import MagicMock,patch
from fastapi import HTTPException
from pydantic import ValidationError
from mysql.connector import IntegrityError
import LibraryRouter as library
import HostelWorkspace as hostel
from CampusOperationsRouter import HostelProfilePayload
import CampusOperationsRouter as campus


class HostelLibraryTests(unittest.TestCase):
    def test_production_safe_bootstrap_does_not_mutate_database(self):
        conn=MagicMock()
        with patch.dict(os.environ,{'PRODUCTION_SAFE_MODE':'true'}):
            hostel.ensure_tables(conn)
            library.ensure_library_tables(conn)
        conn.cursor.assert_not_called()
        conn.commit.assert_not_called()

    def test_whitespace_title_and_rack_rejected(self):
        for constructor,kwargs in [(library.TitlePayload,{'title':'   '}),(library.RackPayload,{'code':'  ','name':'Rack'})]:
            with self.assertRaises(ValidationError):constructor(**kwargs)

    def test_negative_copy_price_rejected(self):
        with self.assertRaises(ValidationError):library.CopyPayload(title_id=1,accession='A',price='-1')

    def test_room_case_duplicate_labels_rejected_before_connection(self):
        with patch.object(hostel,'connection') as connection:
            with self.assertRaises(HTTPException) as caught:
                hostel.save_room(hostel.RoomPayload(hostel_name='Hostel',room_number='1',bed_labels=['A','a']),{'role':'admin'})
        self.assertEqual(caught.exception.status_code,400)
        connection.assert_not_called()

    def test_allocation_canonicalizes_existing_room_and_bed_names(self):
        cur=MagicMock()
        cur.fetchone.side_effect=[{'hostel_name':'Boys Hostel','block_name':'North','room_number':'101','bed_labels':json.dumps(['A','B']),'blocked_beds':'[]'},None]
        payload=HostelProfilePayload(stud_id='QA',hostel_name='boys hostel',block_name='north',room_number='101',bed_number='a')
        hostel.validate_allocation(cur,payload)
        self.assertEqual((payload.hostel_name,payload.block_name,payload.bed_number),('Boys Hostel','North','A'))

    def test_allocation_rejects_blocked_bed(self):
        cur=MagicMock()
        cur.fetchone.return_value={'bed_labels':'["A"]','blocked_beds':'["A"]'}
        with self.assertRaises(HTTPException) as caught:
            hostel.validate_allocation(cur,HostelProfilePayload(stud_id='QA',hostel_name='Hostel',room_number='1',bed_number='A'))
        self.assertEqual(caught.exception.status_code,409)

    def test_failed_bulk_attendance_rolls_back_entire_batch(self):
        conn=MagicMock();conn.cursor.return_value.fetchone.return_value={'name':'hostel'}
        payload=hostel.BulkAttendance(attendance_date='2026-11-06',session_name='Morning',marks=[{'stud_id':'QA1','status':'Present'},{'stud_id':'QA2','status':'Absent'}])
        with patch.object(hostel,'connection',return_value=conn),patch.object(hostel,'record_attendance',side_effect=[1,HTTPException(400,'Inactive hosteller')]):
            with self.assertRaises(HTTPException):hostel.bulk_attendance(payload,{'role':'admin'})
        conn.commit.assert_not_called();conn.rollback.assert_called_once();conn.close.assert_called_once()

    def test_duplicate_library_write_maps_to_conflict_and_rolls_back(self):
        conn=MagicMock();conn.cursor.return_value.fetchone.return_value={'id':1}
        with patch.object(library.database,'get_db_connection',return_value=conn),patch.object(library,'ensure_library_tables'):
            with self.assertRaises(HTTPException) as caught:
                with library.session(True):raise IntegrityError('Duplicate accession')
        self.assertEqual(caught.exception.status_code,409)
        conn.commit.assert_not_called();conn.rollback.assert_called_once();conn.close.assert_called_once()

    def test_checkout_rejects_unreturned_assets(self):
        cur=MagicMock();cur.fetchone.side_effect=[None,{'id':9}]
        with self.assertRaises(HTTPException) as caught:
            hostel.validate_allocation(cur,HostelProfilePayload(stud_id='QA',hostel_status='inactive'))
        self.assertEqual(caught.exception.status_code,409)
        self.assertIn('items',caught.exception.detail)

    def test_checkout_rejects_pending_outpasses(self):
        cur=MagicMock();cur.fetchone.return_value={'id':9}
        with self.assertRaises(HTTPException) as caught:
            hostel.validate_allocation(cur,HostelProfilePayload(stud_id='QA',hostel_status='day_scholar'))
        self.assertEqual(caught.exception.status_code,409)
        self.assertIn('outpasses',caught.exception.detail)

    def test_repeating_maintenance_state_is_successful_without_new_audit(self):
        conn=MagicMock();cur=conn.cursor.return_value
        cur.fetchone.side_effect=[{'name':'hostel'},{'id':9,'status':'In Progress'}]
        with patch.object(campus,'_get_conn',return_value=conn):
            result=campus.update_hostel_maintenance_status(9,campus.HostelStatusPayload(status='In Progress'),{'role':'admin'})
        self.assertEqual(result['status'],'success')
        self.assertFalse(any('UPDATE hostel_maintenance' in call.args[0] for call in cur.execute.call_args_list))
        conn.close.assert_called_once()

    def test_resolved_maintenance_requires_explicit_reopen(self):
        conn=MagicMock();cur=conn.cursor.return_value
        cur.fetchone.side_effect=[{'name':'hostel'},{'id':9,'status':'Resolved'}]
        with patch.object(campus,'_get_conn',return_value=conn):
            with self.assertRaises(HTTPException) as caught:
                campus.update_hostel_maintenance_status(9,campus.HostelStatusPayload(status='In Progress'),{'role':'admin'})
        self.assertEqual(caught.exception.status_code,409);conn.rollback.assert_called_once()

    def test_repeated_visitor_checkin_preserves_first_arrival(self):
        conn=MagicMock();cur=conn.cursor.return_value
        cur.fetchone.side_effect=[{'name':'hostel'},{'id':9,'status':'Inside','in_time':'10:00'}]
        with patch.object(hostel,'connection',return_value=conn):
            self.assertEqual(hostel.checkin_visitor(9,{'role':'admin'})['status'],'success')
        self.assertFalse(any('UPDATE hostel_visitors' in call.args[0] for call in cur.execute.call_args_list))
        conn.close.assert_called_once()


if __name__=='__main__':unittest.main()
