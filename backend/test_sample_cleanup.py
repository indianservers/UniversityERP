import unittest
from fastapi import HTTPException
from sample_data_cleanup import CleanupPlan,same_record,predicate,restore_cell,payload_ownership

class CleanupOwnershipTests(unittest.TestCase):
    def test_json_drafts_distinguish_sample_only_and_mixed_items(self):
        domains={('inventory_items','id'):{'4'}}
        self.assertEqual(payload_ownership({'lines':[{'item_id':4}]},domains),(True,False))
        self.assertEqual(payload_ownership({'lines':[{'item_id':4},{'item_id':9}]},domains),(True,True))
        self.assertEqual(payload_ownership({'lines':[{'item_id':9}]},domains),(False,True))
    def test_related_binary_attachments_restore_their_bytes(self):
        payload=b'\x89PNG\x00\xfftest'
        self.assertEqual(restore_cell({'Type':'longblob'},payload.hex()),payload)
        self.assertEqual(restore_cell({'Type':'bit(1)'},'01'),1)
        self.assertEqual(restore_cell({'Type':'varchar(45)'},'01'),'01')
    def test_editing_sample_name_does_not_lose_ownership(self):
        self.assertTrue(same_record('studfulldetails',{'Stud_ID':'SAMPLE-X','Stud_Name':'Original'},{'Stud_ID':'SAMPLE-X','Stud_Name':'Edited'}))

    def test_reused_master_key_is_not_the_original_sample(self):
        self.assertFalse(same_record('primarydata_courses',{'ID':3,'Course':'SAMPLE Class'},{'ID':3,'Course':'Actual Class'}))

    def test_reused_dependent_key_for_real_student_is_preserved(self):
        self.assertFalse(same_record('exams_marks',{'ID':3,'Stud_ID':'SAMPLE-X'},{'ID':3,'Stud_ID':'ACTUAL-X'}))

    def test_recreated_resource_timestamp_is_not_same_record(self):
        self.assertFalse(same_record('library_v2_titles',{'id':3,'created_at':'2026-11-01'},{'id':3,'created_at':'2026-11-07'}))

    def plan(self):
        plan=CleanupPlan.__new__(CleanupPlan)
        plan.columns={'library_v2_loans':[{'COLUMN_NAME':'stud_id'},{'COLUMN_NAME':'copy_id'}],'student_health_notes':[{'COLUMN_NAME':'stud_id'},{'COLUMN_NAME':'recorded_by'}]}
        plan.foreign=[];plan.domains={('studfulldetails','stud_id'):{'SAMPLE-X'},('library_v2_copies','id'):{'5'}}
        return plan

    def test_real_borrower_of_sample_copy_blocks_removal(self):
        with self.assertRaises(HTTPException):self.plan().mixed('library_v2_loans',{'stud_id':'ACTUAL-X','copy_id':5})

    def test_sample_borrower_of_real_copy_blocks_removal(self):
        with self.assertRaises(HTTPException):self.plan().mixed('library_v2_loans',{'stud_id':'SAMPLE-X','copy_id':9})

    def test_sample_health_note_can_have_real_staff_author(self):
        self.plan().mixed('student_health_notes',{'stud_id':'SAMPLE-X','recorded_by':'actual-admin'})

    def test_composite_key_predicate_binds_every_key(self):
        sql,params=predicate({'stud_id':'SAMPLE-X','kind':'note'})
        self.assertEqual(sql,'`stud_id`=%s AND `kind`=%s');self.assertEqual(params,('SAMPLE-X','note'))

if __name__=='__main__':unittest.main()
