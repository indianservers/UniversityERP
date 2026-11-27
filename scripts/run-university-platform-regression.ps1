$ErrorActionPreference = 'Stop'

$backendRoot = Join-Path $PSScriptRoot '..\backend'
$env:ERP_AUTH_SECRET = if ($env:ERP_AUTH_SECRET) { $env:ERP_AUTH_SECRET } else { 'university-platform-regression-only' }

$tests = @(
  'test_auth_mfa',
  'test_coe',
  'test_coe_ai',
  'test_faculty_academic',
  'test_alumni_router',
  'test_university_organization',
  'test_admin_health',
  'test_communication_workspace',
  'test_college_communication',
  'test_mobile_sms',
  'test_whatsapp_onboarding',
  'test_backup_jobs',
  'test_drive_backups'
  'test_university_api_contract'
)

Push-Location $backendRoot
try {
  python -m py_compile AuthRouter.py UniversityCommunicationRouter.py UniversityOrganizationRouter.py FacultyHRMRouter.py main.py
  python -m unittest $tests -q
} finally {
  Pop-Location
}
