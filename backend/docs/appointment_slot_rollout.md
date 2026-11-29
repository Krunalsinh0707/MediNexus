# Appointment slot guard rollout

Source migration head: `c0d1e2f3a4b5`, following `b9c0d1e2f3a4`. The connected
database revision and its data have not been checked by this source change.
Booking and availability fail closed until the public appointment index and
validated check constraint are present.

New bookings use a naive hospital-local `appointment_date` equal to the selected
30-minute start and an exact `HH:MM AM/PM` `time_slot` label. `REQUESTED` and
`CONFIRMED` claim a slot; other existing statuses release it. No legacy timestamp
is converted. The deployment timezone comes from `HMS_HOSPITAL_TIMEZONE`.

Before applying the migration to the existing MediNexus database, verify its
identity, schema, current Alembic revision, and a read-only inventory of
appointment anomalies. The migration repeats its own checks before DDL and
stops on null/unknown statuses, null or noncanonical labels, out-of-hours or
misaligned timestamps, and duplicate active doctor/start pairs. It reports
appointment IDs and whether those IDs link to encounters, without patient data.
If it finds a conflict, stop for clinical/operator review. Do not automatically
repair, cancel, or reschedule any appointment.

The migration adds a check constraint and a partial unique index in PostgreSQL's
transactional migration. Index creation may lock appointment writes. A failed
upgrade rolls back its DDL; a downgrade only drops the new constraint and index
and does not restore data. Independently verify the resulting index, constraint,
revision, and application behavior before enabling booking. Concurrent booking
and rollback behavior remain unverified until an explicitly approved database
test can exercise them safely.
