"""Boundary tests for fee reporting, independent of browser formatting."""
import unittest
from fee_intelligence_ledger import build_ledger, ledger_date, paise, previous_session


class FeeLedgerTest(unittest.TestCase):
    def test_session_comparison_never_uses_an_alternate_label_for_same_year(self):
        self.assertEqual(previous_session(['2026-27', '2026-2027', '2025-26'], '2026-27'), '2025-26')
        self.assertIsNone(previous_session(['2025-26', '2025-2026'], '2026-27'))
        self.assertIsNone(previous_session(['Unspecified'], 'Unspecified'))

    def ledger(self, *, amount='100.00', paid=(), refund=(), concession=(), structures=None, masters=None, student=None):
        student = student or dict(Stud_ID='S1',Stud_Name='Student',Course='Class 1',Section='A',Seattype='Regular',Hostler=0,Deactive=0)
        base = dict(ID=1,Stud_ID='S1',Course='Class 1',Section='A',Type='Tuition',AcademicYear='2026-27',Amount=amount)
        master = dict(ID=1,Course='Class 1',Type='Tuition',AcademicYear='2026-27',Amount=amount,AddToDue=1,StudSeatType='ALL')
        return build_ledger([student], structures if structures is not None else [base],masters if masters is not None else [master],
            [dict(base,ID=i+1,Amount_Paid=value,On_Date='2026-11-01',Time=f'10:{i:02d}',Fee_Reciept_No=i+1) for i,value in enumerate(paid)],
            [dict(Stud_ID='S1',Feetype='Tuition',Amount=value,AcademicYear='2026-27') for value in concession],
            [dict(id=i+1,Stud_ID='S1',Type='Tuition',Amount=value,Academic_Year='2026-27',On_Date='2026-11-02') for i,value in enumerate(refund)],'2026-27','2026-27')

    def test_partial_installments_and_refunds(self):
        row=self.ledger(paid=['20.10','30.20'],refund=['5.05'],concession=['10'])['accounts'][0]
        self.assertEqual((row['gross'],row['net'],row['received'],row['refunds'],row['paid'],row['outstanding']),(10000,9000,5030,505,4525,4475))

    def test_many_receipts_do_not_repeat_demand(self):
        result=self.ledger(paid=['.10']*100)
        self.assertEqual(result['accounts'][0]['gross'],10000)
        self.assertEqual(result['accounts'][0]['paid'],1000)
        self.assertEqual(len(result['transactions']),100)

    def test_advances_do_not_make_negative_outstanding(self):
        row=self.ledger(paid=['120'])['accounts'][0]
        self.assertEqual((row['balance'],row['advance'],row['outstanding']),(-2000,2000,0))

    def test_zero_fee_is_a_real_override(self):
        row=self.ledger(amount='0',paid=[])['accounts'][0]
        self.assertEqual((row['gross'],row['net'],row['outstanding']),(0,0,0))

    def test_excess_refund_retained_and_flagged(self):
        row=self.ledger(paid=['5'],refund=['10'])['accounts'][0]
        self.assertEqual((row['paid'],row['outstanding']),(-500,10500))
        self.assertIn('Refund exceeds recorded collections',row['flags'])

    def test_negative_adjustment_not_silently_removed(self):
        result=self.ledger(paid=['-1'])
        self.assertEqual(result['accounts'][0]['paid'],-100)
        self.assertIn('Non-positive amount',result['transactions'][0]['flags'])

    def test_excess_concession_not_silently_clamped(self):
        row=self.ledger(concession=['120'])['accounts'][0]
        self.assertEqual(row['net'],-2000)
        self.assertIn('Concession exceeds demand',row['flags'])

    def test_inactive_flag_and_string_flags(self):
        for value,active in [(0,True),('0',True),(1,False),('1',False),('true',False)]:
            with self.subTest(value=value):
                result=self.ledger(student=dict(Stud_ID='S1',Stud_Name='Test',Course='Class 1',Seattype='Regular',Deactive=value))
                self.assertEqual(result['accounts'][0]['active'],active)

    def test_missing_assigned_head_uses_course_default(self):
        row=self.ledger(structures=[])['accounts'][0]
        self.assertEqual(row['gross'],10000)
        self.assertFalse(row['assigned'])

    def test_add_to_due_and_seat_rules(self):
        for flag,seat,expected in [(0,'ALL',0),('0','ALL',0),(1,'Hostel',0),(1,'Management',0),(1,'Regular',1),(1,'ALL',1)]:
            with self.subTest(flag=flag,seat=seat):
                master=dict(ID=1,Course='Class 1',Type='Tuition',AcademicYear='2026-27',Amount=100,AddToDue=flag,StudSeatType=seat)
                self.assertEqual(len(self.ledger(masters=[master])['accounts']),expected)

    def test_duplicate_override_latest_id_wins_and_flags(self):
        rows=[dict(ID=id,Stud_ID='S1',Course='Class 1',Type='Tuition',AcademicYear='2026-27',Amount=value) for id,value in [(10,80),(1,100)]]
        row=self.ledger(structures=rows)['accounts'][0]
        self.assertEqual(row['gross'],8000)
        self.assertIn('Duplicate structure: latest ID used',row['flags'])

    def test_shared_multi_head_receipt_is_not_a_duplicate(self):
        result = build_ledger([dict(Stud_ID='S1', Stud_Name='A', Course='C')], [], [],
            [dict(ID=index, Stud_ID='S1', Type=head, AcademicYear='Y', Amount_Paid=10, On_Date='2026-11-01', Time='10:00', Fee_Reciept_No=7)
             for index, head in enumerate(['Tuition', 'Transport'])], [], [], 'Y', 'Y')
        self.assertEqual(len(result['transactions']), 2)
        self.assertTrue(all(not row['flags'] for row in result['transactions']))
        self.assertEqual(sum(row['received'] for row in result['accounts']), 2000)

    def test_same_head_duplicate_signature_is_reviewed_and_retained(self):
        payments = [dict(ID=index, Stud_ID='S1', Type='Tuition', AcademicYear='Y', Amount_Paid=10, On_Date='2026-11-01', Time='10:00', Fee_Reciept_No=7)
                    for index in [1, 2]]
        result = build_ledger([dict(Stud_ID='S1', Course='C')], [], [], payments, [], [], 'Y', 'Y')
        self.assertEqual(sum(row['received'] for row in result['accounts']), 2000)
        self.assertTrue(all('Potential duplicate: review source records' in row['flags'] for row in result['transactions']))

    def test_orphan_cash_is_never_dropped(self):
        result = build_ledger([], [], [], [dict(ID=1, Stud_ID='MISSING', Type='Fee', Amount_Paid=10, AcademicYear='Y')], [], [], 'Y', 'Y')
        self.assertEqual(result['accounts'][0]['received'], 1000)
        self.assertIn('Student record missing', result['transactions'][0]['flags'])

    def test_historical_year_does_not_invent_current_student_demand(self):
        result = build_ledger([dict(Stud_ID='S1', Course='C')], [],
            [dict(ID=1, Course='C', Type='Fee', AcademicYear='OLD', Amount=100, AddToDue=1)], [], [], [], 'OLD', 'CURRENT')
        self.assertEqual(result['accounts'], [])

    def test_legacy_historical_payment_uses_its_saved_course(self):
        result = build_ledger([dict(Stud_ID='S1', Course='NEW COURSE')], [],
            [dict(ID=1, Course='OLD COURSE', Type='Fee', AcademicYear='OLD', Amount=100, AddToDue=1)],
            [dict(ID=1, Stud_ID='S1', Course='OLD COURSE', Type='Fee', AcademicYear='OLD', Amount_Paid=40)], [], [], 'OLD', 'CURRENT')
        self.assertEqual(result['accounts'][0]['gross'], 10000)
        self.assertEqual(result['accounts'][0]['paid'], 4000)
        self.assertEqual(result['accounts'][0]['course'], 'OLD COURSE')

    def test_decimal_half_up_and_bad_data(self):
        for value,expected in [('.1',10),('.2',20),('1.005',101),('1.004',100),('-1.005',-101),('1,000',None),('NaN',None),('Infinity',None),('oops',None)]:
            with self.subTest(value=value):
                if expected is None:
                    with self.assertRaises(ValueError):paise(value)
                else:self.assertEqual(paise(value),expected)

    def test_legacy_dates_normalized_without_fabrication(self):
        for value,expected in [('09/11/2026','2026-11-09'),('09-11-2026','2026-11-09'),('2026-11-09','2026-11-09'),('31/02/2026',''),('', '')]:
            with self.subTest(value=value):self.assertEqual(ledger_date(value),expected)

    def test_precise_combination_scenarios(self):
        # Distinct financial states: unpaid, partial, settled, overpaid, refunded,
        # concession-adjusted and zero demand; expectations are written in paise.
        for gross in (0,10001,100000):
            for paid in (0,100,5000,10001,150000):
                for concession in (0,99,1000):
                    for refund in (0,50):
                        with self.subTest(gross=gross,paid=paid,concession=concession,refund=refund):
                            row=self.ledger(amount=str(gross/100),paid=[str(paid/100)],concession=[str(concession/100)],refund=[str(refund/100)])['accounts'][0]
                            balance=gross-concession-paid+refund
                            self.assertEqual(row['outstanding'],max(0,balance))
                            self.assertEqual(row['advance'],max(0,-balance))
                            self.assertEqual(row['net'],gross-concession)


if __name__ == '__main__':unittest.main()
