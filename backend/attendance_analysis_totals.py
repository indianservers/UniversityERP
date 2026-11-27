"""One read-only rollup of the absence-only period register.

The date universe is saved attendance activity, not invented calendar dates.
On each of those dates, unchecked configured periods are present for every
student in the requested roster, matching StudentAttendance's day view.
"""
from collections import defaultdict

PERIODS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']


def rollup_period_register(students, working_rows, absence_rows, months, defaults):
    month_keys = {m['key'] for m in months}
    def date_text(value):
        return str(value or '')[:10]
    working = {}
    dates = set()
    warnings = []
    for row in working_rows:
        date = date_text(row.get('On_Date'))
        if date[:7] not in month_keys:
            continue
        dates.add(date)
        key = (row.get('Course') or '', row.get('Section') or '', date)
        if key in working:
            warnings.append('Duplicate class/date records: latest saved period configuration used.')
        if key not in working or int(row.get('ID') or 0) >= int(working[key].get('ID') or 0):
            working[key] = row
    absent = {}
    for row in absence_rows:
        date = date_text(row.get('On_Date'))
        if date[:7] not in month_keys:
            continue
        dates.add(date)
        key = (str(row.get('Stud_Id') or row.get('Stud_ID') or ''), date)
        if key in absent:
            warnings.append('Duplicate student/date records: latest saved absence record used.')
        if key not in absent or int(row.get('ID') or 0) >= int(absent[key].get('ID') or 0):
            absent[key] = row
    dates = sorted(dates)
    groups = defaultdict(list)
    for student in students:
        groups[(student.get('Course') or '', student.get('Section') or '')].append(student)
    student_rows, daily_rows, summary = [], [], []
    for scope, roster in sorted(groups.items()):
        course, section = scope
        configured = max(1, min(int(defaults.get(scope) or 8), len(PERIODS)))
        scope_daily = []
        scope_months = {m['key']: {'working_days': 0, 'working_periods': 0} for m in months}
        for date in dates:
            saved = working.get((course, section, date), {})
            hours = max(1, min(int(saved.get('Hours') or configured), len(PERIODS)))
            row = {'Course': course, 'Section': section, 'On_Date': date, 'Hours': hours,
                   'source_hours': saved.get('Hours') if saved else None,
                   'students': len(roster), 'present_period_marks': len(roster) * hours,
                   'absent_period_marks': 0, 'absent_students': 0,
                   'default_present': not bool(saved)}
            scope_daily.append(row)
            scope_months[date[:7]]['working_days'] += 1
            scope_months[date[:7]]['working_periods'] += hours
        for student in roster:
            sid = str(student.get('Stud_ID') or student.get('Stud_Id') or '')
            cells = {m['key']: {'working': scope_months[m['key']]['working_days'],
                               'working_periods': scope_months[m['key']]['working_periods'],
                               'absent': 0, 'absent_period_marks': 0,
                               'eligible_absent_period_marks': 0} for m in months}
            details = []
            for day in scope_daily:
                record = absent.get((sid, day['On_Date']), {})
                periods = [p for p in PERIODS[:day['Hours']] if int(record.get(p) or 0) == 1]
                marks = len(periods)
                if not marks:
                    continue
                day['absent_period_marks'] += marks
                day['present_period_marks'] -= marks
                day['absent_students'] += 1
                cell = cells[day['On_Date'][:7]]
                cell['absent_period_marks'] += marks
                cell['eligible_absent_period_marks'] += marks
                equivalent = round(marks / day['Hours'], 2)
                cell['absent'] += equivalent
                details.append({'date': day['On_Date'], 'label': day['On_Date'],
                                'absent_dates': [day['On_Date']], 'absent_days': equivalent,
                                'absent_period_marks': marks, 'absent_periods': periods,
                                'source': 'Period-wise entry'})
            for cell in cells.values():
                cell['absent'] = round(cell['absent'], 2)
                cell['present'] = round(max(0, cell['working'] - cell['absent']), 2)
                cell['present_period_marks'] = cell['working_periods'] - cell['absent_period_marks']
            student_rows.append({'Stud_Id': sid, 'Stud_Name': student.get('Stud_Name') or sid,
                                 'Course': course, 'Section': section, 'months': cells,
                                 'absence_details': details, 'affected_days': len(details),
                                 'absent_period_marks': sum(c['absent_period_marks'] for c in cells.values())})
        for day in scope_daily:
            eligible = day['students'] * day['Hours']
            day['attendance_percent'] = day['present_period_marks'] / eligible * 100 if eligible else None
        daily_rows.extend(scope_daily)
        summary.append({'Course': course, 'Section': section, 'students': len(roster),
                        'working_days': len(dates), 'total_hours': sum(d['Hours'] for d in scope_daily),
                        'total_absent_marks': sum(d['absent_period_marks'] for d in scope_daily),
                        'present_period_marks': sum(d['present_period_marks'] for d in scope_daily),
                        'months': {key: value['working_days'] for key, value in scope_months.items()}})
    return {'summary': summary, 'daily_rows': sorted(daily_rows, key=lambda d: (d['On_Date'], d['Course'], d['Section']), reverse=True),
            'student_rows': student_rows, 'data_quality': sorted(set(warnings)),
            'attendance_basis': 'Absence-only: every configured period is present unless explicitly absent, across saved attendance dates.'}
