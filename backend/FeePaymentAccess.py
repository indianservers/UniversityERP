"""Page-granted access to the fee collection workflow, independent of staff role."""
from fastapi import Depends, HTTPException
from AuthRouter import get_current_user, _normalize_access_page


async def require_fee_payment_access(user: dict = Depends(get_current_user)):
    # Keep existing administrator/cashier access. Other school staff need an
    # explicit grant, loaded by verify_session from this tenant's database.
    role = str(user.get("role") or "").strip().lower()
    if role in {"admin", "cashier"}:
        return user
    if role in {"staff", "faculty", "examsmanager", "librarian", "warden"} and any(
        _normalize_access_page(page) == "feepayment.html"
        for page in (user.get("allowed_pages") or [])
    ):
        return user
    raise HTTPException(status_code=403, detail="FeePayment page permission is required")


async def require_fee_report_access(user: dict = Depends(get_current_user)):
    """Read fee reports using a tenant's explicit report grant, without payment rights."""
    return _require_fee_page(user, {"feereports.html"}, "FeeReports page permission is required")


async def require_fee_filter_access(user: dict = Depends(get_current_user)):
    """Filters are shared by the fee payment and fee report pages."""
    return _require_fee_page(user, {"feepayment.html", "feereports.html", "feeintelligence.html"}, "FeePayment, FeeReports or FeeIntelligence page permission is required")


async def require_fee_intelligence_access(user: dict = Depends(get_current_user)):
    return _require_fee_page(user, {"feeintelligence.html", "feereports.html"}, "FeeIntelligence or FeeReports page permission is required")


def _require_fee_page(user, pages, detail):
    role = str(user.get("role") or "").strip().lower()
    if role in {"admin", "cashier"}:
        return user
    if role in {"staff", "faculty", "examsmanager", "librarian", "warden"} and any(
        _normalize_access_page(page) in pages for page in (user.get("allowed_pages") or [])
    ):
        return user
    raise HTTPException(status_code=403, detail=detail)
