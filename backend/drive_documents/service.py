from __future__ import annotations

import hashlib
import json
import re
import uuid

from fastapi import HTTPException
from . import google
from .policy import CATEGORIES, allowed, clean_id, digest, folder_parts, validate_file


class Documents:
    def __init__(self, store, user, drive_factory=google.Drive):
        self.store, self.user, self.drive_factory = store, user, drive_factory

    def authorize(self, doc, action, version=None):
        if not allowed(self.user, doc, action, self.store.context(self.user, doc, version)):
            raise HTTPException(403, 'You do not have permission for this document action.')

    def connected(self):
        config = self.store.config()
        if not config or not config['enabled'] or not config['refresh_token']:
            raise HTTPException(409, 'Google Drive documents is disconnected. Ask an administrator to connect it.')
        drive = self.drive_factory(google.decrypt(config['refresh_token'], self.store.scope))
        if not config['root_id']: raise HTTPException(409, 'An administrator must select a private storage folder.')
        drive.verify_private(config['root_id'], self.store.scope, folder=True)
        return drive, config

    def normalize(self, values):
        category = values.get('category')
        if category not in CATEGORIES: raise HTTPException(422, 'Invalid document category.')
        record_type, classification, _ = CATEGORIES[category]
        doc = {key: clean_id(values.get(key), key, False) for key in ('record_id', 'academic_year', 'course', 'section', 'subject', 'circular_category')}
        doc.update(category=category, classification=classification, record_type=record_type, scope=self.store.scope)
        if category == 'admission' and values.get('record_type') == 'admission':
            doc['record_type'] = record_type = 'admission'
        requested = values.get('classification') or classification
        if requested not in {'standard', 'identity', 'medical', 'financial', 'employment'}:
            raise HTTPException(422, 'Invalid document classification.')
        if classification != 'standard' and requested not in {classification, 'medical'}:
            raise HTTPException(422, 'A sensitive document cannot be downgraded to a less restricted classification.')
        doc['classification'] = requested
        source_ref = str(values.get('source_ref') or '').strip()
        if len(source_ref) > 180 or any(ord(c) < 32 for c in source_ref): raise HTTPException(422, 'Invalid source reference.')
        doc['source_ref'] = source_ref
        doc['admission_year'] = ''
        if record_type == 'admission':
            lead = self.store.one('SELECT id,academic_year FROM admissions_pipeline_leads WHERE id=%s', (clean_id(doc['record_id']),))
            if not lead: raise HTTPException(404, 'Save the admission lead before uploading forms.')
            doc['admission_year'] = str(lead.get('academic_year') or 'Intake year not recorded')
        elif record_type == 'student':
            record = self.store.one('SELECT Stud_ID,Course,Section,Doj,Batch FROM studfulldetails WHERE Stud_ID=%s', (clean_id(doc['record_id']),))
            if not record: raise HTTPException(404, 'Save/select an existing student before uploading documents.')
            # Student primary key is stable across promotions. Admission metadata is frozen on creation.
            year = re.search(r'(?:19|20)\d{2}', str(record.get('Doj') or record.get('Batch') or ''))
            doc['admission_year'] = year[0] if year else 'Admission year not recorded'
            doc['course'] = doc['course'] or str(record.get('Course') or '')
            doc['section'] = doc['section'] or str(record.get('Section') or '')
        elif record_type == 'staff':
            if not self.store.one('SELECT Facultyid FROM faculty WHERE Facultyid=%s', (clean_id(doc['record_id']),)):
                raise HTTPException(404, 'Select an existing staff record.')
        elif record_type == 'school': doc['record_id'] = str(self.user['school_id'])
        else: doc['record_id'] = digest(json.dumps([doc['academic_year'], doc['course'], doc['section'], doc['subject']]))[:32]
        if category in {'report_card', 'fee_receipt', 'learning_material', 'circular'}:
            if not doc['academic_year'] or not self.store.one('SELECT AcademicYears FROM academicyears WHERE AcademicYears=%s', (doc['academic_year'],)):
                raise HTTPException(422, 'Select an existing academic year.')
        if category in {'report_card', 'learning_material'}:
            if not doc['course'] or not doc['section']:
                raise HTTPException(422, 'Class and section are required for this document.')
        if category == 'learning_material' and not doc['subject']:
            raise HTTPException(422, 'A subject is required for learning materials.')
        return doc

    def upload(self, values, filename, content, operation_key, document_id=None, expected_version=None):
        store = self.store
        clean_id(operation_key, 'Retry key')
        config = store.config() or {}
        filename, mime = validate_file(filename, content, int(config.get('max_bytes') or 26214400))
        sha = hashlib.sha256(content).hexdigest()
        with store.lock():
            if document_id:
                doc = store.document(document_id)
                if doc['deleted_at']: raise HTTPException(410, 'This document has been deleted.')
                self.authorize(doc, 'replace')
            else:
                doc = self.normalize(values)
                doc.update(id='', current_version=0, state='draft', deleted_at=None)
                self.authorize(doc, 'upload')
                # A logical source (receipt number / report exam) survives regenerated PDF byte changes.
                key = digest(json.dumps([doc['record_type'], doc['record_id'], doc['category'], doc['academic_year'], doc['source_ref'] or (sha + filename)], separators=(',', ':')))
                existing = store.one('SELECT * FROM drive_document_records WHERE scope=%s AND logical_key=%s', (store.scope, key))
                if existing:
                    doc = existing
                    if doc['deleted_at']: raise HTTPException(409, 'This source document was deleted; create a new source reference to restore it.')
                    self.authorize(doc, 'replace')
                doc['logical_key'] = key
            fingerprint = digest(json.dumps({'document': document_id or doc['logical_key'], 'values': values if not document_id else {}, 'sha': sha, 'filename': filename, 'expected': expected_version}, sort_keys=True))
            op_key = digest(self.user['username'] + ':' + operation_key)
            op = store.one('SELECT * FROM drive_document_operations WHERE scope=%s AND operation_key=%s', (store.scope, op_key))
            if op:
                if op['request_hash'] != fingerprint: raise HTTPException(409, 'Retry key was already used for different content or metadata.')
                doc = store.document(op['document_id'])
                self.authorize(doc, 'replace' if document_id else 'upload')
                version = store.version(doc['id'], op['version'])
                if op['completed']: return self.summary(doc, version)
            else:
                if expected_version is not None and expected_version != doc['current_version']:
                    raise HTTPException(409, 'Document changed. Refresh before replacing it.')
                if document_id and expected_version is None: raise HTTPException(422, 'Expected version is required for replacement.')
                if doc['id']:
                    latest = store.one('SELECT * FROM drive_document_versions WHERE document_id=%s ORDER BY version DESC LIMIT 1', (doc['id'],))
                    if latest and latest['status'] == 'pending': raise HTTPException(409, 'An upload is pending. Retry it with the original file and retry key.')
                    if latest and latest['sha256'] == sha and latest['filename'] == filename and latest['status'] == 'ready':
                        store.execute('INSERT INTO drive_document_operations(scope,operation_key,request_hash,document_id,version,completed) VALUES(%s,%s,%s,%s,%s,TRUE)', (store.scope, op_key, fingerprint, doc['id'], latest['version']))
                        store.commit()
                        return self.summary(doc, latest)
                drive, config = self.connected()
                if not doc['id']:
                    doc['id'] = uuid.uuid4().hex
                    keys = ['id', 'scope', 'logical_key', 'category', 'classification', 'record_type', 'record_id', 'academic_year', 'admission_year', 'course', 'section', 'subject', 'circular_category', 'source_ref']
                    store.execute('INSERT INTO drive_document_records(' + ','.join(keys) + ',created_by) VALUES(' + ','.join(['%s'] * (len(keys) + 1)) + ')', tuple(doc[k] for k in keys) + (self.user['username'],))
                number = doc['current_version'] + 1
                version = dict(document_id=doc['id'], version=number, drive_file_id=drive.generate_id(), filename=filename, mime_type=mime,
                               size_bytes=len(content), sha256=sha, md5=hashlib.md5(content, usedforsecurity=False).hexdigest(), status='pending', upload_session=None)
                store.execute('INSERT INTO drive_document_versions(document_id,version,drive_file_id,filename,mime_type,size_bytes,sha256,md5,uploaded_by) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',
                              tuple(version[k] for k in ('document_id','version','drive_file_id','filename','mime_type','size_bytes','sha256','md5')) + (self.user['username'],))
                store.execute('INSERT INTO drive_document_operations(scope,operation_key,request_hash,document_id,version) VALUES(%s,%s,%s,%s,%s)', (store.scope, op_key, fingerprint, doc['id'], number))
                store.audit(self.user, 'upload_started', doc['id'], number)
                store.commit()  # Durable reserved ID BEFORE the first content request to Google.
            drive, config = self.connected()
            parent = config['root_id']
            parts = folder_parts(doc)
            for index in range(len(parts)):
                parent = store.folder(drive, parts[:index + 1], parent)

            def checkpoint(session, count):
                store.execute('UPDATE drive_document_versions SET upload_session=%s,uploaded_bytes=%s WHERE document_id=%s AND version=%s',
                              (google.encrypt(session, store.scope), count, doc['id'], version['version']))
                store.commit()

            session = google.decrypt(version['upload_session'], store.scope) if version.get('upload_session') else None
            drive.upload(version, doc, parent, content, session, checkpoint)
            store.execute("UPDATE drive_document_versions SET status='ready',uploaded_bytes=size_bytes,upload_session=NULL WHERE document_id=%s AND version=%s", (doc['id'], version['version']))
            store.execute("UPDATE drive_document_records SET current_version=%s,state='draft' WHERE scope=%s AND id=%s", (version['version'], store.scope, doc['id']))
            store.execute('UPDATE drive_document_operations SET completed=TRUE WHERE scope=%s AND operation_key=%s', (store.scope, op_key))
            store.audit(self.user, 'replace' if version['version'] > 1 else 'upload', doc['id'], version['version'])
            store.commit()
            doc.update(current_version=version['version'], state='draft')
            version['status'] = 'ready'
            return self.summary(doc, version)

    @staticmethod
    def summary(doc, version):
        keys = ('id','category','classification','record_type','record_id','academic_year','course','section','subject','admission_year','state','current_version','source_ref','created_at','deleted_at')
        result = {k: doc.get(k) for k in keys}
        result.update({k: version.get(k) for k in ('version','filename','mime_type','size_bytes','status','uploaded_by','published_at','created_at')})
        # Metadata contains the file ID as required; it is never a bearer URL or a public permission.
        result['drive_file_id'] = version['drive_file_id']
        return result

    def list(self, filters, before=None):
        visible = "(deleted_at IS NULL OR state='deleting')" if self.user['role']=='admin' else 'deleted_at IS NULL'
        where, args = ['scope=%s', visible], [self.store.scope]
        if filters.get('record_type') == 'student' and filters.get('record_id'):
            table = self.store.one("SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='admissions_pipeline_leads'")
            association = "(record_type='student' AND record_id=%s"
            args.append(filters['record_id'])
            if table and table['present']:
                association += " OR record_type='admission' AND record_id IN (SELECT CAST(id AS CHAR) FROM admissions_pipeline_leads WHERE converted_student_id=%s)"
                args.append(filters['record_id'])
            association += ' OR EXISTS(SELECT 1 FROM drive_document_releases r WHERE r.scope=drive_document_records.scope AND r.document_id=drive_document_records.id AND r.version=drive_document_records.current_version AND r.student_id=%s))'
            args.append(filters['record_id'])
            where.append(association)
        else:
            for key in ('record_type','record_id'):
                if filters.get(key): where.append(key + '=%s'); args.append(filters[key])
        for key in ('category','academic_year'):
            if filters.get(key): where.append(key + '=%s'); args.append(filters[key])
        if before: where.append('id<%s'); args.append(before)
        rows = self.store.rows('SELECT * FROM drive_document_records WHERE ' + ' AND '.join(where) + ' ORDER BY id DESC LIMIT 100', tuple(args))
        result = []
        for doc in rows:
            if allowed(self.user, doc, 'read', self.store.context(self.user, doc)):
                version = self.store.version(doc['id'], doc['current_version']) if doc['current_version'] else self.store.one('SELECT * FROM drive_document_versions WHERE document_id=%s ORDER BY version DESC LIMIT 1', (doc['id'],))
                if version: result.append(self.summary(doc, version))
        return {'data': result, 'next_cursor': rows[-1]['id'] if len(rows) == 100 else None}

    def publish(self, document_id, recipients, expected_version):
        store = self.store
        with store.lock():
            doc = store.document(document_id)
            self.authorize(doc, 'publish')
            if doc['deleted_at'] or doc['current_version'] != expected_version: raise HTTPException(409, 'Refresh the document before publishing.')
            if doc['classification'] != 'standard' and doc['category'] != 'fee_receipt':
                raise HTTPException(403, 'Identity, medical and employment documents cannot be released to student/parent portals.')
            if doc['record_type'] == 'student':
                if recipients and set(recipients) != {doc['record_id']}: raise HTTPException(422, 'A student document can only be released to its associated student.')
                recipients = [doc['record_id']]
            if not recipients or len(recipients) > 2000: raise HTTPException(422, 'Select 1–2000 intended student recipients.')
            for student in set(recipients):
                record = store.one('SELECT Stud_ID,Course,Section FROM studfulldetails WHERE Stud_ID=%s', (student,))
                if not record: raise HTTPException(422, 'A recipient is not an existing student in this school.')
                if doc['record_type'] == 'class' and (record['Course'] != doc['course'] or record['Section'] != doc['section']):
                    raise HTTPException(422, 'Learning material recipients must belong to its class and section.')
            version = store.version(doc['id'], doc['current_version'])
            if version['status'] != 'ready': raise HTTPException(409, 'Upload must finish before publishing.')
            store.execute('DELETE FROM drive_document_releases WHERE scope=%s AND document_id=%s AND version=%s', (store.scope, doc['id'], expected_version))
            for student in set(recipients):
                store.execute('INSERT INTO drive_document_releases(scope,document_id,version,student_id) VALUES(%s,%s,%s,%s)', (store.scope, doc['id'], expected_version, student))
            store.execute("UPDATE drive_document_records SET state='published' WHERE scope=%s AND id=%s", (store.scope, doc['id']))
            store.execute('UPDATE drive_document_versions SET published_at=CURRENT_TIMESTAMP,published_by=%s WHERE document_id=%s AND version=%s', (self.user['username'], doc['id'], expected_version))
            store.audit(self.user, 'publish', doc['id'], expected_version, {'recipient_count': len(set(recipients))})
            store.commit()

    def content(self, document_id, version=None, preview=False):
        doc = self.store.document(document_id)
        number = version or doc['current_version']
        self.authorize(doc, 'read', number)
        row = self.store.version(doc['id'], number)
        if doc['deleted_at'] or row['status'] != 'ready': raise HTTPException(410, 'Document content is unavailable.')
        if self.user['role'] in {'parent','student'} and not row['published_at']: raise HTTPException(403, 'This version is not published.')
        drive, _ = self.connected()
        meta = drive.verify_private(row['drive_file_id'], self.store.scope)
        if meta.get('appProperties', {}).get('document_id') != doc['id']: raise HTTPException(409, 'Drive document association was changed outside the ERP.')
        data = drive.download(row['drive_file_id'], int(row['size_bytes']))
        if hashlib.sha256(data).hexdigest() != row['sha256']: raise HTTPException(409, 'Drive content was modified outside the ERP. Restore the version before downloading.')
        self.store.audit(self.user, 'preview' if preview else 'download', doc['id'], number)
        self.store.commit()
        return row, data

    def delete(self, document_id, confirm, expected_version):
        if confirm != 'DELETE': raise HTTPException(422, 'Confirm deletion by sending DELETE.')
        store = self.store
        with store.lock():
            doc = store.document(document_id)
            self.authorize(doc, 'delete')
            if doc['deleted_at']: return
            if doc['current_version'] != expected_version: raise HTTPException(409, 'Document changed; refresh before deleting.')
            # Tombstone first. A failed Google cleanup can be retried; no content is served after this commit.
            store.execute("UPDATE drive_document_records SET state='deleting',deleted_at=CURRENT_TIMESTAMP WHERE scope=%s AND id=%s", (store.scope, doc['id']))
            store.audit(self.user, 'delete_requested', doc['id'], expected_version)
            store.commit()
            self.cleanup_deleted(doc)

    def cleanup_deleted(self, doc):
        self.authorize(doc, 'delete')
        if not doc['deleted_at']: doc = self.store.document(doc['id'])
        if doc['state'] != 'deleting': return
        drive, _ = self.connected()
        for row in self.store.rows('SELECT drive_file_id FROM drive_document_versions WHERE document_id=%s', (doc['id'],)):
            try: drive.verify_private(row['drive_file_id'], self.store.scope)
            except HTTPException as exc:
                if exc.status_code != 410: raise
            drive.trash(row['drive_file_id'])
        self.store.execute("UPDATE drive_document_records SET state='deleted' WHERE scope=%s AND id=%s", (self.store.scope, doc['id']))
        self.store.audit(self.user, 'delete', doc['id'])
        self.store.commit()
