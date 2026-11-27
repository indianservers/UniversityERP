import unittest
from unittest.mock import MagicMock, patch
import SearchStudentRouter as search


class MultiFilterSearchTests(unittest.TestCase):
    def query(self, filters):
        cursor = MagicMock()
        cursor.fetchone.return_value = {'Field': 'Deactive'}
        cursor.fetchall.return_value = []
        connection = MagicMock()
        connection.cursor.return_value = cursor
        with patch.object(search, 'get_db_connection', return_value=connection):
            result = search.search_students(filters)
        self.assertEqual(result['status'], 'success')
        return cursor.execute.call_args.args

    def test_multiple_classes_and_sections_use_parameterized_in(self):
        sql, params = self.query({'Course': ['IX', 'X'], 'Section': ['A', 'B']})
        self.assertIn('AND Course IN (%s, %s)', sql)
        self.assertIn('AND Section IN (%s, %s)', sql)
        self.assertEqual(params, ('IX', 'X', 'A', 'B'))

    def test_legacy_single_values_still_work(self):
        sql, params = self.query({'Course': 'X', 'Section': 'A', 'Hostler': False})
        self.assertIn('AND Course = %s', sql)
        self.assertEqual(params, ('X', 'A', 0))

    def test_empty_arrays_mean_all(self):
        sql, params = self.query({'Course': [], 'Section': [], 'Hostler': []})
        self.assertNotIn(' IN (', sql)
        self.assertEqual(params, ())

    def test_other_dropdowns_and_both_hostel_choices(self):
        sql, params = self.query({'Sex': ['Female', 'Male'], 'Category': ['BC', 'OC'], 'Hostler': [True, False]})
        self.assertIn('AND Sex IN (%s, %s)', sql)
        self.assertIn('AND Category IN (%s, %s)', sql)
        self.assertIn('AND Hostler IN (%s, %s)', sql)
        self.assertEqual(params, ('Female', 'Male', 'BC', 'OC', 1, 0))

    def test_filter_values_never_become_sql(self):
        value = "X') OR 1=1 --"
        sql, params = self.query({'Course': [value, 'X', 'X']})
        self.assertNotIn(value, sql)
        self.assertEqual(params, (value, 'X'))


if __name__ == '__main__':
    unittest.main()
