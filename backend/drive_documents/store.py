from contextlib import contextmanager
import json

from fastapi import HTTPException
from .policy import digest


class Store:
    def __init__(self, conn, scope):
        self.conn, self.scope = conn, scope

    def rows(self, sql, args=()):
        cursor = self.conn.cursor(dictionary=True)
        try:
            cursor.execute(sql, args)
            return cursor.fetchall() if cursor.with_rows else []
        except Exception as exc:
            if getattr(exc, 'errno', None) == 1146:
                raise HTTPException(503, 'Drive documents migration is required for this school database.') from None
            raise
        finally:
            cursor.close()

    def one(self, sql, args=()):
        rows = self.rows(sql, args)
        return rows[0] if rows else None

    def execute(self, sql, args=()):
        self.rows(sql, args)

    def commit(self): self.conn.commit()

    def audit(self, user, action, document_id='', version=None, details=None):
        self.execute('INSERT INTO drive_document_audit(scope,document_id,version,actor,action,details) VALUES(%s,%s,%s,%s,%s,%s)',
                     (self.scope, document_id, version, user['username'], action, json.dumps(details or {}, sort_keys=True)))

    @contextmanager
    def lock(self):
        # Serializes folder allocation, replacement versions, disconnect and safe retries per school.
        name = 'dd:' + self.scope[:60]
        if not (self.one('SELECT GET_LOCK(%s,5) AS acquired', (name,)) or {}).get('acquired'):
            raise HTTPException(503, 'Another document operation is finishing. Retry shortly.', headers={'Retry-After': '5'})
        try: yield
        finally:
            self.conn.rollback()
            self.one('SELECT RELEASE_LOCK(%s) AS released', (name,))

    def config(self):
        return self.one('SELECT * FROM drive_document_connections WHERE scope=%s', (self.scope,))

    def document(self, document_id):
        row = self.one('SELECT * FROM drive_document_records WHERE scope=%s AND id=%s', (self.scope, document_id))
        if not row: raise HTTPException(404, 'Document not found.')
        return row

    def version(self, document_id, version):
        row = self.one('SELECT * FROM drive_document_versions WHERE document_id=%s AND version=%s', (document_id, version))
        if not row: raise HTTPException(404, 'Document version not found.')
        return row

    def context(self, user, doc, version=None):
        identity = self.one('SELECT student_id,staff_id FROM drive_document_identities WHERE scope=%s AND username=%s', (self.scope, user['username']))
        context = {'scope': self.scope, 'identity': identity, 'assignments': [], 'linked_children': {}, 'released_students': [], 'grants': []}
        if user['role'] == 'parent':
            # Use the existing parent-child relation AND its fees/exams restrictions.
            rows = self.rows('SELECT stud_id,COALESCE(can_view_fees,1) AS can_view_fees,COALESCE(can_view_exams,1) AS can_view_exams FROM Parent_Student_Map WHERE parent_username=%s', (user['username'],))
            context['linked_children'] = {str(r['stud_id']): r for r in rows}
        if user['role'] in {'parent', 'student'}:
            context['released_students'] = [r['student_id'] for r in self.rows('SELECT student_id FROM drive_document_releases WHERE scope=%s AND document_id=%s AND version=%s', (self.scope, doc['id'], version or doc['current_version']))]
        if user['role'] in {'teacher', 'faculty'}:
            context['assignments'] = self.rows('SELECT academic_year,course,section,subject FROM drive_document_assignments WHERE scope=%s AND username=%s', (self.scope, user['username']))
        context['grants'] = [r['permission'] for r in self.rows('SELECT permission FROM drive_document_grants WHERE scope=%s AND document_id=%s AND username=%s', (self.scope, doc['id'], user['username']))]
        return context

    def folder(self, drive, path, parent):
        key = digest(parent + '/' + '/'.join(path))
        row = self.one('SELECT * FROM drive_document_folders WHERE scope=%s AND path_hash=%s', (self.scope, key))
        if not row:
            row = {'drive_id': drive.generate_id(), 'folder_name': path[-1]}
            self.execute('INSERT INTO drive_document_folders(scope,path_hash,drive_id,parent_id,folder_name) VALUES(%s,%s,%s,%s,%s)', (self.scope, key, row['drive_id'], parent, row['folder_name']))
            self.commit()
        # Reusing the same reserved ID makes interrupted folder creation safe too.
        try: drive.verify_private(row['drive_id'], self.scope, folder=True)
        except HTTPException as exc:
            if exc.status_code != 410: raise
            drive.create_folder(row['drive_id'], row['folder_name'], self.scope, parent)
        return row['drive_id']
