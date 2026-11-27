import os
os.environ.setdefault('ERP_AUTH_SECRET','student-health-notes-tests-only')
import unittest
from unittest.mock import MagicMock,patch
from datetime import date,timedelta
from fastapi import HTTPException
from pydantic import ValidationError
import StudentWellbeingRouter as health

class StudentHealthNotesTests(unittest.TestCase):
    def test_blank_observation_is_not_a_record(self):
        with self.assertRaises(ValidationError):
            health.HealthNotePayload(recorded_on='2026-11-06',notes='   ')

    def test_invalid_chronology_does_not_open_a_database_connection(self):
        today=date.today()
        payload=health.HealthNotePayload(recorded_on=str(today),notes='Observation',follow_up_on=str(today-timedelta(days=1)))
        with patch.object(health,'_get_conn') as connect:
            with self.assertRaises(HTTPException) as error:
                health.add_health_note('ST1',payload,{'role':'admin','username':'staff'})
            self.assertEqual(error.exception.status_code,400)
            connect.assert_not_called()

    def test_unknown_student_cannot_receive_a_note(self):
        conn=MagicMock()
        conn.cursor.return_value.fetchone.return_value=None
        with patch.object(health,'_get_conn',return_value=conn),patch.object(health,'ensure_student_wellbeing_tables'):
            with self.assertRaises(HTTPException) as error:
                health.add_health_note('UNKNOWN',health.HealthNotePayload(recorded_on=str(date.today()),notes='Observation'),{'username':'staff'})
            self.assertEqual(error.exception.status_code,404)
        conn.rollback.assert_called_once()
        conn.commit.assert_not_called()
        conn.close.assert_called_once()

    def test_production_safe_mode_does_not_mutate_schema(self):
        conn=MagicMock()
        with patch.object(health.database,'is_production_safe_mode',return_value=True):
            health.ensure_student_wellbeing_tables(conn)
        conn.cursor.assert_not_called()

if __name__=='__main__':unittest.main()
