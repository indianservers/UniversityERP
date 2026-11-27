"""Academic profile validation and stable-row update regression tests."""
import unittest
import os
os.environ.setdefault("ERP_AUTH_SECRET", "faculty-unit-tests-only-secret-32-characters")
from pydantic import ValidationError
from fastapi import HTTPException
from FacultyHRMRouter import FacultyProfilePayload, FacultyEducationItem, FacultyPublicationItem, sync_faculty_academic_rows, faculty_profile_revision, validate_faculty_document_dates

class Cursor:
    def __init__(self, rows):
        self.rows = rows
        self.calls = []
    def execute(self, query, params=None):
        self.calls.append((query, params))
    def fetchall(self):
        return self.rows

class AcademicProfileTests(unittest.TestCase):
    def test_document_dates_are_valid_and_in_order(self):
        for dates in [('2026-02-30', '', ''), ('2026-11-08', '2026-11-07', ''), ('', '2026-11-08', '2026-11-09')]:
            with self.subTest(dates=dates), self.assertRaises(HTTPException) as caught:
                validate_faculty_document_dates(*dates)
            self.assertEqual(caught.exception.status_code, 400)
        validate_faculty_document_dates('', '', '')
        validate_faculty_document_dates('2026-11-08', '2026-11-08', '2026-11-08')

    def test_metadata_validation(self):
        for data in ({'skills':[{'name':'Python'},{'name':'python'}]}, {'photo':'data:image/svg+xml;base64,AAAA'}, {'experience_records':[{'organization':'AU','designation':'Prof','start_date':'2024-01-01','end_date':'2020-01-01'}]}, {'education_details':'invalid'}):
            with self.assertRaises(ValidationError):
                FacultyProfilePayload(faculty_id='A',first_name='Teacher',academic_data=data)
    def test_legacy_payload_omits_new_data(self):
        payload = FacultyProfilePayload(faculty_id='A',first_name='Teacher')
        self.assertNotIn('academic_data',payload.model_fields_set)
        self.assertNotIn('education_background',payload.model_fields_set)

    def test_research_publication_payload_preserves_full_research_metadata(self):
        publication = FacultyPublicationItem(
            publication_type='Book Chapter', title='Climate Systems', authors='A. Faculty; B. Researcher',
            book_title='Applied Earth Science', editors='C. Editor', publisher_or_journal='Academic Press',
            publication_date='2025-04-12', publication_year='2025', doi='10.1234/example.doi',
            isbn_issn='978-1-2345-6789-0', volume_pages='Vol 2, pp. 10-25', indexed_in='Scopus',
            url='https://example.edu/publications/climate', keywords='climate, modelling',
            abstract='A research abstract.', remarks='Peer reviewed',
        )
        payload = FacultyProfilePayload(faculty_id='A', first_name='Teacher', publications=[publication])
        self.assertEqual(payload.publications[0].doi, '10.1234/example.doi')
        self.assertEqual(payload.publications[0].abstract, 'A research abstract.')
    def test_single_change_keeps_unrelated_row_ids(self):
        cursor=Cursor([{'ID':'one','Qualify_Exam':'MSc'},{'ID':'two','Qualify_Exam':'PhD'}])
        sync_faculty_academic_rows(cursor,'FAC','facultyacademicdetails','Faculty_ID','ID',
            [FacultyEducationItem(id='one',qualify_exam='MSc Math'),FacultyEducationItem(id='two',qualify_exam='PhD')],{'qualify_exam':'Qualify_Exam'})
        writes=[(q,p) for q,p in cursor.calls if q.startswith(('UPDATE','INSERT','DELETE'))]
        self.assertEqual(len(writes),1)
        self.assertTrue(writes[0][0].startswith('UPDATE'))
        self.assertEqual(writes[0][1],('MSc Math','one','FAC'))
    def test_foreign_record_id_rejected(self):
        with self.assertRaises(HTTPException):
            sync_faculty_academic_rows(Cursor([]),'FAC','facultyacademicdetails','Faculty_ID','ID',[FacultyEducationItem(id='other',qualify_exam='MSc')],{'qualify_exam':'Qualify_Exam'})
    def test_legacy_identical_rows_reused(self):
        cursor=Cursor([{'ID':'old','Qualify_Exam':'MSc'}])
        sync_faculty_academic_rows(cursor,'FAC','facultyacademicdetails','Faculty_ID','ID',[FacultyEducationItem(qualify_exam='MSc')],{'qualify_exam':'Qualify_Exam'})
        self.assertEqual(len(cursor.calls),1)
    def test_revision_changes_only_when_saved_profile_changes(self):
        a={'faculty_id':'A','first_name':'One','timeline':[]}
        self.assertEqual(faculty_profile_revision(a),faculty_profile_revision({**a,'timeline':[{'title':'event'}]}))
        self.assertNotEqual(faculty_profile_revision(a),faculty_profile_revision({**a,'first_name':'Two'}))

if __name__=='__main__':unittest.main()
