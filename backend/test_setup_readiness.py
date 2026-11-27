import unittest
from SetupReadiness import get_student_setup_readiness
class Cursor:
 def __init__(self,courses=(),sections=(),years=(),current=''):
  self.results=iter([[{'Course':c} for c in courses],[{'Course':c,'Section':s} for c,s in sections],[{'AcademicYears':y} for y in years],{'AcademicYear':current},{'total':0},{'total':0},{'total':0}])
 def execute(self,*args): self.value=next(self.results)
 def fetchall(self): return self.value
 def fetchone(self): return self.value
class SchoolSetupTests(unittest.TestCase):
 def test_empty_school(self):
  r=get_student_setup_readiness(Cursor());self.assertFalse(r['ready']);self.assertEqual(sum(t['complete'] for t in r['tasks'] if t['mandatory']),0)
 def test_section_for_every_class(self):
  self.assertFalse(get_student_setup_readiness(Cursor(['1','2'],[('1','A')],['2026-27'],'2026-27'))['ready'])
 def test_current_year_in_list(self):
  self.assertFalse(get_student_setup_readiness(Cursor(['1'],[('1','A')],['2026-27'],'2025-26'))['ready'])
 def test_recommended_does_not_block(self):
  r=get_student_setup_readiness(Cursor(['1'],[('1','A')],['2026-27'],'2026-27'));self.assertTrue(r['ready']);self.assertFalse(any(t['complete'] for t in r['tasks'] if not t['mandatory']))
 def test_missing_section_names_only_affected_classes(self):
  r=get_student_setup_readiness(Cursor(['1','2','3'],[('1','A')],['2026-27'],'2026-27'))
  task=next(t for t in r['tasks'] if t['id']=='sections')
  self.assertEqual(r['classes_without_sections'],['2','3'])
  self.assertEqual(task['missing'],['2 → Sections are missing. Add at least one section.','3 → Sections are missing. Add at least one section.'])
 def test_completed_tasks_have_no_missing_details(self):
  r=get_student_setup_readiness(Cursor(['1'],[('1','A')],['2026-27'],'2026-27'))
  self.assertTrue(all(not t['missing'] for t in r['tasks'] if t['complete']))
 def test_empty_school_explains_dependencies(self):
  tasks={t['id']:t for t in get_student_setup_readiness(Cursor())['tasks']}
  self.assertIn('first',tasks['sections']['missing'][0])
  self.assertIn('first',tasks['current_year']['missing'][0])
  self.assertTrue(tasks['medium']['missing'])
 def test_invalid_current_year_names_missing_value(self):
  r=get_student_setup_readiness(Cursor(['1'],[('1','A')],['2026-27'],'2025-26'))
  task=next(t for t in r['tasks'] if t['id']=='current_year')
  self.assertIn('2025-26',task['missing'][0])
if __name__=='__main__': unittest.main()
