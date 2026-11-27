"""Runtime entitlements for managed tenants; legacy installations keep existing behavior."""
from fastapi import HTTPException
from request_context import get_tenant_id
from tenant_config import get_tenant_by_id

# Segment boundaries prevent partial-prefix matches. Shared auth and setup remain available.
MODULE_PATHS = {
    'students': ('/api/addStudent', '/api/editStudent', '/api/search', '/api/studentDetailedView',
                 '/api/classwise', '/api/student-certificates', '/api/transfer-certificate', '/api/student-support', '/api/wellbeing'),
    'admissions': ('/api/admissions-pipeline',), 'attendance': ('/api/student-attendance', '/api/face-attendance', '/api/institute-working-days'),
    'exams': ('/api/exams', '/api/progress-report', '/api/academic-intelligence', '/api/ai-academic-intelligence',
              '/api/marks', '/api/grades', '/api/halltickets', '/api/stats', '/api/lesson-plan', '/api/assignment-tracker', '/api/timetable-builder-v2'),
    'fees': ('/api/feepayment', '/api/frmFeesReport', '/api/fees', '/api/fee-intelligence', '/api/feemaster', '/api/cashbook'),
    'transport': ('/api/transport',), 'library': ('/api/library',), 'staff': ('/api/faculty-hrm',),
    'parents': ('/api/parent',), 'hostel': ('/api/hostel-management',),
    'inventory': ('/api/inventory',), 'documents': ('/api/drive-documents',),
    'communications': ('/api/mega-communication', '/api/sms-bridge', '/api/mobile/sms', '/api/telegram-bot', '/api/notifications',
                       '/api/admin/notifications', '/api/admin/templates', '/api/admin/integrations', '/api/integrations/whatsapp'),
    'campus': ('/api/event-planner', '/api/visitor-management'),
}


def denied_module(tenant, path):
    # Only managed subscriptions opt into enforcement; existing tenants are not silently restricted.
    if not tenant.settings.get('entitlements_enforced'):
        return None
    import sys
    owners = {'students': ('AddStudent','EditStudent','SearchStudentRouter','StudentDetailedViewRouter'),
              'attendance': ('StudentAttendanceRouter','FaceAttendanceRouter'),
              'exams': ('ExamsMarksRouter','ProgressReportRouter'), 'fees': ('FeePaymentRouter','FeeReports'),
              'transport': ('TransportRouter',), 'library': ('LibraryRouter',),
              'staff': ('FacultyHRMRouter',), 'parents': ('ParentRouter',)}
    for module, names in owners.items():
        for name in names:
            router = getattr(sys.modules.get(name), 'router', None)
            if router and any(r.path_regex.fullmatch(path) for r in router.routes):
                return module if module not in tenant.enabled_modules else None
    for module, prefixes in MODULE_PATHS.items():
        if any(path == p or path.startswith(p + '/') for p in prefixes):
            return module if module not in tenant.enabled_modules else None
    if path in {'/api/admin/data-transfer/import', '/api/admin/data-transfer/secure-import'}:
        return 'unrestricted import'  # Raw database imports cannot bypass managed subscription quotas.
    core = ('/api/auth', '/api/admin', '/api/users', '/api/school', '/api/setup', '/api/system',
            '/api/usage', '/api/sample-data', '/api/admin-reset-center', '/api/project-governance')
    if path.startswith('/api/') and not any(path == p or path.startswith(p + '/') for p in core):
        return 'unclassified module'  # New endpoints must be assigned a catalogue entitlement before use.
    return None


def require_capacity(cursor, resource, additional=1):
    """Caller owns transaction. Atomic row lock serializes all supported creation/import paths."""
    tenant = get_tenant_by_id(get_tenant_id())
    if not tenant or not tenant.settings.get('entitlements_enforced'):
        return
    maximum = tenant.settings.get('limits', {}).get(resource)
    if maximum is None:
        return
    table = {'students': 'studfulldetails', 'staff': 'faculty'}[resource]
    cursor.execute('SELECT application FROM platform_provisioning_owner FOR UPDATE')
    cursor.fetchall()
    cursor.execute(f'SELECT COUNT(*) AS total FROM `{table}` FOR UPDATE')
    row = cursor.fetchone()
    total = row['total'] if isinstance(row, dict) else row[0]
    if total + additional > maximum:
        raise HTTPException(409, f'Approved {resource} limit reached. Contact platform support.')
