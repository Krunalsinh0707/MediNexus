"""Hospital-local calendar helpers for scheduling.

The optional timezone name lets a future hospital setting override the
deployment default without changing appointment booking callers.
"""

import os
from datetime import datetime, date
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def hospital_zone(hospital_timezone: str | None = None) -> ZoneInfo:
    name = hospital_timezone if hospital_timezone is not None else os.getenv("HMS_HOSPITAL_TIMEZONE")
    if not isinstance(name, str) or not name.strip():
        raise RuntimeError("Set HMS_HOSPITAL_TIMEZONE to a valid IANA timezone before using scheduling.")
    try:
        return ZoneInfo(name.strip())
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise RuntimeError("Scheduling requires a valid IANA hospital timezone.") from exc


def hospital_today(hospital_timezone: str | None = None) -> date:
    return datetime.now(hospital_zone(hospital_timezone)).date()
