"""Versioned school schema upgrades, serialized per school and run in small batches."""
import hashlib
from concurrent.futures import ThreadPoolExecutor

import database
from FeeTerms import ensure_fee_terms_schema
from student_insurance import ensure_student_insurance_table
from tenant_work import school_job

VERSION = '20261120_exam_seating_v13'
COLLEGE_ATTENDANCE_VERSION = '20261120_college_faculty_attendance_v1'
COLLEGE_ATTENDANCE_OVERSIGHT_VERSION = '20261120_college_attendance_oversight_v1'
SCHOOL_PROMOTION_VERSION = '20261120_school_student_promotion_v1'
COLLEGE_DOCUMENT_VERSION = '20261120_college_document_issues_v1'
COLLEGE_OPERATIONS_VERSION = "2026-11-20-college-operations-v1"
COLLEGE_PROMOTION_VERSION = '20261120_college_term_promotion_v1'
COLLEGE_COE_VERSION = '20261120_college_coe_v1'
COLLEGE_COE_SCANS_VERSION = '20261120_college_coe_scans_v3'
COLLEGE_COE_EVALUATION_VERSION = '20261120_college_coe_evaluation_v1'
COLLEGE_COE_ISSUES_VERSION = '20261120_college_coe_scan_issues_v1'
COLLEGE_COE_QUALITY_VERSION = '20261120_college_coe_quality_v1'
COLLEGE_COE_MARKS_VERSION = '20261120_college_coe_marks_v1'
COLLEGE_COE_RELEASE_VERSION = '20261120_college_coe_release_v1'
COLLEGE_EXAM_AUTHORITY_VERSION = '20261120_college_exam_authority_v1'
COLLEGE_UNIVERSITY_SUBJECT_MAPPING_VERSION = '20261120_college_university_subject_mapping_v1'
STUDENT_INSURANCE_VERSION = '20261120_student_insurance_v1'
FEE_TERMS_VERSION = '20261122_fee_terms_v1'


def school_promotion(connection):
    from SchoolPromotionRouter import ensure_promotion_schema
    from institution_profiles import institution_profile

    with connection.cursor() as cursor:
        if not database._table_exists(cursor, 'school_profile'):
            return
        cursor.execute('SELECT institution_profile FROM school_profile WHERE id = 1')
        profile = cursor.fetchone()
    if profile and institution_profile(profile[0]) == 'school':
        ensure_promotion_schema(connection)


def college_attendance(connection):
    from CollegeAcademicsRouter import ensure_tables
    from institution_profiles import institution_profile

    cursor = connection.cursor()
    try:
        if not database._table_exists(cursor, 'school_profile'):
            return
        cursor.execute('SELECT institution_profile FROM school_profile WHERE id = 1')
        profile = cursor.fetchone()
    finally:
        cursor.close()
    if profile and institution_profile(profile[0]) != 'school':
        ensure_tables(connection)


def baseline(connection):
    import FacultyHRMRouter
    FacultyHRMRouter.ensure_faculty_hrm_tables(connection)
    import SetupRouter
    import LibraryRouter
    import HostelWorkspace
    import StudentWellbeingRouter
    import SampleDataRouter
    import FeePaymentRouter
    import CertificateRecordsRouter
    import ParentRouter
    import TransferCertificateRouter
    from certificate_builtin_seed import ensure_certificate_studio_builtins
    report = SetupRouter._run_database_repair(connection, verify_only=False)
    if not report.get('verification_passed'):
        raise RuntimeError('School schema verification failed')
    LibraryRouter.ensure_library_tables(connection)
    HostelWorkspace.ensure_tables(connection)
    StudentWellbeingRouter.ensure_student_wellbeing_tables(connection)
    SampleDataRouter.ensure_sample_data_tables(connection)
    FeePaymentRouter.ensure_fee_transaction_extensions(connection)
    CertificateRecordsRouter.ensure_student_certificate_log_table(connection)
    TransferCertificateRouter.ensure_transfer_certificate_tables(connection)
    ensure_certificate_studio_builtins(connection)
    ParentRouter._ensure_parent_notification_tables(connection)
    parent_cursor=connection.cursor()
    try:
        ParentRouter._ensure_parent_engagement_tables(parent_cursor)
        ParentRouter._ensure_parent_absence_notes_table(parent_cursor)
        connection.commit()
    finally:parent_cursor.close()
    import AuthRouter
    import UserManagementRouter
    import StudentSupportRouter
    import MegaCommunicationRouter
    import TelegramBotRouter
    import StatisticsRouter
    import homework_reminders
    from ExamSeatingRouter import ensure_workspace
    StudentSupportRouter.ensure_support_tables(connection)
    MegaCommunicationRouter.ensure_mega_communication_tables(connection)
    TelegramBotRouter.ensure_telegram_bot_tables(connection)
    StatisticsRouter.ensure_homepage_stats_tables(connection)
    homework_reminders.ensure_reminder_tables(connection)
    from InstituteWorkingDaysRouter import SCHEMA as institute_calendar_schema, ensure_calendar_schema
    cur = connection.cursor(buffered=True)
    try:
        ensure_workspace(cur)
        cur.execute(institute_calendar_schema)
        ensure_calendar_schema(connection)
        UserManagementRouter._ensure_users_table(cur)
        UserManagementRouter._ensure_user_page_access_table(cur)
        AuthRouter._auth_schema_bootstrap(cur)
        connection.commit()
    finally:
        cur.close()


@database.schema_maintenance()
def apply(connection, version=VERSION, migrate=baseline):
    database.assert_schema_writes_allowed('CREATE TABLE school_schema_versions', action='school migration')
    checksum = hashlib.sha256((version + ':baseline-repair+library+hostel+wellbeing+samples:v1').encode()).hexdigest()
    cur = connection.cursor(buffered=True)
    try:
        cur.execute('SELECT GET_LOCK(%s,0)', ('school-schema:' + connection.database,))
        if cur.fetchone()[0] != 1:
            raise RuntimeError('Another schema migration is running for this school')
        cur.execute('''CREATE TABLE IF NOT EXISTS school_schema_versions(
            version VARCHAR(100) PRIMARY KEY, checksum VARCHAR(64) NOT NULL,
            state VARCHAR(20) NOT NULL, error TEXT, applied_at TIMESTAMP NULL) ENGINE=InnoDB''')
        cur.execute('SELECT checksum,state FROM school_schema_versions WHERE version=%s', (version,))
        existing = cur.fetchone()
        if existing and existing[0] != checksum:
            raise RuntimeError('Applied migration checksum changed')
        if existing and existing[1] == 'applied':
            return dict(version=version, state='already_applied')
        cur.execute("INSERT INTO school_schema_versions(version,checksum,state) VALUES(%s,%s,'running') ON DUPLICATE KEY UPDATE state='running',error=NULL", (version, checksum))
        connection.commit()
        try:
            migrate(connection)
            cur.execute("UPDATE school_schema_versions SET state='applied',applied_at=UTC_TIMESTAMP() WHERE version=%s", (version,))
            connection.commit()
        except Exception as exc:
            connection.rollback()
            cur.execute("UPDATE school_schema_versions SET state='failed',error=%s WHERE version=%s", (type(exc).__name__, version))
            connection.commit()
            raise
        return dict(version=version, state='applied')
    finally:
        try:
            cur.execute('SELECT RELEASE_LOCK(%s)', ('school-schema:' + connection.database,)); cur.fetchone()
        finally:
            cur.close()


def batch(tenants, batch_size=10, concurrency=2):
    if not 1 <= batch_size <= 50 or not 1 <= concurrency <= 4:
        raise ValueError('Use batches of 1–50 schools and 1–4 migration workers')

    def run(tenant):
        try:
            with school_job(tenant.tenant_id):
                config = tenant.mysql_config(require_credentials=False)
                # Schema maintenance uses the separate company DBA, never the school login.
                conn = database.get_provisioning_connection(config['database'], host=config['host'], port=config['port'])
                if not conn:
                    raise RuntimeError('School maintenance connection unavailable')
                try:
                    result = apply(conn)
                    attendance = apply(conn, version=COLLEGE_ATTENDANCE_VERSION, migrate=college_attendance)
                    oversight = apply(conn, version=COLLEGE_ATTENDANCE_OVERSIGHT_VERSION, migrate=college_attendance)
                    documents = apply(conn, version=COLLEGE_DOCUMENT_VERSION, migrate=college_attendance)
                    college_promotion = apply(conn, version=COLLEGE_PROMOTION_VERSION, migrate=college_attendance)
                    operations = apply(conn, version=COLLEGE_OPERATIONS_VERSION, migrate=college_attendance)
                    from COERouter import ensure_tables as ensure_coe_tables, is_college
                    from COEScansRouter import ensure_tables as ensure_scan_tables
                    from COEEvaluationRouter import ensure_issue_tables, ensure_tables as ensure_evaluation_tables
                    from COEEvaluationOps import ensure_tables as ensure_quality_tables
                    from COEMarksRouter import ensure_tables as ensure_marks_tables
                    from COEReleaseRouter import ensure_tables as ensure_release_tables

                    college = is_college(conn)
                    college_exam_authority = (apply(conn, version=COLLEGE_EXAM_AUTHORITY_VERSION, migrate=college_attendance)
                                              if college else {"state": "skipped"})
                    university_subject_mapping = (apply(conn, version=COLLEGE_UNIVERSITY_SUBJECT_MAPPING_VERSION,
                                                        migrate=college_attendance) if college else {"state": "skipped"})
                    coe = (apply(conn, version=COLLEGE_COE_VERSION, migrate=ensure_coe_tables)
                           if college else {"state": "skipped"})
                    coe_scans = (apply(conn, version=COLLEGE_COE_SCANS_VERSION, migrate=ensure_scan_tables)
                                 if college else {"state": "skipped"})
                    coe_evaluation = (apply(conn, version=COLLEGE_COE_EVALUATION_VERSION, migrate=ensure_evaluation_tables)
                                      if college else {"state": "skipped"})
                    coe_issues = (apply(conn, version=COLLEGE_COE_ISSUES_VERSION, migrate=ensure_issue_tables)
                                  if college else {"state": "skipped"})
                    coe_quality = (apply(conn, version=COLLEGE_COE_QUALITY_VERSION, migrate=ensure_quality_tables)
                                   if college else {"state": "skipped"})
                    coe_marks = (apply(conn, version=COLLEGE_COE_MARKS_VERSION, migrate=ensure_marks_tables)
                                 if college else {"state": "skipped"})
                    coe_release = (apply(conn, version=COLLEGE_COE_RELEASE_VERSION, migrate=ensure_release_tables)
                                   if college else {"state": "skipped"})
                    promotion = apply(conn, version=SCHOOL_PROMOTION_VERSION, migrate=school_promotion)
                    insurance = apply(conn, version=STUDENT_INSURANCE_VERSION, migrate=ensure_student_insurance_table)
                    fees = apply(conn, version=FEE_TERMS_VERSION, migrate=ensure_fee_terms_schema)
                    return dict(tenant_id=tenant.tenant_id, **result, college_attendance=attendance,
                                college_oversight=oversight, college_documents=documents, college_promotion=college_promotion,
                                school_promotion=promotion, student_insurance=insurance, fee_terms=fees, college_operations=operations,
                                college_coe=coe, college_coe_scans=coe_scans, college_coe_evaluation=coe_evaluation,
                                college_coe_marks=coe_marks, college_coe_release=coe_release, college_coe_issues=coe_issues,
                                college_coe_quality=coe_quality,
                                college_exam_authority=college_exam_authority,
                                college_university_subject_mapping=university_subject_mapping)
                finally:
                    conn.close()
        except Exception as exc:
            return dict(tenant_id=tenant.tenant_id, state='failed', error=str(exc))

    results = []
    for start in range(0, len(tenants), batch_size):
        with ThreadPoolExecutor(max_workers=concurrency) as workers:
            result = list(workers.map(run, tenants[start:start + batch_size]))
        results.extend(result)
        if any(r['state'] == 'failed' for r in result):
            break  # Stop rollout after a failed batch; never advance blindly.
    return results
