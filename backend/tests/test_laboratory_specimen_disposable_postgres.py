"""Future disposable PostgreSQL proof; no connection or fixture at collection.

The proof still requires separate provisioning and test authorization. Its
planned graph is a marked synthetic patient with trigger-generated MRN, a
credentialed active clinician and doctor profile, an in-progress encounter,
a clinician-signed LAB order targeting a synthetic LAB department, and a
credentialed department_admin with an active laboratory staff assignment.
No real patient may be used. A managed workforce assignment, if created, must
be ACTIVE and current. The order is accepted, set collection pending, then
the specimen is collected and received with version and attribution checks.
After the harness rolls back, independent read-only row and sequence checks
must prove absence of the fixture. patient_mrn_seq will advance once.
"""

import os

import pytest

import disposable_lab_harness as harness


pytestmark = pytest.mark.skipif(
    os.environ.get("HMS_DISPOSABLE_LAB_SPECIMEN_TESTS") != "1",
    reason="Disposable specimen proof requires a separate explicit opt-in",
)


def test_synthetic_laboratory_collection_receipt_rolls_back():
    """Reserved for a separately reviewed, fully implemented database proof."""
    harness.require_target()  # Fail closed on any target mismatch if explicitly opted in.
    pytest.skip("Specimen proof is not implemented or authorized in Phase 4F preparation")
