import unittest

try:
    from .attendance_analysis_totals import rollup_period_register, PERIODS
except ImportError:
    from attendance_analysis_totals import rollup_period_register, PERIODS


class AbsenceOnlyRollupTests(unittest.TestCase):
    def setUp(self):
        self.students = [{'Stud_ID': sid, 'Stud_Name': sid, 'Course': course, 'Section': 'A'}
                         for sid, course in [('a', 'Class 1'), ('b', 'Class 1'), ('c', 'Class 2')]]
        self.months = [{'key': '2026-12'}, {'key': '2027-01'}]
        self.defaults = {('Class 1', 'A'): 8, ('Class 2', 'A'): 2}
        self.days = [{'ID': 1, 'Course': 'Class 1', 'Section': 'A', 'On_Date': '2026-12-01', 'Hours': 4},
                     {'ID': 2, 'Course': 'Class 1', 'Section': 'A', 'On_Date': '2026-12-02', 'Hours': 8},
                     {'ID': 3, 'Course': 'Class 1', 'Section': 'A', 'On_Date': '2027-01-01', 'Hours': 3}]
        self.absences = [{'ID': 1, 'Stud_Id': 'a', 'On_Date': '2026-12-01', 'II': 1, 'III': 1, 'XII': 1},
                         {'ID': 2, 'Stud_Id': 'a', 'On_Date': '2026-12-02', 'I': 1},
                         {'ID': 3, 'Stud_Id': 'c', 'On_Date': '2026-12-02', 'II': 1}]

    def result(self, students=None, months=None):
        return rollup_period_register(students or self.students, self.days, self.absences,
                                      months or self.months, self.defaults)

    def test_unmarked_student_and_class_are_present_by_default(self):
        result = self.result()
        by_id = {s['Stud_Id']: s for s in result['student_rows']}
        b = by_id['b']['months']['2026-12']
        self.assertEqual((b['present_period_marks'], b['working_periods'], b['absent_period_marks']), (12, 12, 0))
        c = by_id['c']['months']['2026-12']
        self.assertEqual((c['present_period_marks'], c['working_periods'], c['absent_period_marks']), (3, 4, 1))
        self.assertEqual(len(result['daily_rows']), 6)

    def test_daily_class_student_month_totals_reconcile(self):
        result = self.result()
        for month in self.months:
            cells = [s['months'][month['key']] for s in result['student_rows']]
            days = [d for d in result['daily_rows'] if d['On_Date'].startswith(month['key'])]
            self.assertEqual(sum(c['absent_period_marks'] for c in cells), sum(d['absent_period_marks'] for d in days))
            self.assertEqual(sum(c['present_period_marks'] for c in cells), sum(d['present_period_marks'] for d in days))
            self.assertEqual(sum(c['working_periods'] for c in cells), sum(d['students'] * d['Hours'] for d in days))
        self.assertEqual(sum(s['total_absent_marks'] for s in result['summary']), 4)

    def test_matches_studentattendance_day_checkbox_rule(self):
        result = self.result()
        for day in result['daily_rows']:
            roster = [s for s in self.students if (s['Course'], s['Section']) == (day['Course'], day['Section'])]
            missed = 0
            for student in roster:
                saved = next((a for a in self.absences if a['Stud_Id'] == student['Stud_ID'] and a['On_Date'] == day['On_Date']), {})
                missed += sum(int(saved.get(p) or 0) == 1 for p in PERIODS[:day['Hours']])
            self.assertEqual(day['absent_period_marks'], missed)
            self.assertEqual(day['present_period_marks'], len(roster) * day['Hours'] - missed)

    def test_scope_filters_do_not_change_default_present_dates(self):
        result = self.result([self.students[-1]])
        self.assertEqual(len(result['daily_rows']), 3)
        self.assertEqual(result['summary'][0]['working_days'], 3)
        self.assertEqual(result['student_rows'][0]['months']['2027-01']['present_period_marks'], 2)

    def test_month_filter_and_calendar_year_rollover(self):
        result = self.result(months=[self.months[1]])
        self.assertTrue(all(d['On_Date'] == '2027-01-01' for d in result['daily_rows']))
        self.assertEqual(sum(d['present_period_marks'] for d in result['daily_rows']), 8)

    def test_no_invented_dates_and_no_attendance_writes(self):
        result = rollup_period_register(self.students, [], [], self.months, self.defaults)
        self.assertEqual(result['daily_rows'], [])
        self.assertEqual(result['student_rows'][0]['months']['2026-12']['working_periods'], 0)

    def test_latest_duplicate_records_not_double_counted(self):
        days = self.days + [dict(self.days[0], ID=5, Hours=6)]
        absences = self.absences + [dict(self.absences[0], ID=5, II=0, III=0, I=1, XII=0)]
        result = rollup_period_register(self.students, days, absences, self.months, self.defaults)
        day = next(d for d in result['daily_rows'] if d['Course'] == 'Class 1' and d['On_Date'] == '2026-12-01')
        self.assertEqual((day['Hours'], day['absent_period_marks']), (6, 1))
        self.assertTrue(result['data_quality'])


if __name__ == '__main__':
    unittest.main()
