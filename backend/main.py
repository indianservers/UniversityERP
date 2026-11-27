from FeeTerms import active_concession_sql
from fastapi import FastAPI, Depends, Query, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from database import (
    get_db_connection,
    get_master_db_connection,
    ensure_master_tables,
    ensure_database_and_tables_from_sql,
    ensure_legacy_case_tables,
    ensure_notification_tables,
    ensure_school_profile_table,
    ensure_whatsapp_settings_table,
    ensure_payment_gateway_settings_table,
    ensure_sms_settings_table,
    ensure_certificate_templates_table,
    ensure_message_templates_table,
    ensure_sms_bridge_tables,
    is_production_safe_mode,
)
from AuthRouter import peek_auth_claims, require_roles, ensure_parent_profile_tables
from typing import List, Optional
import ipaddress
import json
import mimetypes
import os
from pathlib import Path
import time
import traceback
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen
import uuid
import anyio
import AddStudent
import EditStudent
from student_insurance import ensure_student_insurance_table
import AdminRouter
import SchoolPromotionRouter
import CollegeAcademicsRouter
import CollegePromotionRouter
import CollegeExamWorkspaceRouter
import COERouter
import UniversityCommunicationRouter
import COEScansRouter
import COEFollowupRouter
import COEEvaluationRouter
import COEEvaluationOps
import COEMarksRouter
import COEReleaseRouter
import CollegeOperationsRouter
import StudentDetailedViewRouter
import ClasswiseViewRouter
import ExamSeatingRouter
import FeePaymentRouter
import FeeIntelligenceRouter
import ExamsMarksRouter
import HallTicketsRouter
import AuthRouter
import ParentRouter
import SearchStudentRouter
import StatisticsRouter
import AdminNotificationsRouter
import UserManagementRouter
import StudentNotificationsRouter
import AssignmentTrackerRouter
import homework_reminders
import LessonPlanRouter
import TimetableBuilderV2Router
import FaceAttendanceRouter
import InstituteWorkingDaysRouter
import StudentAttendanceRouter
import FacultyHRMRouter
import ProgressReportRouter
import SetupRouter
import IntegrationSettingsRouter
import TemplateRouter
import CertificateRecordsRouter
import CashbookRouter
import InventoryRouter
import TransferCertificateRouter
import TransportRouter
import MegaCommunicationRouter
import SmsBridgeRouter
import MobileSmsRouter
import SystemLogsRouter
import LibraryRouter
import HostelWorkspace
import CampusOperationsRouter
import StudentWellbeingRouter
import AlumniRouter
import UniversityOrganizationRouter
import SampleDataRouter
import StudentSupportRouter
import StudentMeetingPortalRouter
import TelegramBotRouter
import CoreAdminRouter
import UsageRouter
import CompanyOperationsRouter
from usage_meter import UsageMiddleware
from company_access import CompanySessionContext
import ProjectGovernanceRouter
import AdminResetCenterRouter
import GoogleDriveBackupRouter
import DriveDocumentsRouter
from AuthRouter import get_current_user
from FeePaymentAccess import require_fee_payment_access, require_fee_report_access, require_fee_filter_access
from app_logging import BACKEND_LOG_FILE, FRONTEND_LOG_FILE, get_client_ip_from_request, log_backend_event, setup_application_logging
from request_context import clear_request_context, set_request_context
from tenant_config import TenantResolutionError, is_multi_tenant_mode, normalize_hostname, resolve_tenant_from_host
from shared_tenant_host import LOGIN_PATHS, is_shared_tenant_host, tenant_for_code, tenant_for_session
from play_review_scope import play_review_request_allowed, play_review_scope

app = FastAPI()
from connection_budget import ConnectionLimit
from tenant_work import SchoolWorkloadLimits
app.add_middleware(SchoolWorkloadLimits)

@app.exception_handler(ConnectionLimit)
async def database_capacity_error(request, exc):
    return JSONResponse({'detail': str(exc)}, status_code=503, headers={'Retry-After': '2'})

from websocket_security import WebSocketTenantContext
app.add_middleware(WebSocketTenantContext)
app.add_middleware(DriveDocumentsRouter.DocumentUploadLimit)
setup_application_logging()


@app.exception_handler(HTTPException)
async def safe_http_exception(request: Request, exc: HTTPException):
    detail = exc.detail
    if exc.status_code == 500:
        log_backend_event('api_internal_error', level='ERROR', path=request.url.path, error=str(detail))
        detail = 'An internal error occurred. Contact your administrator.'
    return JSONResponse(status_code=exc.status_code, content={'detail': detail}, headers=exc.headers)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_ROOT = PROJECT_ROOT / "frontend"
UPDATE_CHECK_TIMEOUT_SECONDS = float(os.getenv("ERP_UPDATE_CHECK_TIMEOUT_SECONDS", "4") or "4")


def _normalize_version(value: object) -> str:
    text = str(value or "").strip()
    if text.lower().startswith("erp "):
        text = text[4:].strip()
    return text.lstrip("vV")


def _version_parts(value: object) -> list[int]:
    parts = []
    for part in _normalize_version(value).split("."):
        digits = "".join(ch for ch in part if ch.isdigit())
        parts.append(int(digits or "0"))
    return parts


def _is_newer_version(latest: object, current: object) -> bool:
    latest_parts = _version_parts(latest)
    current_parts = _version_parts(current)
    width = max(len(latest_parts), len(current_parts), 1)
    latest_parts.extend([0] * (width - len(latest_parts)))
    current_parts.extend([0] * (width - len(current_parts)))
    return latest_parts > current_parts


def _get_local_app_version() -> str:
    env_version = _normalize_version(os.getenv("ERP_APP_VERSION"))
    if env_version:
        return env_version

    package_path = FRONTEND_ROOT / "package.json"
    try:
        package_data = json.loads(package_path.read_text(encoding="utf-8"))
        return _normalize_version(package_data.get("version")) or "0.0.0"
    except Exception:
        return "0.0.0"


def _read_update_manifest(manifest_url: str) -> dict:
    request = UrlRequest(
        manifest_url,
        headers={
            "Accept": "application/json",
            "User-Agent": f"Indian-Servers-School-ERP/{_get_local_app_version()}",
        },
    )
    with urlopen(request, timeout=UPDATE_CHECK_TIMEOUT_SECONDS) as response:
        payload = response.read(1024 * 256)
    return json.loads(payload.decode("utf-8"))

configured_origins = [origin.strip() for origin in os.getenv("ERP_CORS_ORIGINS", "").split(",") if origin.strip()]
configured_origin_regex = (
    os.getenv("ERP_CORS_ORIGIN_REGEX", "").strip()
    or r"https?://(localhost|127\.0\.0\.1)(:\d+)?"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=configured_origins,
    allow_origin_regex=configured_origin_regex,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)


@app.get("/api/system/version")
def get_system_version():
    current_version = _get_local_app_version()
    return {
        "app_name": "Indian Servers University ERP",
        "current_version": current_version,
        "mode": "multi_tenant" if is_multi_tenant_mode() else "standalone",
        "update_check_configured": bool(os.getenv("ERP_UPDATE_MANIFEST_URL", "").strip()),
    }


@app.get("/api/system/version-check")
def check_system_version():
    current_version = _get_local_app_version()
    manifest_url = os.getenv("ERP_UPDATE_MANIFEST_URL", "").strip()
    if not manifest_url:
        return {
            "status": "not_configured",
            "current_version": current_version,
            "update_available": False,
            "message": "Update manifest URL is not configured.",
        }

    try:
        manifest = _read_update_manifest(manifest_url)
        latest_version = _normalize_version(
            manifest.get("version")
            or manifest.get("latest_version")
            or manifest.get("app_version")
        )
        update_available = bool(latest_version and _is_newer_version(latest_version, current_version))
        return {
            "status": "ok",
            "current_version": current_version,
            "latest_version": latest_version,
            "update_available": update_available,
            "message": manifest.get("message") or "",
            "release_notes_url": manifest.get("release_notes_url") or manifest.get("notes_url") or "",
            "download_url": manifest.get("download_url") or manifest.get("installer_url") or "",
            "published_at": manifest.get("published_at") or "",
        }
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
        log_backend_event(
            "version_check_unavailable",
            level="INFO",
            current_version=current_version,
            manifest_url=manifest_url,
            error_type=type(exc).__name__,
            error=str(exc),
        )
        return {
            "status": "unavailable",
            "current_version": current_version,
            "update_available": False,
            "message": "Unable to check for updates right now.",
        }

# Public Auth
app.include_router(AuthRouter.router, prefix="/api")
app.include_router(SetupRouter.router)

def require_completed_school_setup():
    from SetupReadiness import get_student_setup_readiness, format_student_setup_block_message
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Unable to verify mandatory school setup")
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            readiness = get_student_setup_readiness(cursor)
        finally:
            cursor.close()
        if not readiness["ready"]:
            raise HTTPException(status_code=403, detail={"code": "SCHOOL_SETUP_REQUIRED", "message": format_student_setup_block_message(readiness), "missing": readiness["missing"]})
    finally:
        conn.close()


def include_school_router(router, **kwargs):
    """Verify endpoint permissions before probing school setup or its database."""
    from fastapi.routing import APIRoute
    first_route = len(app.routes)
    app.include_router(router, **kwargs)
    for route in app.routes[first_route:]:
        if not isinstance(route, APIRoute):
            continue
        dependencies = route.dependant.dependencies
        setup_checks = [item for item in dependencies if item.call is require_completed_school_setup]
        if setup_checks:
            dependencies[:] = [item for item in dependencies if item.call is not require_completed_school_setup] + setup_checks


# Protected Modules
include_school_router(AddStudent.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(EditStudent.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
app.include_router(AdminRouter.router, dependencies=[Depends(get_current_user)])
app.include_router(SchoolPromotionRouter.router)
app.include_router(ExamSeatingRouter.router)
app.include_router(CollegeAcademicsRouter.router)
app.include_router(CollegeAcademicsRouter.portal_router)
app.include_router(CollegePromotionRouter.router)
app.include_router(CollegeExamWorkspaceRouter.router)
app.include_router(COERouter.router)
app.include_router(UniversityCommunicationRouter.router)
app.include_router(UniversityOrganizationRouter.router)
app.include_router(COEScansRouter.router)
app.include_router(COEFollowupRouter.router)
app.include_router(COEEvaluationRouter.router)
app.include_router(COEEvaluationOps.router)
app.include_router(COEMarksRouter.router)
app.include_router(COEReleaseRouter.router)
app.include_router(COEReleaseRouter.erp_router)
app.include_router(CollegeOperationsRouter.router)
include_school_router(StudentDetailedViewRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(ClasswiseViewRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(FeePaymentRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(FeeIntelligenceRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(ExamsMarksRouter.router, prefix="/api", dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(HallTicketsRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(SearchStudentRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(StatisticsRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
app.include_router(ParentRouter.router)  # Parent endpoints self-protect via get_current_parent/get_current_user
app.include_router(AdminNotificationsRouter.router, dependencies=[Depends(get_current_user)])
app.include_router(StudentNotificationsRouter.router, dependencies=[Depends(get_current_user)])
app.include_router(UserManagementRouter.router, dependencies=[Depends(get_current_user)])
include_school_router(AssignmentTrackerRouter.router, dependencies=[Depends(require_completed_school_setup)])  # Each endpoint enforces its staff or parent audience.
include_school_router(LessonPlanRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(TimetableBuilderV2Router.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(StudentAttendanceRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(InstituteWorkingDaysRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(FaceAttendanceRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(FacultyHRMRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(ProgressReportRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
app.include_router(IntegrationSettingsRouter.router, dependencies=[Depends(get_current_user)])
import WhatsAppOnboardingRouter
app.include_router(WhatsAppOnboardingRouter.router, dependencies=[Depends(get_current_user)])
app.include_router(WhatsAppOnboardingRouter.webhook_router)
import WhatsAppInboxRouter
include_school_router(WhatsAppInboxRouter.router, dependencies=[Depends(require_completed_school_setup)])
app.include_router(TemplateRouter.router, dependencies=[Depends(get_current_user)])
include_school_router(CertificateRecordsRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(CashbookRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(InventoryRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(TransferCertificateRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(TransportRouter.router, dependencies=[Depends(require_completed_school_setup)])  # Each endpoint enforces its staff or parent audience.
include_school_router(MegaCommunicationRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
app.include_router(SmsBridgeRouter.router)
include_school_router(MobileSmsRouter.router, dependencies=[Depends(require_completed_school_setup)])
app.include_router(SystemLogsRouter.router)
include_school_router(LibraryRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(HostelWorkspace.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(CampusOperationsRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(StudentWellbeingRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
app.include_router(SampleDataRouter.router, dependencies=[Depends(get_current_user)])
include_school_router(StudentSupportRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(AlumniRouter.router, dependencies=[Depends(get_current_user), Depends(require_completed_school_setup)])
include_school_router(StudentMeetingPortalRouter.router, dependencies=[Depends(require_completed_school_setup)])  # Each route enforces its own staff or parent audience.
app.include_router(TelegramBotRouter.router, dependencies=[Depends(get_current_user)])
app.include_router(CoreAdminRouter.router)
app.include_router(UsageRouter.router)
app.include_router(CompanyOperationsRouter.router)
import CollegeSignupRouter
app.include_router(CollegeSignupRouter.router)
import PlatformOnboarding
app.include_router(PlatformOnboarding.router)
app.include_router(PlatformOnboarding.public)
app.include_router(ProjectGovernanceRouter.router)
app.include_router(AdminResetCenterRouter.router)
app.include_router(GoogleDriveBackupRouter.router)
app.include_router(DriveDocumentsRouter.router)


def _is_ip_literal(hostname: str) -> bool:
    try:
        ipaddress.ip_address(hostname)
        return True
    except ValueError:
        return False


# Keep session-origin rejection inside school attribution and usage metering.
app.add_middleware(CompanySessionContext)

@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    request_id = uuid.uuid4().hex[:12]
    client_ip = get_client_ip_from_request(request)
    path = request.url.path
    host = request.headers.get("host", "")
    shared_host = is_multi_tenant_mode() and is_shared_tenant_host(host)
    document_parent = request.url.path.startswith("/api/drive-documents") and (request.headers.get("X-ERP-Audience") == "parent" or request.query_params.get("audience") == "parent")
    parent_request = document_parent or (shared_host and (
        path.startswith(("/api/auth/parent/", "/api/parent/")) or request.headers.get("X-ERP-Audience") == "parent"
    ))
    auth_token = request.cookies.get("erp_parent_token" if parent_request else "erp_token", "")
    if shared_host and not parent_request and not auth_token:
        auth_token = request.cookies.get("erp_parent_token", "")
    claims = peek_auth_claims(auth_token) if auth_token else None
    school_id = str(claims.get("school_id") or "") if claims else ""
    review_scope = play_review_scope(school_id)
    if review_scope and path.startswith("/api/") and not play_review_request_allowed(request.method, path):
        return JSONResponse(status_code=403, content={"detail": "This operation is unavailable in the Play review workspace"})
    tenant = None
    tenant_optional_paths = {
        "/api/integrations/google-drive/callback",
        "/api/integrations/whatsapp/onboarding/bootstrap",
    }
    central_onboarding = request.url.path.startswith("/api/public/college-signups") or request.url.path.startswith("/api/company-admin/")
    if is_multi_tenant_mode() and not shared_host and (central_onboarding or request.url.path in tenant_optional_paths or request.url.path.startswith('/api/integrations/whatsapp/webhook/')):
        # Optional/control-plane routes still count when called on a known school host.
        # Only attribution is set here; database/auth context is unchanged.
        try:
            usage_tenant = await anyio.to_thread.run_sync(resolve_tenant_from_host, request.headers.get('host', ''))
            request.state.usage_school = usage_tenant.tenant_id
        except TenantResolutionError:
            pass
    if is_multi_tenant_mode() and request.url.path.startswith('/api/company-admin/'):
        from tenant_config import list_tenants
        from company_access import company_host_allowed
        hostname = normalize_hostname(request.headers.get('host', ''))
        school_hosts = {host for item in await anyio.to_thread.run_sync(list_tenants) for host in item.hostnames}
        if shared_host or not company_host_allowed(hostname, school_hosts):
            return JSONResponse(status_code=403, content={'detail': 'Platform APIs are unavailable on this hostname'})
    shared_code_request = False
    if is_multi_tenant_mode() and (request.url.path == '/api' or request.url.path.startswith('/api/')) and request.url.path not in tenant_optional_paths and not central_onboarding and not request.url.path.startswith("/api/integrations/whatsapp/webhook/"):
        try:
            if shared_host:
                if request.method == "POST" and path in LOGIN_PATHS:
                    try:
                        payload = await request.json()
                    except (ValueError, UnicodeError):
                        return JSONResponse(status_code=422, content={"detail": "A valid sign-in request is required"})
                    code = payload.get("school_code") if isinstance(payload, dict) else None
                    shared_code_request = True
                elif request.method == "GET" and (
                    path in {"/api/school/login-info", "/api/school/info"} or path.startswith("/api/school/login-image/")
                ) and request.query_params.get("code"):
                    code = request.query_params["code"]
                    shared_code_request = True
                if shared_code_request:
                    tenant = await anyio.to_thread.run_sync(tenant_for_code, host, code)
                    if not tenant:
                        return JSONResponse(status_code=404, content={"detail": "School code not found on this website"})
                else:
                    tenant = await anyio.to_thread.run_sync(tenant_for_session, host, claims)
                    if not tenant:
                        if path == "/api/setup/status" and request.method == "GET":
                            return JSONResponse({"setup_complete": True, "needs_setup": False, "default_school_code": ""})
                        return JSONResponse(status_code=401, content={"detail": "Sign in with your school code"})
            else:
                tenant = await anyio.to_thread.run_sync(resolve_tenant_from_host, host)
            request.state.tenant = tenant
        except TenantResolutionError as exc:
            host_header = request.headers.get("host", "")
            hostname = normalize_hostname(host_header)
            raw_ip_probe = _is_ip_literal(hostname)
            log_backend_event(
                "tenant_probe_rejected" if raw_ip_probe else "tenant_resolution_failed",
                level="INFO" if raw_ip_probe else "WARNING",
                request_id=request_id,
                host=host_header,
                path=request.url.path,
                client_ip=client_ip,
                error=str(exc),
            )
            return JSONResponse(status_code=404, content={"detail": "Unknown tenant host"})
    else:
        request.state.tenant = None
    # Assign before subscription/auth/maintenance rejection so failed calls count too.
    # Unresolvable hosts never fall back to a different school's usage account.
    if tenant:
        request.state.usage_school = tenant.tenant_id
    elif not is_multi_tenant_mode() and not central_onboarding:
        request.state.usage_school = school_id or 'standalone'
    if is_multi_tenant_mode():
        path = request.url.path
        # Legacy maintenance features use process-wide files/configuration.
        # An institute administrator must never operate on those shared assets.
        shared_maintenance = (
            (path.startswith("/api/setup/") and path != "/api/setup/status")
            or (path.startswith("/api/system/logs/") and path != "/api/system/logs/frontend")
            or (path.startswith("/api/admin/data-transfer/") and path.rsplit("/", 1)[-1] not in {"catalog", "secure-options", "secure-export", "secure-import", "export", "import"})
            or path.startswith("/api/integrations/google-drive/")
        )
        if shared_maintenance:
            return JSONResponse(status_code=403, content={"detail": "Shared server maintenance is unavailable to institute accounts in multi-tenant mode"})
    if tenant:
        from subscription_policy import denied_module
        if denied_module(tenant, request.url.path):
            return JSONResponse(status_code=403, content={'detail': 'Module is not included in this school subscription'})
    if tenant and claims and school_id != tenant.tenant_id and not shared_code_request and request.url.path not in {"/api/auth/login", "/api/auth/coe/login", "/api/auth/parent/login", "/api/auth/logout"}:
        return JSONResponse(status_code=403, content={"detail": "Session belongs to another institute"})
    set_request_context(
        client_ip,
        request_id,
        school_id=school_id,
        auth_token=auth_token,
        tenant_id=tenant.tenant_id if tenant else review_scope,
    )
    start = time.perf_counter()
    try:
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        if not request.url.path.startswith('/api/') and request.url.path.endswith(('.html', '.js', '.css')):
            response.headers['Cache-Control'] = 'no-cache'
        if central_onboarding or request.url.path == '/api/usage':
            response.headers["Cache-Control"] = "private, no-store"
        if request.url.path.startswith('/api/drive-documents'):
            response.headers['Cache-Control'] = 'private, no-store'
            response.headers['Vary'] = 'Cookie'
        log_backend_event(
            "http_request",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            query="" if "/callback" in request.url.path and ("drive-documents" in request.url.path or "google-drive" in request.url.path) else str(request.url.query or ""),
            status_code=response.status_code,
            client_ip=client_ip,
            duration_ms=duration_ms,
            tenant_id=tenant.tenant_id if tenant else "",
        )
        return response
    except Exception as exc:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        log_backend_event(
            "http_request_error",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            query="" if "/callback" in request.url.path and ("drive-documents" in request.url.path or "google-drive" in request.url.path) else str(request.url.query or ""),
            client_ip=client_ip,
            duration_ms=duration_ms,
            error_type=type(exc).__name__,
            error=str(exc),
            traceback=traceback.format_exc(),
        )
        raise
    finally:
        clear_request_context()

app.add_middleware(UsageMiddleware)

@app.on_event("startup")
def start_homework_reminders():
    homework_reminders.start_scheduler()


@app.on_event("shutdown")
def stop_homework_reminders():
    homework_reminders.stop_scheduler()


@app.on_event("startup")
def initialize_notification_schema():
    log_backend_event(
        "application_startup",
        backend_log=str(BACKEND_LOG_FILE),
        frontend_log=str(FRONTEND_LOG_FILE),
    )
    if is_multi_tenant_mode():
        log_backend_event("startup_schema_bootstrap_skipped", reason="multi_tenant_mode")
        AdminRouter.start_backup_scheduler()
        return

    if is_production_safe_mode():
        log_backend_event("startup_schema_bootstrap_skipped", reason="production_safe_mode")
        AdminRouter.start_backup_scheduler()
        return

    conn = get_master_db_connection()
    if not conn:
        return
    try:
        ensure_master_tables(conn)
    finally:
        conn.close()

    tenant_conn = get_db_connection()
    if not tenant_conn:
        return
    try:
        # Version updates should only add or repair schema pieces and must not wipe
        # existing school data or force a reinstall flow.
        ensure_database_and_tables_from_sql(tenant_conn)
        ensure_legacy_case_tables(tenant_conn)
        ensure_notification_tables(tenant_conn)
        ensure_school_profile_table(tenant_conn)
        CollegeAcademicsRouter.ensure_tables(tenant_conn)
        ensure_whatsapp_settings_table(tenant_conn)
        ensure_payment_gateway_settings_table(tenant_conn)
        ensure_sms_settings_table(tenant_conn)
        ensure_certificate_templates_table(tenant_conn)
        ensure_message_templates_table(tenant_conn)
        UniversityCommunicationRouter.ensure_university_communication_tables(tenant_conn)
        AssignmentTrackerRouter.ensure_assignment_tracker_tables(tenant_conn)
        LessonPlanRouter.ensure_lesson_plan_tables(tenant_conn)
        TimetableBuilderV2Router.ensure_timetable_v2_tables(tenant_conn)
        FacultyHRMRouter.ensure_faculty_hrm_tables(tenant_conn)
        InventoryRouter.ensure_inventory_tables(tenant_conn)
        EditStudent.ensure_student_deactive_column(tenant_conn)
        ensure_student_insurance_table(tenant_conn)
        TransportRouter.ensure_transport_tables(tenant_conn)
        FaceAttendanceRouter.ensure_face_attendance_tables(tenant_conn)
        ensure_sms_bridge_tables(tenant_conn)
        CampusOperationsRouter.ensure_campus_operations_tables(tenant_conn)
        HostelWorkspace.ensure_tables(tenant_conn)
        LibraryRouter.ensure_library_tables(tenant_conn)
        StudentWellbeingRouter.ensure_student_wellbeing_tables(tenant_conn)
        StudentSupportRouter.ensure_support_tables(tenant_conn)
        AlumniRouter.ensure_tables(tenant_conn)
        UniversityOrganizationRouter.ensure_tables(tenant_conn)
        MegaCommunicationRouter.ensure_mega_communication_tables(tenant_conn)
        TelegramBotRouter.ensure_telegram_bot_tables(tenant_conn)
        cursor = tenant_conn.cursor()
        try:
            UserManagementRouter._ensure_users_table(cursor)
            UserManagementRouter._ensure_user_page_access_table(cursor)
            cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Sessions (username VARCHAR(50), session_id VARCHAR(100), expires BIGINT)")
            ensure_parent_profile_tables(cursor)
            StatisticsRouter.ensure_homepage_stats_tables(tenant_conn)
            tenant_conn.commit()
        finally:
            cursor.close()
        TelegramBotRouter.start_bot_if_requested()
    except Exception as exc:
        tenant_conn.rollback()
        log_backend_event("startup_schema_bootstrap_failed", error=str(exc))
    finally:
        tenant_conn.close()
    AdminRouter.start_backup_scheduler()

def safe_float(val):
    if val is None: return 0.0
    try: return float(val)
    except: return 0.0

def normalize_filter_text(value) -> str:
    return str(value or "").strip()

def is_transport_fee_type(value) -> bool:
    text = normalize_filter_text(value).lower()
    return any(token in text for token in ("transport", "bus", "van"))

def collect_academic_years_from_table(cursor, table_name: str) -> list[str]:
    years: list[str] = []
    try:
        cursor.execute(f"SELECT * FROM {table_name}")
        rows = cursor.fetchall()
    except Exception:
        return years

    preferred_columns = ("AcademicYear", "Academic_Year", "Year", "academic_year", "academicYear")
    for row in rows:
        value = ""
        for column in preferred_columns:
            if row.get(column):
                value = str(row.get(column)).strip()
                break
        if not value:
            for candidate in row.values():
                text = str(candidate or "").strip()
                if "-" in text and any(char.isdigit() for char in text):
                    value = text
                    break
        if value and value not in years:
            years.append(value)
    return years

def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone() or {}
        return str(row.get("AcademicYear") if isinstance(row, dict) else row[0] or "").strip()
    except Exception:
        return ""

def build_transaction_date_clause(from_date: str = "", to_date: str = "", column_name: str = "On_Date"):
    if not from_date or not to_date:
        return "", []
    date_expr = (
        f"COALESCE("
        f"STR_TO_DATE({column_name}, '%Y-%m-%d'), "
        f"STR_TO_DATE({column_name}, '%d-%m-%Y'), "
        f"STR_TO_DATE({column_name}, '%d/%m/%Y')"
        f")"
    )
    clause = (
        f" AND {date_expr} BETWEEN "
        f"STR_TO_DATE(%s, '%Y-%m-%d') AND STR_TO_DATE(%s, '%Y-%m-%d')"
    )
    return clause, [from_date, to_date]

@app.get("/api/frmFeesReport/filters/initial", dependencies=[Depends(get_current_user)])
def get_initial_filters(user: dict = Depends(require_fee_filter_access)):
    conn = get_db_connection()
    if not conn:
        return {"error": "Database connection failed"}
    
    cursor = conn.cursor(dictionary=True)
    filters = {"courses": [], "academic_years": [], "fee_types": []}
    
    try:
        # Courses
        cursor.execute("SELECT * FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        filters["courses"] = [r["Course"] for r in cursor.fetchall() if r.get("Course")]

        # Academic Years can exist in either table depending on install age.
        for table_name in ("academicyear", "academicyears"):
            for year in collect_academic_years_from_table(cursor, table_name):
                if year not in filters["academic_years"]:
                    filters["academic_years"].append(year)

        academic_year = get_current_academic_year(cursor)
        cursor.execute(
            "SELECT DISTINCT Type FROM fees_feestructure WHERE AcademicYear=%s AND COALESCE(AddToDue, 0) = 1",
            (academic_year,),
        )
        types = {str(r["Type"]) for r in cursor.fetchall() if r.get("Type")}
        types.add("Other")
        filters["fee_types"] = sorted(types)

        return filters
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()


@app.get("/api/frmFeesReport/filters/dependent", dependencies=[Depends(get_current_user)])
def get_dependent_filters(course: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_fee_filter_access)):
    conn = get_db_connection()
    if not conn:
        return {"error": "Database connection failed"}
    
    cursor = conn.cursor(dictionary=True)
    filters = {"sections": [], "fee_types": []}
    try:
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        if course and course != "ALL":
            # Sections based on course
            cursor.execute("SELECT DISTINCT Section FROM primarydata_sections WHERE Course=%s", (course,))
            filters["sections"] = [r["Section"] for r in cursor.fetchall() if r.get("Section")]

        # Fee types based on course and academic year, or all courses for institute-wide reports.
        if course and course != "ALL":
            cursor.execute(
                "SELECT DISTINCT Type FROM fees_feestructure WHERE Course=%s AND AcademicYear=%s AND COALESCE(AddToDue, 0) = 1",
                (course, academic_year),
            )
        else:
            cursor.execute(
                "SELECT DISTINCT Type FROM fees_feestructure WHERE AcademicYear=%s AND COALESCE(AddToDue, 0) = 1",
                (academic_year,),
            )
        types = set([str(r["Type"]) for r in cursor.fetchall() if r.get("Type")])
        types.add("Other")
        filters["fee_types"] = sorted(list(types))

        return filters
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()


@app.get("/api/frmFeesReport/reports", dependencies=[Depends(get_current_user)])
def get_reports(
    scope: str = Query("Course"), # Course, Section, Institute
    report_type: str = Query("Standard"), # Standard, AllFees1, AllFeesTotal, AllInOneRow
    course: str = Query("ALL"),
    academic_year: str = Query(""),
    fee_type: str = Query("ALL"),
    section: Optional[str] = Query("ALL"),
    condition: str = Query("ALL"),
    condition_field: str = Query("paid"),
    amount_min: float = Query(0.0),
    amount_max: float = Query(0.0),
    use_course_filter: int = Query(1),
    apply_dates: int = Query(0),
    from_date: str = Query(""),
    to_date: str = Query(""),
    receipt_no: str = Query(""),
    seat_type: str = Query("ALL"),
    payment_mode: str = Query("ALL"),
    concession_filter: str = Query("ALL"),
    transport_only: int = Query(0),
    balance_min: str = Query(""),
    balance_max: str = Query(""),
    last_payment_from: str = Query(""),
    last_payment_to: str = Query(""),
    contact_filter: str = Query("ALL"),
    page: int = Query(1, ge=1),
    limit: int = Query(0, ge=0),   # 0 = return all (client-side grid / export)
    user: dict = Depends(require_fee_report_access)
):
    conn = get_db_connection()
    if not conn:
        return {"error": "Database connection failed"}
    
    cursor = conn.cursor(dictionary=True)
    
    try:
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        try:
            FeePaymentRouter.ensure_fee_transaction_extensions(conn)
        except Exception:
            pass
        date_clause, date_params = build_transaction_date_clause(from_date, to_date) if apply_dates else ("", [])
        course_filter_enabled = bool(use_course_filter)
        if not course_filter_enabled:
            scope = "Institute"
            course = "ALL"
            section = "ALL"

        # Determine target courses
        target_courses = []
        if not course_filter_enabled or scope == "Institute" or course == "ALL" or course == "":
            cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1")
            target_courses = [r["Course"] for r in cursor.fetchall() if r.get("Course")]
        else:
            target_courses = [course]

        if not target_courses:
            return {"data": [], "report_type": report_type, "fee_types": []}

        # Determine target fee types
        target_fee_types = []
        if fee_type != "ALL" and fee_type != "":
            target_fee_types = [fee_type]
        elif report_type in ["AllFees1", "AllFeesTotal", "AllInOneRow"] or fee_type == "ALL" or fee_type == "":
            # Let's get them specifically for what we're looking at, or all if Institute
            if scope == "Institute" or course == "ALL" or not course_filter_enabled:
                cursor.execute("SELECT DISTINCT Type FROM fees_feestructure WHERE AcademicYear=%s AND COALESCE(AddToDue, 0) = 1", (academic_year,))
            else:
                cursor.execute(
                    "SELECT DISTINCT Type FROM fees_feestructure WHERE Course=%s AND AcademicYear=%s AND COALESCE(AddToDue, 0) = 1",
                    (course, academic_year),
                )
            target_fee_types = [str(r["Type"]) for r in cursor.fetchall() if r.get("Type")]
            if "Other" not in target_fee_types: target_fee_types.append("Other")

        if transport_only:
            target_fee_types = [ft for ft in target_fee_types if is_transport_fee_type(ft)]
            if not target_fee_types:
                return {"data": [], "report_type": report_type, "fee_types": []}

        results = []
        receipt_filter = normalize_filter_text(receipt_no)
        seat_filter = normalize_filter_text(seat_type)
        payment_filter = normalize_filter_text(payment_mode)
        concession_mode = normalize_filter_text(concession_filter).lower()
        contact_mode = normalize_filter_text(contact_filter).lower()
        last_from = normalize_filter_text(last_payment_from)
        last_to = normalize_filter_text(last_payment_to)
        has_transaction_filters = bool(
            date_clause
            or receipt_filter
            or (payment_filter and payment_filter.upper() != "ALL")
            or (last_from and last_to)
        )
        balance_min_value = safe_float(balance_min) if normalize_filter_text(balance_min) else None
        balance_max_value = safe_float(balance_max) if normalize_filter_text(balance_max) else None

        def append_exact_receipt_filter(query: str, params: list) -> str:
            if receipt_filter:
                query += " AND CAST(Fee_Reciept_No AS CHAR) = %s"
                params.append(receipt_filter)
            return query
        
        # Helper to get student details safely
        def get_student_details(stud_id):
            try:
                cursor.execute("SELECT * FROM studfulldetails WHERE Stud_ID = %s LIMIT 1", (stud_id,))
                res = cursor.fetchone()
                if not res: return {"seat": "", "mobile": "", "email": "", "name": ""}
                seat = res.get("Seattype", res.get("Seat_Type", res.get("SeatType", "")))
                
                mobile = res.get("MobileNumber", "")
                email = res.get("EmailId", res.get("Email", res.get("email", "")))
                name_val = res.get("Stud_Name", res.get("Student_Name", res.get("Name", "")))
                surname = res.get("SurName", "")
                full_name = f"{name_val} {surname}".strip() if name_val else ""
                    
                return {"seat": str(seat), "mobile": str(mobile), "email": str(email), "name": str(full_name)}
            except Exception:
                return {"seat": "", "mobile": "", "email": "", "name": ""}

        def get_latest_fee_transaction(stud_id, fee_type_value=""):
            try:
                tx_query = """
                    SELECT On_Date, Time, Fee_Reciept_No, PaidBy, Payment_Mode, Ack_Number
                    FROM fees_feestransactions
                    WHERE Stud_ID=%s AND AcademicYear=%s
                """
                tx_params = [stud_id, academic_year]
                if fee_type_value:
                    tx_query += " AND Type=%s"
                    tx_params.append(fee_type_value)
                if date_clause:
                    tx_query += date_clause
                    tx_params.extend(date_params)
                if receipt_filter:
                    tx_query += " AND CAST(Fee_Reciept_No AS CHAR) = %s"
                    tx_params.append(receipt_filter)
                if payment_filter and payment_filter.upper() != "ALL":
                    tx_query += " AND (PaidBy LIKE %s OR Payment_Mode = %s)"
                    tx_params.extend([f"%{payment_filter}%", payment_filter])
                if last_from and last_to:
                    last_clause, last_params = build_transaction_date_clause(last_from, last_to)
                    tx_query += last_clause
                    tx_params.extend(last_params)
                tx_query += """
                    ORDER BY
                        COALESCE(
                            STR_TO_DATE(On_Date, '%Y-%m-%d'),
                            STR_TO_DATE(On_Date, '%d-%m-%Y'),
                            STR_TO_DATE(On_Date, '%d/%m/%Y')
                        ) DESC,
                        COALESCE(NULLIF(Time, ''), '00:00') DESC,
                        ID DESC
                    LIMIT 1
                """
                cursor.execute(tx_query, tuple(tx_params))
                tx_res = cursor.fetchone() or {}
                if not tx_res:
                    return {
                        "transactionDate": "",
                        "transactionTime": "",
                        "lastReceiptNo": "",
                        "paymentMode": "",
                        "hasTransactionMatch": False,
                    }
                return {
                    "transactionDate": str(tx_res.get("On_Date") or "")[:10],
                    "transactionTime": str(tx_res.get("Time") or ""),
                    "lastReceiptNo": str(tx_res.get("Fee_Reciept_No") or ""),
                    "paymentMode": str(tx_res.get("Payment_Mode") or tx_res.get("PaidBy") or ""),
                    "ackNumber": str(tx_res.get("Ack_Number") or ""),
                    "hasTransactionMatch": True,
                }
            except Exception:
                return {
                    "transactionDate": "",
                    "transactionTime": "",
                    "lastReceiptNo": "",
                    "paymentMode": "",
                    "hasTransactionMatch": False,
                }

        def get_paid_sum(stud_id, fee_type_values=None, include_transaction_filters=False):
            try:
                paid_query = "SELECT SUM(Amount_Paid) as Tot FROM fees_feestransactions WHERE Stud_ID=%s AND AcademicYear=%s"
                paid_params = [stud_id, academic_year]

                if fee_type_values:
                    if isinstance(fee_type_values, (list, tuple, set)):
                        fee_values = [ft for ft in fee_type_values if ft]
                    else:
                        fee_values = [fee_type_values]
                    if fee_values:
                        paid_query += f" AND Type IN ({', '.join(['%s'] * len(fee_values))})"
                        paid_params.extend(fee_values)

                if include_transaction_filters:
                    paid_query = append_exact_receipt_filter(paid_query, paid_params)
                    if date_clause:
                        paid_query += date_clause
                        paid_params.extend(date_params)
                    if payment_filter and payment_filter.upper() != "ALL":
                        paid_query += " AND (PaidBy LIKE %s OR Payment_Mode = %s)"
                        paid_params.extend([f"%{payment_filter}%", payment_filter])
                    if last_from and last_to:
                        last_clause, last_params = build_transaction_date_clause(last_from, last_to)
                        paid_query += last_clause
                        paid_params.extend(last_params)

                cursor.execute(paid_query, tuple(paid_params))
                pd_res = cursor.fetchone()
                return safe_float(pd_res.get("Tot")) if pd_res else 0.0
            except Exception:
                return 0.0

        def row_passes_common_filters(row):
            row_seat = normalize_filter_text(row.get("seatType"))
            if seat_filter and seat_filter.upper() != "ALL" and row_seat.lower() != seat_filter.lower():
                return False

            balance = safe_float(row.get("remaining", row.get("grandRemaining", 0)))
            if balance_min_value is not None and balance < balance_min_value:
                return False
            if balance_max_value is not None and balance > balance_max_value:
                return False

            concession_amount = safe_float(row.get("concessionAmount"))
            if concession_mode == "applied" and concession_amount <= 0:
                return False
            if concession_mode == "not_applied" and concession_amount > 0:
                return False

            mobile_missing = not normalize_filter_text(row.get("mobile"))
            email_missing = not normalize_filter_text(row.get("email"))
            if contact_mode == "mobile_missing" and not mobile_missing:
                return False
            if contact_mode == "email_missing" and not email_missing:
                return False
            if contact_mode == "any_missing" and not (mobile_missing or email_missing):
                return False
            if contact_mode == "both_missing" and not (mobile_missing and email_missing):
                return False

            if has_transaction_filters and not row.get("hasTransactionMatch"):
                return False

            return True

        # MAIN PROCESSING ALGORITHM
        for c in target_courses:
            # Query the required amounts safely using SELECT *
            active_student_clause = "" if receipt_filter else "AND COALESCE(live_student.Deactive, 0) = 0"
            q = f"""
                SELECT s.*
                FROM fees_studentfeesstructure s
                WHERE s.Course = %s
                  AND s.AcademicYear = %s
                  AND EXISTS (
                      SELECT 1
                      FROM studfulldetails live_student
                      WHERE live_student.Stud_ID = s.Stud_ID
                        {active_student_clause}
                  )
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      LEFT JOIN studfulldetails d ON d.Stud_ID = s.Stud_ID
                      WHERE fs.Course = s.Course
                        AND fs.Type = s.Type
                        AND fs.AcademicYear = s.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(d.Hostler, 0) = 1)
                            OR TRIM(fs.StudSeatType) = COALESCE(d.Seattype, '')
                        )
                  )
            """
            p = [c, academic_year]
            
            if scope == "Section" and section != "ALL" and section != "":
                q += " AND s.Section = %s"
                p.append(section)
            
            # If standard, filter by fee type immediately, else pull all
            if report_type == "Standard" and fee_type != "ALL" and fee_type != "":
                q += " AND s.Type = %s"
                p.append(fee_type)

            cursor.execute(q, tuple(p))
            students_raw = cursor.fetchall()

            # Group students by ID 
            students_map = {}
            for sr in students_raw:
                sid = sr.get("Stud_ID", sr.get("Student_ID"))
                if not sid: continue
                if sid not in students_map:
                    name_val = sr.get("Name", sr.get("StudentName", sr.get("Student_Name", sr.get("Stud_Name", ""))))
                    students_map[sid] = {
                        "name": name_val,
                        "course": sr.get("Course", ""),
                        "section": sr.get("Section", ""),
                        "fees": {} 
                    }
                ft = sr.get("Type", sr.get("FeeType", sr.get("Fee_Type", "")))
                students_map[sid]["fees"][ft] = safe_float(sr.get("Amount", sr.get("amount", 0.0)))

            for sid, sdata in students_map.items():
                s_details = get_student_details(sid)
                if not sdata["name"] and s_details["name"]:
                    sdata["name"] = s_details["name"]
                
                # Report Type: 'Standard' or 'AllFees1'
                if report_type in ["Standard", "AllFees1"]:
                    for f_t in target_fee_types:
                        if transport_only and not is_transport_fee_type(f_t):
                            continue
                        # Skip if Standard and they don't have this fee
                        if report_type == "Standard" and f_t not in sdata["fees"]: 
                            continue

                        target = sdata["fees"].get(f_t, 0.0)
                        
                        paid = get_paid_sum(sid, f_t, has_transaction_filters)
                        paid_for_balance = paid if not has_transaction_filters else get_paid_sum(sid, f_t, False)
                        
                        try:
                            cursor.execute(f"SELECT SUM(Amount) as Tot FROM fee_consessions WHERE Stud_ID=%s AND Feetype=%s AND AcademicYear=%s AND {active_concession_sql()}", (sid, f_t, academic_year))
                            c_res = cursor.fetchone()
                            conc = safe_float(c_res.get("Tot")) if c_res else 0.0
                        except Exception: conc = 0.0
                        
                        unpaid = target - paid_for_balance - conc
                        total = target - conc
                        
                        check_val = paid if condition_field == "paid" else unpaid
                        inc = False
                        if condition == "ALL": inc = True
                        elif condition == "Exactly" and check_val == amount_min: inc = True
                        elif condition == "Greater Than" and check_val > amount_min: inc = True
                        elif condition == "Less Than" and check_val < amount_min: inc = True
                        elif condition == "In Between" and amount_min <= check_val <= amount_max: inc = True
                        
                        if inc:
                            transaction_info = get_latest_fee_transaction(sid, f_t)
                            row = {
                                "id": sid, "name": sdata["name"], "course": sdata["course"], "section": sdata["section"],
                                "feeType": f_t, "paidAmount": paid, "remaining": unpaid, "total": total,
                                "concessionAmount": conc,
                                "seatType": s_details["seat"], "mobile": s_details["mobile"], "email": s_details["email"],
                                **transaction_info,
                            }
                            if row_passes_common_filters(row):
                                results.append(row)

                # Report Type: 'AllFeesTotal'
                elif report_type == "AllFeesTotal":
                    active_fee_types = [ft for ft in target_fee_types if ft in sdata["fees"]]
                    if not active_fee_types:
                        continue
                    tot_target = sum(sdata["fees"].get(ft, 0.0) for ft in active_fee_types)
                    
                    tot_paid = get_paid_sum(sid, active_fee_types, has_transaction_filters)
                    tot_paid_for_balance = tot_paid if not has_transaction_filters else get_paid_sum(sid, active_fee_types, False)
                    
                    try:
                        concession_query = f"SELECT SUM(Amount) as Tot FROM fee_consessions WHERE Stud_ID=%s AND AcademicYear=%s AND {active_concession_sql()}"
                        concession_params = [sid, academic_year]
                        if active_fee_types:
                            concession_query += f" AND Feetype IN ({', '.join(['%s'] * len(active_fee_types))})"
                            concession_params.extend(active_fee_types)
                        cursor.execute(concession_query, tuple(concession_params))
                        c_res = cursor.fetchone()
                        tot_conc = safe_float(c_res.get("Tot")) if c_res else 0.0
                    except Exception: tot_conc = 0.0
                    
                    tot_unpaid = tot_target - tot_paid_for_balance - tot_conc
                    tot_total = tot_target - tot_conc
                    
                    check_val = tot_paid if condition_field == "paid" else tot_unpaid
                    inc = False
                    if condition == "ALL": inc = True
                    elif condition == "Exactly" and check_val == amount_min: inc = True
                    elif condition == "Greater Than" and check_val > amount_min: inc = True
                    elif condition == "Less Than" and check_val < amount_min: inc = True
                    elif condition == "In Between" and amount_min <= check_val <= amount_max: inc = True
                        
                    if inc:
                        transaction_info = get_latest_fee_transaction(sid)
                        row = {
                            "id": sid, "name": sdata["name"], "course": sdata["course"], "section": sdata["section"],
                            "feeType": "TOTAL ALL FEES", "paidAmount": tot_paid, "remaining": tot_unpaid, "total": tot_total,
                            "concessionAmount": tot_conc,
                            "seatType": s_details["seat"], "mobile": s_details["mobile"], "email": s_details["email"],
                            **transaction_info,
                        }
                        if row_passes_common_filters(row):
                            results.append(row)

                # Report Type: 'AllInOneRow'
                elif report_type == "AllInOneRow":
                    row_obj = {
                        "id": sid, "name": sdata["name"], "course": sdata["course"], "section": sdata["section"],
                        "mobile": s_details["mobile"], "email": s_details["email"], "seatType": s_details["seat"]
                    }
                    grand_total_req = 0.0
                    grand_total_paid = 0.0
                    grand_total_paid_for_balance = 0.0
                    grand_total_conc = 0.0
                    
                    for f_t in target_fee_types:
                        if transport_only and not is_transport_fee_type(f_t):
                            continue
                        target = sdata["fees"].get(f_t, 0.0)
                        
                        paid = get_paid_sum(sid, f_t, has_transaction_filters)
                        paid_for_balance = paid if not has_transaction_filters else get_paid_sum(sid, f_t, False)
                        
                        try:
                            cursor.execute(f"SELECT SUM(Amount) as Tot FROM fee_consessions WHERE Stud_ID=%s AND Feetype=%s AND AcademicYear=%s AND {active_concession_sql()}", (sid, f_t, academic_year))
                            c_res = cursor.fetchone()
                            conc = safe_float(c_res.get("Tot")) if c_res else 0.0
                        except Exception: conc = 0.0
                        
                        row_obj[f_t] = paid if condition_field == "paid" else target - paid_for_balance - conc
                        grand_total_paid += paid
                        grand_total_paid_for_balance += paid_for_balance
                        grand_total_conc += conc
                        grand_total_req += target - conc
                    
                    row_obj["grandTotalReq"] = grand_total_req
                    row_obj["grandTotalPaid"] = grand_total_paid
                    row_obj["grandRemaining"] = grand_total_req - grand_total_paid_for_balance
                    row_obj["concessionAmount"] = grand_total_conc
                    row_obj.update(get_latest_fee_transaction(sid))

                    check_val = grand_total_paid if condition_field == "paid" else row_obj["grandRemaining"]
                    inc = False
                    if condition == "ALL": inc = True
                    elif condition == "Exactly" and check_val == amount_min: inc = True
                    elif condition == "Greater Than" and check_val > amount_min: inc = True
                    elif condition == "Less Than" and check_val < amount_min: inc = True
                    elif condition == "In Between" and amount_min <= check_val <= amount_max: inc = True

                    if inc and (not transport_only or grand_total_req > 0) and row_passes_common_filters(row_obj):
                        results.append(row_obj)
                    
        total_count = len(results)

        # Server-side pagination (only when limit > 0)
        if limit > 0:
            offset = (page - 1) * limit
            paged_results = results[offset: offset + limit]
        else:
            paged_results = results

        return {
            "data": paged_results,
            "report_type": report_type,
            "fee_types": target_fee_types if report_type == "AllInOneRow" else [],
            "total_count": total_count,
            "page": page,
            "limit": limit,
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()


@app.get("/api/frmFeesReport/summary", dependencies=[Depends(get_current_user)])
def get_reports_summary(
    scope: str = Query("Course"),
    course: str = Query("ALL"),
    academic_year: str = Query(""),
    fee_type: str = Query("ALL"),
    section: Optional[str] = Query("ALL"),
    use_course_filter: int = Query(1),
    apply_dates: int = Query(0),
    from_date: str = Query(""),
    to_date: str = Query(""),
    user: dict = Depends(require_fee_report_access)
):
    """Returns aggregate totals (total students, total paid, total remaining) without
    streaming back every row â€” fast stats for the header cards."""
    conn = get_db_connection()
    if not conn:
        return {"error": "Database connection failed"}

    cursor = conn.cursor(dictionary=True)
    try:
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        date_clause, date_params = build_transaction_date_clause(from_date, to_date) if apply_dates else ("", [])
        course_filter_enabled = bool(use_course_filter)
        if not course_filter_enabled:
            scope = "Institute"
            course = "ALL"
            section = "ALL"

        if not course_filter_enabled or scope == "Institute" or course == "ALL" or course == "":
            cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1")
            target_courses = [r["Course"] for r in cursor.fetchall() if r.get("Course")]
        else:
            target_courses = [course]

        student_ids: set = set()
        total_paid = 0.0
        total_remaining = 0.0

        for c in target_courses:
            q = """
                SELECT DISTINCT s.Stud_ID
                FROM fees_studentfeesstructure s
                WHERE s.Course=%s
                  AND s.AcademicYear=%s
                  AND EXISTS (
                      SELECT 1
                      FROM studfulldetails live_student
                      WHERE live_student.Stud_ID = s.Stud_ID
                        AND COALESCE(live_student.Deactive, 0) = 0
                  )
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      LEFT JOIN studfulldetails d ON d.Stud_ID = s.Stud_ID
                      WHERE fs.Course = s.Course
                        AND fs.Type = s.Type
                        AND fs.AcademicYear = s.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(d.Hostler, 0) = 1)
                            OR TRIM(fs.StudSeatType) = COALESCE(d.Seattype, '')
                        )
                  )
            """
            p: list = [c, academic_year]
            if scope == "Section" and section and section != "ALL":
                q += " AND s.Section=%s"
                p.append(section)
            if fee_type and fee_type != "ALL":
                q += " AND s.Type=%s"
                p.append(fee_type)
            cursor.execute(q, tuple(p))
            for row in cursor.fetchall():
                sid = row.get("Stud_ID")
                if not sid or sid in student_ids:
                    continue
                student_ids.add(sid)

                cursor.execute(
                    """
                    SELECT s.Type, COALESCE(SUM(s.Amount),0) AS req
                    FROM fees_studentfeesstructure s
                    WHERE s.Stud_ID=%s
                      AND s.AcademicYear=%s
                      AND EXISTS (
                          SELECT 1
                          FROM studfulldetails live_student
                          WHERE live_student.Stud_ID = s.Stud_ID
                            AND COALESCE(live_student.Deactive, 0) = 0
                      )
                      {fee_type_clause}
                      AND EXISTS (
                          SELECT 1
                          FROM fees_feestructure fs
                          LEFT JOIN studfulldetails d ON d.Stud_ID = s.Stud_ID
                          WHERE fs.Course = s.Course
                            AND fs.Type = s.Type
                            AND fs.AcademicYear = s.AcademicYear
                            AND COALESCE(fs.AddToDue, 0) = 1
                            AND (
                                COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                                OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(d.Hostler, 0) = 1)
                                OR TRIM(fs.StudSeatType) = COALESCE(d.Seattype, '')
                            )
                      )
                    GROUP BY s.Type
                    """.format(fee_type_clause="AND s.Type=%s" if fee_type and fee_type != "ALL" else ""),
                    tuple([sid, academic_year] + ([fee_type] if fee_type and fee_type != "ALL" else [])),
                )
                due_rows = cursor.fetchall() or []
                due_fee_types = [str(row.get("Type")) for row in due_rows if row.get("Type")]
                req = sum(safe_float(row.get("req")) for row in due_rows)
                if not due_fee_types:
                    continue

                paid_query = (
                    f"SELECT COALESCE(SUM(Amount_Paid),0) AS paid "
                    f"FROM fees_feestransactions "
                    f"WHERE Stud_ID=%s AND AcademicYear=%s "
                    f"AND Type IN ({', '.join(['%s'] * len(due_fee_types))}){date_clause}"
                )
                cursor.execute(paid_query, tuple([sid, academic_year] + due_fee_types + date_params))
                paid = safe_float((cursor.fetchone() or {}).get("paid"))

                concession_query = (
                    f"SELECT COALESCE(SUM(Amount),0) AS conc "
                    f"FROM fee_consessions "
                    f"WHERE Stud_ID=%s AND AcademicYear=%s AND {active_concession_sql()} "
                    f"AND Feetype IN ({', '.join(['%s'] * len(due_fee_types))})"
                )
                cursor.execute(concession_query, tuple([sid, academic_year] + due_fee_types))
                conc = safe_float((cursor.fetchone() or {}).get("conc"))

                total_paid += paid
                total_remaining += max(req - paid - conc, 0.0)

        return {
            "total_students": len(student_ids),
            "total_paid": round(total_paid, 2),
            "total_remaining": round(total_remaining, 2),
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"error": str(e)}
    finally:
        cursor.close()
        conn.close()


FRONTEND_ROOT = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_ROOT.exists():
    mimetypes.add_type("text/javascript", ".mjs")
    app.mount("/", StaticFiles(directory=str(FRONTEND_ROOT), html=True), name="frontend")
