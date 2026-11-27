"""Receipt amounts must match the ledger, including class-only and mixed dues."""
import os
os.environ.setdefault('ERP_AUTH_SECRET','receipt-default-regressions')
import unittest
from unittest.mock import patch
import FeePaymentRouter as fees


class ReceiptCursor:
    def __init__(self, overrides=(), masters=None, paid=None, prior=None, concessions=None, hostel=False, seat='Regular'):
        self.overrides=list(overrides)
        self.masters=masters if masters is not None else [dict(Type='Tuition',Amount=1200,AddToDue=1,StudSeatType='ALL'),dict(Type='Books',Amount=300,AddToDue=1,StudSeatType='ALL')]
        self.rows=[dict(ID=100+i,Stud_ID='QA',ST_Name='Receipt QA',Course='I',Section='A',Amount_Paid=value,On_Date='2026-11-13',Type=kind,Details='QA',Time='10:15',PaidBy='QA',Payment_Mode='UPI',Ack_Number='QA-REF',AcademicYear='2026-2027',Fee_Reciept_No=104) for i,(kind,value) in enumerate((paid or {'Tuition':200,'Books':50}).items())]
        self.prior=prior or {};self.concessions=concessions or {}
        self.student=dict(Stud_ID='QA',Stud_Name='Receipt QA',Course='I',Section='A',Seattype=seat,Hostler=int(hostel),MobileNumber='')
        self.queries=[]
    def execute(self,query,params=None):
        self.query=' '.join(query.split());self.params=params;self.queries.append((self.query,params))
    def fetchone(self):
        if 'FROM studfulldetails' in self.query:return self.student
        if 'SUM(Amount_Paid)' in self.query:
            kind=self.params[1];return {'Tot':self.prior.get(kind,0)+sum(r['Amount_Paid'] for r in self.rows if r['Type']==kind)}
        if 'SUM(Amount)' in self.query:return {'Tot':self.concessions.get(self.params[1],0)}
        raise AssertionError('Unexpected single-row query: '+self.query)
    def fetchall(self):
        if 'FROM fees_studentfeesstructure s' in self.query:return self.overrides
        if 'FROM fees_feestructure' in self.query:
            assert self.params==('I','2026-2027'),self.params
            assert 'AddToDue = 1' in self.query
            return [r for r in self.masters if r.get('AddToDue')==1]
        if 'GROUP BY Feetype' in self.query:return [dict(Feetype=k,Tot=v) for k,v in self.concessions.items()]
        if 'GROUP BY Type' in self.query:
            totals=dict(self.prior)
            if 'ID < %s' not in self.query:
                for r in self.rows:totals[r['Type']]=totals.get(r['Type'],0)+r['Amount_Paid']
            return [dict(Type=k,Tot=v) for k,v in totals.items()]
        if 'FROM fees_feestransactions' in self.query:return self.rows
        raise AssertionError('Unexpected multi-row query: '+self.query)
    def close(self):pass


class ReceiptConnection:
    def __init__(self,cursor):self.test_cursor=cursor
    def cursor(self,**kwargs):return self.test_cursor
    def close(self):pass


class ReceiptDefaultsTests(unittest.TestCase):
    def receipt(self,cursor):
        with patch.object(fees,'get_db_connection',return_value=ReceiptConnection(cursor)),patch.object(fees,'get_school_profile',return_value={}):
            return fees.get_fee_receipt(104,'2026-2027',{'role':'admin'})['receipt']
    def summary(self,cursor):
        with patch.object(fees,'get_db_connection',return_value=ReceiptConnection(cursor)),patch.object(fees,'ensure_fee_transaction_extensions'):
            return fees.get_fee_summary('QA','2026-2027',{'role':'admin'})
    def test_class_only_receipt_has_same_balances_as_ledger(self):
        cursor=ReceiptCursor();receipt=self.receipt(cursor);summary=self.summary(cursor)
        self.assertEqual(receipt['payment']['before_outstanding'],1500)
        self.assertEqual(receipt['payment']['after_outstanding'],1250)
        self.assertEqual(receipt['payment']['status'],'Partially Paid')
        self.assertEqual(receipt['payment']['after_outstanding'],sum(max(r['Balance'],0) for r in summary['fee_data']))
        by_type={r['fee_type']:r for r in receipt['items']}
        self.assertEqual(by_type['Tuition']['before_balance'],1200)
        self.assertEqual(by_type['Tuition']['after_balance'],1000)
        self.assertEqual(by_type['Books']['after_balance'],250)
        self.assertTrue(all(q.startswith('SELECT') for q,_ in cursor.queries))
    def test_custom_student_amount_wins_and_missing_head_uses_master(self):
        cursor=ReceiptCursor(overrides=[dict(Type='Tuition',Amount=800)])
        receipt=self.receipt(cursor);summary=self.summary(cursor)
        self.assertEqual(receipt['payment']['before_outstanding'],1100)
        self.assertEqual(receipt['payment']['after_outstanding'],850)
        self.assertEqual({r['FeeType']:r['TotalFee'] for r in summary['fee_data']},{'Tuition':800,'Books':300})
    def test_zero_student_override_does_not_revert_to_class_amount(self):
        cursor=ReceiptCursor(overrides=[dict(Type='Tuition',Amount=0)])
        self.assertEqual(fees._effective_fee_amounts(cursor,'QA','I','2026-2027','Regular',False),{'Tuition':0,'Books':300})
    def test_hostel_seat_and_non_due_fee_eligibility(self):
        masters=[dict(Type='Tuition',Amount=1200,AddToDue=1,StudSeatType='ALL'),dict(Type='Hostel',Amount=2000,AddToDue=1,StudSeatType='hostel'),dict(Type='Bus',Amount=500,AddToDue=1,StudSeatType='Bus'),dict(Type='Not a due',Amount=999,AddToDue=0,StudSeatType='ALL')]
        cursor=ReceiptCursor(masters=masters)
        self.assertEqual(fees._effective_fee_amounts(cursor,'QA','I','2026-2027','Regular',False),{'Tuition':1200})
        self.assertEqual(fees._effective_fee_amounts(cursor,'QA','I','2026-2027','Bus',True),{'Tuition':1200,'Hostel':2000,'Bus':500})
    def test_fines_non_dues_and_concessions_do_not_offset_other_heads(self):
        cursor=ReceiptCursor(paid={'Tuition':200,'Fine':10},prior={'Tuition':100,'Fine':30,'Donation':20},concessions={'Tuition':100,'Donation':900})
        receipt=self.receipt(cursor)
        self.assertEqual(receipt['payment']['before_outstanding'],1300)
        self.assertEqual(receipt['payment']['after_outstanding'],1100)
        self.assertEqual(receipt['payment']['fee_paid'],200)
        self.assertEqual(receipt['payment']['fine_amount'],10)
        self.assertEqual(receipt['payment']['total_collected'],210)
    def test_reprint_preserves_concession_after_its_validity_ends(self):
        cursor = ReceiptCursor(paid={"Tuition": 200})
        cursor.rows[0]["ConcessionSnapshot"] = '{"Tuition": 100}'
        receipt = self.receipt(cursor)
        self.assertEqual(receipt["payment"]["before_outstanding"], 1400)
        self.assertEqual(receipt["payment"]["after_outstanding"], 1200)
        self.assertFalse(any("FROM fee_consessions" in query for query, _ in cursor.queries))

    def test_overpaid_head_cannot_hide_another_heads_balance(self):
        receipt=self.receipt(ReceiptCursor(paid={'Books':50},prior={'Tuition':1400}))
        self.assertEqual(receipt['payment']['before_outstanding'],300)
        self.assertEqual(receipt['payment']['after_outstanding'],250)
    def test_fully_paid_receipt_keeps_paid_status(self):
        receipt=self.receipt(ReceiptCursor(paid={'Tuition':1200,'Books':300}))
        self.assertEqual(receipt['payment']['after_outstanding'],0)
        self.assertEqual(receipt['payment']['status'],'Paid')
    def test_reprint_uses_receipt_course_and_academic_year(self):
        cursor=ReceiptCursor();cursor.student['Course']='New Class'
        self.receipt(cursor)
        course_queries=[params for query,params in cursor.queries if 'FROM fees_feestructure' in query and 'FROM fees_studentfeesstructure' not in query]
        self.assertEqual(course_queries,[('I','2026-2027')])

if __name__=='__main__':unittest.main()
