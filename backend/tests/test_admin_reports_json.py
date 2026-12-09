"""JSON decoding regressions for /reports/admin; uses no database connection."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from src.routers import admin_router


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ('{"cbc": {"hemoglobin": 13.2}}', {"cbc": {"hemoglobin": 13.2}}),
        (b'{"cbc": {"hemoglobin": 13.2}}', {"cbc": {"hemoglobin": 13.2}}),
        (bytearray(b'{"cbc": {"hemoglobin": 13.2}}'), {"cbc": {"hemoglobin": 13.2}}),
        ({"hemoglobin": 13.2}, {"hemoglobin": 13.2}),
        ([1, 2], [1, 2]),
    ],
)
def test_json_column_accepts_serialized_and_driver_decoded_values(value, expected):
    assert admin_router._decode_json_column(value) == expected


class FakeCursor:
    def __init__(self):
        self.results = iter([
            [{"id": 7, "email": "patient@example.test", "full_name": "Test Patient",
              "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc)}],
            [], [], [],
            [{"id": 20, "user_id": 7, "created_at": datetime(2026, 2, 1, tzinfo=timezone.utc),
              "cbc_json": {"hemoglobin": 13.2}, "interpretation_json": {"summary": "Reviewed"},
              "probability": 0.1, "type": "cbc"}],
        ])

    def execute(self, *_args):
        pass

    def fetchall(self):
        return next(self.results)

    def close(self):
        pass


class FakeConnection:
    def __init__(self):
        self.cursor_instance = FakeCursor()

    def cursor(self, **_kwargs):
        return self.cursor_instance

    def close(self):
        pass


def test_admin_reports_endpoint_handles_psycopg_decoded_json(monkeypatch):
    monkeypatch.setattr(admin_router, "get_db_connection", FakeConnection)

    result = asyncio.run(admin_router.get_admin_data(current_user=SimpleNamespace(role="admin", user_id=1)))

    report = result["patients"][0]["history"][0]
    assert result["patients"][0]["latest_risk_level"] is None
    assert report["cbc"] == {"hemoglobin": 13.2}
    assert report["interpretation"] == {"summary": "Reviewed"}
    assert "cbc_json" not in report
    assert "interpretation_json" not in report
