"""Live student-based pricing; aggregate counts only, no automatic payments."""
import json
import logging
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

CATALOG_PATH = Path(__file__).resolve().parent.parent / 'frontend/public/pricing-catalog.json'


def catalog():
    return json.loads(CATALOG_PATH.read_text(encoding='utf-8'))


def student_count(school):
    """Read only the named school's current records, never a fallback tenant DB."""
    import database
    from tenant_config import is_multi_tenant_mode
    conn = None
    cursor = None
    try:
        if is_multi_tenant_mode():
            overrides = {'tenant_id': school}
        elif school == 'standalone':
            overrides = None
        else:
            overrides = {'school_id': school}
        conn = database.get_db_connection(overrides=overrides)
        if not conn:
            raise RuntimeError('Student database unavailable')
        cursor = conn.cursor()
        cursor.execute('SELECT COUNT(*) FROM studfulldetails')
        return int(cursor.fetchone()[0])
    except Exception:
        logging.getLogger(__name__).warning('Student count unavailable for usage billing', exc_info=True)
        return None
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


def resolve_plan(count, configured=None):
    prices = catalog()
    if configured:
        return dict(configured, source='override', student_count=count, tier_label='Custom school agreement')
    tier = next((tier for tier in prices['tiers'] if count is not None and count <= tier['max']), None)
    return dict(pack=('Free' if tier['price'] == 0 else 'Grow') if tier else ('Unavailable' if count is None else 'Campus+'),
                quota=prices['includedRequests'], base_price=tier['price'] if tier else None,
                per_thousand=prices['perThousand'], source='automatic', student_count=count,
                student_limit=tier['max'] if tier else None,
                tier_label=tier['label'] if tier else ('Student count unavailable' if count is None else '1,500+ · custom quote required'),
                catalog_version=prices['version'])


def charges(plan, requests):
    quota = plan['quota']
    extra = max(0, requests - quota) if quota is not None else None
    remaining = max(0, quota - requests) if quota is not None else None
    def money(value):
        return float(value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
    usage = None if extra is None or (extra and plan['per_thousand'] is None) else money(
        Decimal(extra) * Decimal(str(plan['per_thousand'] or 0)) / 1000)
    total = None if usage is None or plan['base_price'] is None else money(Decimal(str(plan['base_price'])) + Decimal(str(usage)))
    return dict(requests_used=requests, free_requests_remaining=remaining, extra_requests=extra,
                base_price_inr=plan['base_price'], extra_usage_inr=usage, estimated_monthly_inr=total,
                currency='INR', cycle='calendar_month_utc', collection_enabled=False)
