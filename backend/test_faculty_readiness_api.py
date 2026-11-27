import os
os.environ.setdefault('ERP_AUTH_SECRET','faculty-readiness-test-only')
import json
import unittest
from unittest.mock import MagicMock, patch
import FacultyHRMRouter as routes


class FacultyReadinessApiTests(unittest.TestCase):
    def directory(self, raw):
        conn=MagicMock()
        conn.cursor.return_value.fetchall.return_value=[
            {'Facultyid':'LEGACY','ActiveFlag':None,'AcademicData':raw},
            {'Facultyid':'VALID','ActiveFlag':1,'AcademicData':json.dumps({'skills':[{'name':' Lab safety '}]})},
        ]
        with patch.object(routes.database,'get_db_connection',return_value=conn),patch.object(routes,'ensure_faculty_hrm_tables'):
            result=routes.get_manage_faculty_list({'role':'admin'})
        conn.close.assert_called_once()
        return result['faculty']

    def test_malformed_legacy_academic_data_cannot_break_the_whole_directory(self):
        for raw in ('not-json','null','[]','{"skills":null}','{"skills":"legacy text"}'):
            with self.subTest(raw=raw):
                rows=self.directory(raw)
                self.assertEqual(rows[0]['Skills'],[])
                self.assertEqual(rows[1]['Skills'],['Lab safety'])
                self.assertTrue(rows[0]['Active'])
                self.assertNotIn('AcademicData',rows[0])

    def test_skill_search_ignores_invalid_items_and_blank_names(self):
        rows=self.directory(json.dumps({'skills':[None,'legacy',{'name':None},{'name':42},{'name':' '},{'name':' Teaching తెలుగు '}]}))
        self.assertEqual(rows[0]['Skills'],['Teaching తెలుగు'])


if __name__=='__main__':unittest.main()
