"""Read-only review metadata contract without a database or router side effects."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest

source = ast.parse(Path(__file__).with_name('ExamsMarksRouter.py').read_text(encoding='utf-8'))
node = next(item for item in source.body if isinstance(item, ast.FunctionDef) and item.name == '_attach_marks_review_status')
namespace = {'mw': SimpleNamespace(scope_key=lambda course, section, year, exam: '|'.join([course, section, year, exam]))}
exec(compile(ast.Module(body=[node], type_ignores=[]), '<review-metadata>', 'exec'), namespace)
attach = namespace['_attach_marks_review_status']

class Cursor:
    def __init__(self, ready=True):
        self.ready = ready
        self.calls = []
    def execute(self, sql, params=()):
        self.calls.append((sql, params))
    def fetchone(self):
        return {'table': 'marks_workspace'} if self.ready else None
    def fetchall(self):
        return [{'scope': 'VI|A|2026-27|FA', 'status': 'approved'}, {'scope': 'VI|B|2026-27|FA', 'status': 'draft'}]

class ReviewMetadataTests(unittest.TestCase):
    def test_read_status_by_exact_class_section_year_exam(self):
        cursor = Cursor()
        rows = [{'section': 'A'}, {'section': 'B'}, {'section': 'C'}]
        attach(cursor, rows, 'VI', '2026-27', 'FA')
        self.assertEqual([r['review_status'] for r in rows], ['approved', 'draft', 'unreviewed'])
        self.assertTrue(all(sql.startswith(('SHOW ', 'SELECT ')) for sql, _ in cursor.calls))
        self.assertEqual(cursor.calls[1][1], ('VI|A|2026-27|FA', 'VI|B|2026-27|FA', 'VI|C|2026-27|FA'))
    def test_absent_workspace_is_unreviewed_without_creating_tables(self):
        cursor = Cursor(False)
        rows = [{'section': 'A'}]
        attach(cursor, rows, 'VI', '2026-27', 'FA')
        self.assertEqual(rows[0]['review_status'], 'unreviewed')
        self.assertEqual(len(cursor.calls), 1)
    def test_no_roster_avoids_empty_in_query(self):
        cursor = Cursor()
        attach(cursor, [], 'VI', '2026-27', 'FA')
        self.assertEqual(len(cursor.calls), 1)

if __name__ == '__main__':
    unittest.main()
