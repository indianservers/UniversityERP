"""Exact, read-only fee-ledger normalization. No database or authentication side effects."""
from collections import Counter
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re


def previous_session(years, selected):
    def start(value):
        match = re.search(r'(?:19|20)\d{2}', str(value))
        return int(match.group()) if match else None
    selected_start = start(selected)
    candidates = [(start(year), year) for year in years if start(year) is not None and selected_start is not None and start(year) < selected_start]
    if not candidates:
        return None
    newest = max(year for year, _ in candidates)
    labels = [label for year, label in candidates if year == newest]
    # Alternate labels for one prior session cannot be combined or chosen silently.
    return labels[0] if len(labels) == 1 else None


def paise(value):
    try:
        value = Decimal(str(value if value not in (None, '') else 0))
        if not value.is_finite():
            raise ValueError('Non-finite ledger amount')
        result = int((value * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
        if abs(result) > 9007199254740991:
            raise ValueError('Ledger amount exceeds exact reporting precision')
        return result
    except (InvalidOperation, TypeError) as exc:
        raise ValueError('Invalid ledger amount; correct the source record before reporting') from exc


def ledger_date(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()[:10]
    for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d'):
        try:
            return datetime.strptime(str(value or '')[:10], fmt).date().isoformat()
        except ValueError:
            pass
    return ''


def build_ledger(students, structures, masters, payments, concessions, refunds, year, current_year):
    students = {str(row['Stud_ID']): row for row in students}
    accounts = {}
    warnings = []
    def account(sid, head, row=None):
        sid, head = str(sid or ''), str(head or 'Unspecified')
        key = f'{sid}\x1f{head}'
        if key not in accounts:
            student = students.get(sid, {})
            source = row or {}
            accounts[key] = dict(key=key, id=sid, head=head,
                name=student.get('Stud_Name') or source.get('ST_Name') or source.get('STName') or sid or 'Missing student',
                course=source.get('Course') or student.get('Course') or 'Unassigned',
                section=source.get('Section') or student.get('Section') or '',
                mobile=str(student.get('MobileNumber') or ''), email=student.get('EmailId') or '',
                category=student.get('Category') or 'Not recorded', seat=student.get('Seattype') or 'Not recorded',
                active=str(student.get('Deactive') or '').lower() not in {'1', 'true', 'yes'}, orphan=not bool(student),
                gross=0, concession=0, received=0, refunds=0, flags=[], assigned=False)
        return accounts[key]

    # Same applicable master-head rules as FeePayment summary. Course snapshots on
    # assigned structures are retained for historical students and transfers.
    def applicable(master, student):
        seat = str(master.get('StudSeatType') or 'ALL').strip()
        return seat.upper() == 'ALL' or seat == str(student.get('Seattype') or '') or (
            seat.lower() == 'hostel' and str(student.get('Hostler') or '').lower() in {'1', 'true', 'yes'})
    master_map = {}
    for master in sorted(masters, key=lambda row: int(row.get('ID') or 0)):
        if str(master.get('AcademicYear')) == year and str(master.get('AddToDue') or '').lower() in {'1', 'true', 'yes'}:
            master_map.setdefault((master.get('Course'), master.get('Type')), []).append(master)
    seen = Counter()
    for row in sorted(structures, key=lambda row: int(row.get('ID') or 0)):
        if str(row.get('AcademicYear')) != year:
            continue
        student = students.get(str(row.get('Stud_ID')), {})
        if not any(applicable(m, student) for m in master_map.get((row.get('Course'), row.get('Type')), [])):
            continue
        item = account(row.get('Stud_ID'), row.get('Type'), row)
        item['gross'] = paise(row.get('Amount'))
        item['assigned'] = True
        seen[item['key']] += 1
    for key, count in seen.items():
        if count > 1:
            accounts[key]['flags'].append('Duplicate structure: latest ID used')
    # Newly added course heads also appear at the cashier. Historical fallback is
    # limited to students with a recorded account for that session.
    historical_ids = {item['id'] for item in accounts.values()}
    historical_courses = {item['id']: item['course'] for item in accounts.values()}
    for row in payments + concessions:
        if str(row.get('AcademicYear')) == year and row.get('Course'):
            sid = str(row.get('Stud_ID') or '')
            historical_ids.add(sid)
            historical_courses.setdefault(sid, row['Course'])
    for sid, student in students.items():
        if year != current_year and sid not in historical_ids:
            continue
        for (course, head), options in master_map.items():
            if course != (student.get('Course') if year == current_year else historical_courses.get(sid)):
                continue
            matching = [row for row in options if applicable(row, student)]
            if not matching:
                continue
            key = f'{sid}\x1f{head}'
            if key not in accounts:
                account(sid, head, {'Course': course})['gross'] = paise(matching[0].get('Amount'))

    transactions = []
    for kind, rows in [('Payment', payments), ('Refund', refunds)]:
        for row in rows:
            if str(row.get('AcademicYear') or row.get('Academic_Year')) != year:
                continue
            item = account(row.get('Stud_ID'), row.get('Type'), row)
            amount = paise(row.get('Amount_Paid') if kind == 'Payment' else row.get('Amount'))
            item['received' if kind == 'Payment' else 'refunds'] += amount
            day = ledger_date(row.get('On_Date'))
            receipt = str(row.get('Fee_Reciept_No') or '') if kind == 'Payment' else ''
            flags = []
            if not day:
                flags.append('Invalid / missing date')
            if day and day > date.today().isoformat():
                flags.append('Future-dated record')
            if kind == 'Payment' and amount > 0 and receipt in {'', '0'}:
                flags.append('Missing receipt')
            if amount <= 0:
                flags.append('Non-positive amount')
            if item['orphan']:
                flags.append('Student record missing')
            transactions.append(dict(id=f"{'P' if kind == 'Payment' else 'R'}-{row.get('ID', row.get('id'))}",
                account=item['key'], student_id=item['id'], head=item['head'], kind=kind, amount=amount,
                date=day, raw_date=str(row.get('On_Date') or ''), time=str(row.get('Time') or row.get('On_Time') or ''),
                receipt=receipt, mode=str(row.get('Payment_Mode') or 'Not recorded') if kind == 'Payment' else 'Refund',
                reference=str(row.get('Ack_Number') or ''), payer=str(row.get('PaidBy') or ''),
                details=str(row.get('Details') or row.get('Purpose') or row.get('Remarks') or ''), flags=flags))
    for row in concessions:
        if str(row.get('AcademicYear')) == year:
            account(row.get('Stud_ID'), row.get('Feetype'), row)['concession'] += paise(row.get('Amount'))
    signatures = Counter((t['student_id'], t['head'], t['kind'], t['amount'], t['date'], t['time'], t['mode'], t['reference']) for t in transactions if t['date'])
    # Multiple fee heads on one receipt are legitimate and are not duplicates.
    receipt_students = {}
    for transaction in transactions:
        if transaction['receipt']:
            receipt_students.setdefault(transaction['receipt'], set()).add(transaction['student_id'])
    for t in transactions:
        signature = (t['student_id'], t['head'], t['kind'], t['amount'], t['date'], t['time'], t['mode'], t['reference'])
        if t['date'] and signatures[signature] > 1:
            t['flags'].append('Potential duplicate: review source records')
        if t['receipt'] and len(receipt_students[t['receipt']]) > 1:
            t['flags'].append('Receipt shared across students')
    for item in accounts.values():
        item['net'] = item['gross'] - item['concession']
        item['paid'] = item['received'] - item['refunds']
        item['balance'] = item['net'] - item['paid']
        item['outstanding'] = max(0, item['balance'])
        item['advance'] = max(0, -item['balance'])
        if item['refunds'] > max(0, item['received']):
            item['flags'].append('Refund exceeds recorded collections')
        if item['net'] < 0:
            item['flags'].append('Concession exceeds demand')
        if any(abs(item[field]) > 9007199254740991 for field in ('gross', 'concession', 'net', 'received', 'refunds', 'paid', 'balance', 'outstanding', 'advance')):
            raise ValueError('Account totals exceed exact reporting precision; narrow or correct the source ledger')
    if any(t['flags'] for t in transactions) or any(a['flags'] for a in accounts.values()):
        warnings.append('Review flags identify data exceptions, not confirmed fraud. Flagged amounts remain in totals.')
    return dict(accounts=list(accounts.values()), transactions=transactions, warnings=warnings)
