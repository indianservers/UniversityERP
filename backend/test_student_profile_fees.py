import os
import unittest

os.environ.setdefault('ERP_AUTH_SECRET', 'student-profile-fee-tests-only')
from StudentDetailedViewRouter import merge_profile_fee_structures


class StudentProfileFeeTests(unittest.TestCase):
    def test_course_dues_visible_without_saved_student_structure(self):
        course = [
            {'Type': 'Tuition', 'Amount': 12000, 'StudSeatType': 'ALL'},
            {'Type': 'Books', 'Amount': 900, 'StudSeatType': ''},
        ]
        self.assertEqual(merge_profile_fee_structures([], course, '', False), course)

    def test_student_amount_overrides_master_and_new_dues_are_included(self):
        student = [{'Type': 'Tuition', 'Amount': 10000}]
        course = [
            {'Type': 'Tuition', 'Amount': 12000, 'StudSeatType': 'ALL'},
            {'Type': 'Books', 'Amount': 900, 'StudSeatType': 'ALL'},
        ]
        rows = merge_profile_fee_structures(student, course, '', False)
        self.assertEqual([r['Amount'] for r in rows], [10000, 900])
        self.assertEqual(len(student), 1)

    def test_hostel_and_seat_specific_dues_only_apply_to_matching_students(self):
        course = [
            {'Type': 'Hostel', 'Amount': 5000, 'StudSeatType': 'hostel'},
            {'Type': 'Transport', 'Amount': 2000, 'StudSeatType': 'Bus'},
        ]
        self.assertEqual(merge_profile_fee_structures([], course, '', False), [])
        self.assertEqual(merge_profile_fee_structures([], course, 'Bus', False), [course[1]])
        self.assertEqual(merge_profile_fee_structures([], course, '', True), [course[0]])


class StudentProfileLoadingTests(unittest.TestCase):
    def profile(self, failed_table=None):
        import asyncio
        from unittest.mock import MagicMock, patch
        import StudentDetailedViewRouter as router
        queries = []
        cursor = MagicMock()
        current = {'query': ''}
        def execute(query, params=None):
            current['query'] = query
            queries.append((query, params))
            if failed_table and ('FROM ' + failed_table) in query:
                raise RuntimeError('Simulated section failure')
        cursor.execute.side_effect = execute
        def one():
            query = current['query']
            if 'FROM studfulldetails' in query:
                return {'Stud_ID':'S1', 'Course':'I', 'Section':'A', 'Seattype':'PROMOTER'}
            if 'FROM school_profile' in query: return {'attendance_mode':'month_wise'}
            return None
        def many():
            query = current['query']
            if 'FROM studacademicdetails' in query: return [{'Qualify_Exam':'UKG','Year_Of_Passing':'2026','Board_Institute':'QA School','Class_Division':'Pass','Percentage':'80'}]
            if 'FROM fees_feestructure' in query and 'SELECT Type' in query:
                return [{'Type':'Tuition','Amount':1000,'StudSeatType':'ALL'}]
            if 'FROM fees_feestransactions' in query: return [{'Type':'Tuition','Amount_Paid':300}]
            if 'FROM fee_consessions' in query: return [{'Feetype':'Tuition','Amount':100}]
            return []
        cursor.fetchone.side_effect = one
        cursor.fetchall.side_effect = many
        connection = MagicMock();connection.cursor.return_value = cursor
        with patch.object(router.database,'get_db_connection',return_value=connection), patch.object(router,'ensure_exams_academic_year_columns'), patch.object(router.database,'ensure_notification_tables'), patch.object(router,'table_exists',return_value=False), patch.object(router,'resolve_attendance_academic_year',side_effect=AssertionError('Selected year changed')), patch.object(router.traceback,'print_exc'):
            result = asyncio.run(router.get_full_student_profile('S1','2026-2027',{'role':'admin'}))
        return result['data'], queries

    def test_current_year_profile_loads_canonical_tables_and_course_dues(self):
        data, queries = self.profile()
        self.assertEqual(data['academic'], [{'Qualify_Exam':'UKG','Year_Of_Passing':'2026','Board_Institute':'QA School','Class_Division':'Pass','Percentage':'80'}])
        self.assertEqual(data['fees_summary']['balance'], 600)
        self.assertEqual(data['fee_concessions'][0]['Amount'], 100)
        self.assertTrue(all(value == 'loaded' for value in data['data_status'].values()))
        self.assertEqual(data['attendance']['academic_year'],'2026-2027')
        self.assertTrue(any("'%Y-%m-%d %H:%i'" in query for query,_ in queries))
        self.assertFalse(any('%%Y' in query for query,_ in queries))
        self.assertTrue(all(query.lstrip().upper().startswith(('SELECT', 'SHOW')) for query,_ in queries))

    def test_failed_fee_load_is_explicit_and_other_sections_remain_visible(self):
        data,_ = self.profile('fees_studentfeesstructure')
        self.assertEqual(data['data_status']['fees'],'unavailable')
        self.assertEqual(data['data_status']['academic'],'loaded')
        self.assertEqual(data['data_status']['marks'],'loaded')

    def test_failed_qualification_load_is_not_reported_as_empty_success(self):
        data,_ = self.profile('studacademicdetails')
        self.assertEqual(data['data_status']['academic'],'unavailable')
        self.assertEqual(data['data_status']['fees'],'loaded')


if __name__ == '__main__':
    unittest.main()
