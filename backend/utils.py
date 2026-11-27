"""
Shared utilities for the ERP backend.
Centralises date/time parsing so every router uses identical format-fallback logic.
"""
from typing import Optional
from datetime import datetime, date, time

# Ordered from most-common to least-common in this codebase
_DATE_FORMATS = (
    "%Y-%m-%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%Y/%m/%d",
    "%d-%b-%Y",
    "%d %b %Y",
    "%d %B %Y",
    "%m/%d/%Y",
)

_TIME_FORMATS = ("%H:%M:%S", "%H:%M")


def parse_date(raw_value) -> Optional[date]:
    """Try multiple date formats; return a ``date`` object or ``None``."""
    if not raw_value:
        return None
    candidate = str(raw_value).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(candidate, fmt).date()
        except ValueError:
            continue
    return None


def parse_datetime(raw_value) -> Optional[datetime]:
    """Try multiple date formats; return a ``datetime`` object or ``None``."""
    if not raw_value:
        return None
    candidate = str(raw_value).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(candidate, fmt)
        except ValueError:
            continue
    return None


def parse_time(raw_value) -> Optional[time]:
    """Try multiple time formats; return a ``time`` object or ``None``."""
    if not raw_value:
        return None
    candidate = str(raw_value).strip()
    for fmt in _TIME_FORMATS:
        try:
            return datetime.strptime(candidate, fmt).time()
        except ValueError:
            continue
    return None
