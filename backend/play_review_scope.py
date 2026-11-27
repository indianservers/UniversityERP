"""Restrict Play review sessions to the isolated mobile demo workspace."""
import os


def play_review_scope(school_id: str) -> str:
    configured = os.getenv("ERP_PLAY_REVIEW_SCHOOL_ID", "").strip()
    return "play-review-" + configured if configured and configured == school_id else ""


def play_review_request_allowed(method: str, path: str) -> bool:
    if method == "GET":
        return path in {
            "/api/auth/verify", "/api/admin/school-profile", "/api/setup/status",
            "/api/admin/templates/messages", "/api/mega-communication/exams",
            "/api/mega-communication/fee-heads", "/api/mega-communication/queue",
            "/api/sms-bridge/overview", "/api/sms-bridge/live-status",
            "/api/sms-bridge/history", "/api/sms-bridge/connection-info",
        } or path.startswith((
            "/api/mobile/sms/",
            "/api/mega-communication/preview/",
            "/api/mega-communication/contacts/",
        ))
    if method in {"POST", "DELETE"}:
        return (
            method == "POST" and path in {
                "/api/auth/login", "/api/auth/logout", "/api/auth/refresh",
                "/api/mobile/sms/students", "/api/mobile/sms/recipients",
                "/api/sms-bridge/devices/provision",
            }
            or method == "DELETE" and path.startswith("/api/sms-bridge/devices/")
        )
    return False
