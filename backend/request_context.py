from contextvars import ContextVar

_request_ip_var: ContextVar[str] = ContextVar("request_ip", default="")
_request_id_var: ContextVar[str] = ContextVar("request_id", default="")
_school_id_var: ContextVar[str] = ContextVar("school_id", default="")
_auth_token_var: ContextVar[str] = ContextVar("auth_token", default="")
_tenant_id_var: ContextVar[str] = ContextVar("tenant_id", default="")


def set_request_context(
    request_ip: str = "",
    request_id: str = "",
    school_id: str = "",
    auth_token: str = "",
    tenant_id: str = "",
) -> None:
    _request_ip_var.set(request_ip or "")
    _request_id_var.set(request_id or "")
    _school_id_var.set(str(school_id or "").strip())
    _auth_token_var.set(auth_token or "")
    _tenant_id_var.set(str(tenant_id or "").strip())


def clear_request_context() -> None:
    _request_ip_var.set("")
    _request_id_var.set("")
    _school_id_var.set("")
    _auth_token_var.set("")
    _tenant_id_var.set("")


def get_request_ip() -> str:
    return _request_ip_var.get("")


def get_request_id() -> str:
    return _request_id_var.get("")


def get_school_id() -> str:
    return _school_id_var.get("")


def get_auth_token() -> str:
    return _auth_token_var.get("")


def get_tenant_id() -> str:
    return _tenant_id_var.get("")
