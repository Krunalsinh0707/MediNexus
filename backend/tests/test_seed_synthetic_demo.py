"""Offline unit tests for backend/scripts/seed_synthetic_demo.py."""

from __future__ import annotations

from datetime import date
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from scripts import seed_synthetic_demo as demo_seed  # noqa: E402


def _valid_env() -> dict[str, str]:
    return {
        "HMS_SYNTHETIC_DEMO_SEED": "1",
        "ENVIRONMENT": "development",
        "HMS_DATABASE_URL": "postgresql+psycopg://demo_user:pw@127.0.0.1:5432/medinexus_demo",
        "HMS_HOSPITAL_TIMEZONE": "Asia/Kolkata",
        "HMS_INSURANCE_FIELD_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    }


class SeedSyntheticDemoTests(unittest.TestCase):
    def test_validate_target_environment_happy_path(self):
        cfg = demo_seed.validate_target_environment(
            _valid_env(),
            authorized_flag=True,
            target_database="medinexus_demo",
            target_host="127.0.0.1",
        )
        self.assertEqual(cfg.database_name, "medinexus_demo")
        self.assertEqual(cfg.host, "127.0.0.1")
        self.assertEqual(cfg.timezone_name, "Asia/Kolkata")
        self.assertEqual(cfg.environment, "development")

    def test_fails_without_cli_authorization(self):
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                _valid_env(),
                authorized_flag=False,
                target_database="medinexus_demo",
                target_host="127.0.0.1",
            )

    def test_fails_without_env_opt_in(self):
        env = _valid_env()
        del env["HMS_SYNTHETIC_DEMO_SEED"]
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="medinexus_demo",
                target_host="127.0.0.1",
            )

    def test_fails_in_production_environment(self):
        env = _valid_env()
        env["ENVIRONMENT"] = "production"
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="medinexus_demo",
                target_host="127.0.0.1",
            )

    def test_fails_on_non_postgres_or_prod_named_target(self):
        env = _valid_env()
        env["HMS_DATABASE_URL"] = "sqlite:///tmp/test.db"
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="test.db",
                target_host="localhost",
            )

        env["HMS_DATABASE_URL"] = "postgresql+psycopg://u:p@127.0.0.1:5432/medinexus_prod"
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="medinexus_prod",
                target_host="127.0.0.1",
            )

    def test_fails_on_target_mismatch(self):
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                _valid_env(),
                authorized_flag=True,
                target_database="wrong_db",
                target_host="127.0.0.1",
            )
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                _valid_env(),
                authorized_flag=True,
                target_database="medinexus_demo",
                target_host="10.0.0.9",
            )

    def test_fails_on_invalid_timezone_or_missing_insurance_key(self):
        env = _valid_env()
        env["HMS_HOSPITAL_TIMEZONE"] = "Invalid/Timezone"
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="medinexus_demo",
                target_host="127.0.0.1",
            )

        env = _valid_env()
        del env["HMS_INSURANCE_FIELD_KEY"]
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_target_environment(
                env,
                authorized_flag=True,
                target_database="medinexus_demo",
                target_host="127.0.0.1",
            )

    def test_credentials_path_must_be_outside_repo_and_absolute(self):
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_credentials_output_path("relative_creds.json")

        inside = demo_seed.PROJECT_ROOT / "demo_creds.json"
        with self.assertRaises(demo_seed.DemoSeedSafetyError):
            demo_seed.validate_credentials_output_path(str(inside))

        with tempfile.TemporaryDirectory() as tmp:
            outside = Path(tmp) / "medinexus-demo-creds.json"
            if demo_seed.PROJECT_ROOT in outside.resolve().parents:
                self.skipTest("Temp directory sits inside repo")
            resolved = demo_seed.validate_credentials_output_path(str(outside))
            self.assertEqual(resolved.name, "medinexus-demo-creds.json")

    def test_demo_specs_use_supported_roles_synthetic_emails_and_no_static_passwords(self):
        emails = set()
        mobiles = set()
        for spec in demo_seed.DEMO_ACCOUNT_SPECS:
            self.assertIn(spec["role"], demo_seed.SUPPORTED_USER_ROLES)
            self.assertTrue(spec["email"].endswith(f"@{demo_seed.DEMO_EMAIL_DOMAIN}"))
            self.assertNotIn("password", spec)
            self.assertNotIn("password_hash", spec)
            self.assertNotIn(spec["email"], emails)
            self.assertNotIn(spec["mobile"], mobiles)
            emails.add(spec["email"])
            mobiles.add(spec["mobile"])

        # Confirm all required roles/staff workflows are represented.
        keys = {spec["key"] for spec in demo_seed.DEMO_ACCOUNT_SPECS}
        self.assertTrue({
            "hospital_admin",
            "department_admin",
            "patient_1",
            "patient_2",
            "doctor_card",
            "doctor_genmed",
            "emerg_doctor",
            "lab_staff",
            "rad_staff",
            "pharm_staff",
            "nurse_staff",
            "inventory_staff",
            "billing_staff",
        }.issubset(keys))

    def test_supported_roles_match_user_model_enum_and_models_import(self):
        from src.models import User
        from src.billing_models import BillingInvoice, BillingCharge, BillingPayment, BillingStaffAssignment, BillingTariff
        from src.clinical_order_models import ClinicalOrder, ClinicalOrderEvent, ImagingOrderDetail, MedicationOrderDetail
        from src.encounter_models import Encounter, EncounterAllergyReview
        from src.inpatient_models import Ward, Room, Bed, InpatientStaffAssignment
        from src.insurance_models import InsurancePolicy, InsurancePolicyEvent
        from src.inventory_models import InventoryLocation, InventoryItem, InventoryBatch, InventoryStaffAssignment
        from src.workforce_models import WorkforceAssignment, WorkforceAssignmentEvent, WorkforceShift, WorkforceAttendance

        enum_values = set(User.role.type.enums)
        self.assertTrue(demo_seed.SUPPORTED_USER_ROLES.issubset(enum_values))
        self.assertIsNotNone(BillingInvoice)
        self.assertIsNotNone(ClinicalOrder)
        self.assertIsNotNone(Encounter)
        self.assertIsNotNone(Ward)
        self.assertIsNotNone(InsurancePolicy)
        self.assertIsNotNone(InventoryLocation)
        self.assertIsNotNone(WorkforceAssignment)

    def test_ephemeral_passwords_are_distinct_and_non_reusable(self):
        first = demo_seed.generate_ephemeral_passwords()
        second = demo_seed.generate_ephemeral_passwords()
        self.assertEqual(set(first.keys()), set(second.keys()))
        for key, pwd in first.items():
            self.assertGreaterEqual(len(pwd), 16)
            self.assertNotEqual(pwd, second[key])
        self.assertEqual(len(set(first.values())), len(first))

    def test_next_demo_weekday_skips_weekends(self):
        # 2026-12-10 is Thursday; +7 is Thursday 2026-12-17.
        self.assertLess(demo_seed.next_demo_weekday(date(2026, 12, 10)).weekday(), 5)
        # 2026-12-05 is Saturday; +7 is Saturday 2026-12-12 -> Monday 2026-12-14.
        monday = demo_seed.next_demo_weekday(date(2026, 12, 5))
        self.assertEqual(monday.weekday(), 0)

    def test_main_requires_credentials_out_in_ephemeral_mode(self):
        with patch.dict(os.environ, _valid_env(), clear=True):
            with self.assertRaises(demo_seed.DemoSeedSafetyError):
                demo_seed.main(
                    [
                        "--authorize-synthetic-demo",
                        "--target-database",
                        "medinexus_demo",
                        "--target-host",
                        "127.0.0.1",
                    ],
                    environ=_valid_env(),
                )


if __name__ == "__main__":
    unittest.main()
