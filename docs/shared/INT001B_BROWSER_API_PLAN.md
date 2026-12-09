# INT-001B.1 Appointment Browser/API Integration Plan

## INT-001B.2A.R fixture lifecycle evidence (2026-12-07)

One approved operator run on the exact disposable PostgreSQL target provisioned the `appointments` profile (exit 0), independently verified seven synthetic appointments and the linked encounter (verify exit 0), then performed scoped cleanup (exit 0) and a cleaned-state verification (exit 0). The operator reports 4 users, 2 doctors, 1 department, 7 appointments (5 REQUESTED, 1 CONFIRMED, 1 CANCELLED), 1 linked CHECKED_IN encounter, no notification/audit/other rows, and final zero rows in all 104 tables with both-role schema/privilege checks passing. The protected v2 manifest for run `548ad37d-57d6-4937-8bda-b974fe4e741b` was inspected read-only in `cleaned` state; the PostgreSQL log confirms startup and fast shutdown. Console counts/exits and verifier results are operator-reported, not independently reread from the database in reconciliation. An earlier low-RAM preflight stopped safely before startup or mutation. **INT-001B.2A is INTEGRATION_VERIFIED only for the fixture lifecycle.** The execution used the DB-only 1024 MiB pre-start/512 MiB post-start gates; it does not satisfy the separate browser-stack floors. Available RAM on reconciliation was 757 MiB, below the proposed 2048 MiB pre-stack floor. INT-001B.2B and INT-001B.2C remain NOT_STARTED; browser/API workflows, Chrome/CDP interception, and response-loss behavior remain NOT_VERIFIED. See TEST_RESULTS for evidence and boundaries.

Finalized protected source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-final-20261206-233443/ (15 source files plus manifest and recovery note). Original checkpoint-008-20261206-231754 backup remains unchanged.

## INT-001B.1B.3 redacted CLI output and CHECKPOINT-008R3 (2026-12-06)

CHECKPOINT-008R2 stopped during staged review after backend commit 28ac2fb3 because the parser echoed unsupported arguments and the CLI printed raw exception messages/codes. The three test-only frontend files now return fixed UNSUPPORTED_ARGUMENT, allowlist CLI error and cleanup classifications, and use fixed fallbacks for unknown exception properties. Offline CLI subprocess sentinel tests and the combined selection passed 41/41. The initial protected backup at D:/BACKUPS/MediNexus/checkpoint-008-20261206-231754/ contains pre-correction frontend files and remains unchanged. CHECKPOINT-008R3 completes the two remaining scoped commits after a separate finalized backup. Actual CDP/Chrome behavior, fixture provision/cleanup and INT-001B.2 remain NOT_VERIFIED/NOT_STARTED; proposed INT-001B.2A requires separate authorization.

## CHECKPOINT-008R2 checkpoint and next gate

CHECKPOINT-008R2 (2026-12-06): The original CHECKPOINT-008 and CHECKPOINT-008R stopped during review before backup/staging/commit. INT-001B.1B.1 bounded the active CDP lifecycle; INT-001B.1B.2 corrected cumulative cleanup timing and late connecting-socket disposal. CHECKPOINT-008R2 passed lifecycle review but stopped on staged CLI redaction; INT-001B.1B.3 corrected it. Protected 15-file source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-20261206-231754/ (manifest hashes refreshed after documentation finalization). Backend commit 28ac2fb3 and corrected frontend commit 2ff8bc8 are complete; this documentation commit completes CHECKPOINT-008R3; no push, database connection, browser/CDP run, service startup, migration or fixture action. INT-001B.1/1A/1B/1B.1/1B.2 are offline completed/UNIT_VERIFIED only. Actual CDP/Chrome behavior and appointment fixture provision/cleanup remain NOT_VERIFIED. INT-001B.2 and proposed INT-001B.2A are NOT_STARTED; INT-001 overall remains open. BE-008, dialog focus trapping, QA-010B, DB-001 historical/deployed proof and SEC-001 remain outstanding. The proposed browser-stack free-RAM gates remain 2048 MiB before stack startup, 1792 MiB after PostgreSQL, 1400 MiB after FastAPI, 1100 MiB after Vite, and 512 MiB after one browser tab. These thresholds are proposed, not empirically verified requirements; established disposable-database memory gates remain separate. INT-001B.2A is the next separately authorized task: actual appointment-profile fixture provision, independent verification and scoped cleanup without the browser stack.

## INT-001B.1B.2 shared cleanup deadline & late socket correction (2026-12-06)

`CHECKPOINT-008R` stopped during fresh review before backup or staging due to two remaining lifecycle defects in `frontend/test_tools/int001b_appointment_response_loss.js`: (1) `releasePausedRequests` reused the same initial `releaseBudget` across sequential `Fetch.continueRequest` calls instead of recomputing remaining time against `cleanupDeadlineAt`, allowing multiple stalled requests to exceed `CLEANUP_GRACE_MS = 2000`; and (2) `openBoundedSocket` detached `'open'` before calling `safeCloseSocket`, leaving a connecting socket unclosed on late `'open'` if initial `close()` threw or left the socket connecting. Corrected both via `cleanupDeadlineAt` per-command remaining-budget checks across drain (`HANDLER_DRAIN_GRACE_MS = 250`), sequential paused-request continuation, and `Fetch.disable` (`2000 ms` hard teardown cap), plus `abandonConnectingSocket` with minimal late-disposal listeners until terminal close. Offline validation: `39/39` bounded Node tests (`1674.0778ms`), targeted ESLint `0/0`, Vite build `3,151` modules (`10.05s`), and `dist` isolation `0` hits. Actual Chrome behavior and `INT-001B.2` remain `NOT_VERIFIED` / `NOT_STARTED`; `CHECKPOINT-008` requires a fresh review (`CHECKPOINT-008R2`).

## INT-001B.1B.1 bounded CDP lifecycle correction (2026-12-06)

`CHECKPOINT-008` stopped during review before backup/staging/commit because the `INT-001B.1B` appointment response-loss controller allowed unbounded target-list `fetch`/`response.json()`, unbounded WebSocket handshakes, a post-enablement wait timer, and an unverified claim that Chrome releases interception on CDP disconnection. Corrected in `frontend/test_tools/int001b_appointment_response_loss.js`, `int001b_appointment_response_loss_cli.js`, and `int001b_appointment_response_loss.test.js`: a single active deadline (`config.timeoutMs`, `1000`–`300000` ms, default `120000` ms) governs target discovery, WebSocket handshake, `Fetch.enable`, armed wait, and fault execution, followed by a bounded `2000 ms` cleanup grace (`250 ms` handler-drain grace; `config.timeoutMs + 2000 ms` max total duration), with truthful `disarmResult` outcomes (`not_armed`, `disarmed_and_disabled`, `cleanup_uncertain_release_failed`, `cleanup_uncertain_disable_failed`, `cleanup_uncertain_socket_closed`). Actual Chrome behavior after unexpected CDP disconnection remains `NOT_VERIFIED`. Both `INT-001B.1B.1` and `INT-001B.1B` are `UNIT_VERIFIED` offline (`37/37` bounded Node tests, `0` ESLint errors/warnings, `3,151`-module Vite build, `0` bundle hits); `CHECKPOINT-008` requires a fresh review, and `INT-001B.2` remains `NOT_STARTED` / `NOT_VERIFIED`.

## INT-001B.1B offline tooling update (2026-12-06)

Added the standalone test-only appointment response-loss controller under `frontend/test_tools/` (`int001b_appointment_response_loss.js`, `int001b_appointment_response_loss_cli.js`, and `int001b_appointment_response_loss.test.js`), strictly outside `frontend/src/` and excluded from production Vite bundles. Requires explicit `--arm --authorize-synthetic-test`, exact operation (`cancel` or `reschedule`), exact positive synthetic appointment ID, explicit fault mode (`response_loss`, `timeout`, `malformed_200`, `server_500`, `server_503`), approved local origins (`http://localhost:5173`, `http://127.0.0.1:8000`, `http://127.0.0.1:9223`), and bounded duration (`1000`–`300000` ms total active lifecycle + `2000 ms` cleanup grace). Actual CDP interception, Chrome disconnect behavior, fixture provisioning, and live browser execution (`INT-001B.2`) remain `NOT_STARTED` / `NOT_VERIFIED`. Dialog `Tab` focus trapping remains outstanding accessibility work.

## INT-001B.1A offline tooling update (2026-12-06)

The existing `qa010b_browser_fixture.py` now supports `--profile appointments`; omitted `--profile` keeps the clinical-chat default and its v1 manifest. The appointment profile uses a strict v2 manifest with `profile: appointments`, UUIDv4 run ID, prepared/committed/cleaned state, exact disposable target/role/system ID, deterministic ID map, future weekday `fixture_date`, and canonical `slot`. The protected manifest remains outside Git and contains IDs only. The same ACL, passfile, zero-baseline, installed-schema, restricted-role, `NOWAIT` lock, and explicit action opt-ins apply. Prepared state must be independently verified before deciding whether an ambiguous provision committed; there is no automatic retry.

After the existing Step 2 exact admin/test installed checks and Step 3 process-scoped environment setup, use the appointment profile for the separately authorized live run:

```powershell
$env:HMS_QA010B_PROVISION = '1'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py provision --profile appointments --artifact-dir $qaArtifacts
Remove-Item Env:HMS_QA010B_PROVISION
$qaRunId = Read-Host 'Run ID printed by fixture tool'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId
```

The script prompts for four synthetic account passwords: Patient A, Patient B, Doctor 1, and inactive Doctor 2. It seeds one department; seven distinct, future canonical appointment slots (Patient A requested cancellation, requested rescheduling, confirmed, cancelled, linked encounter, restricted-doctor; Patient B foreign-owned occupied slot); and one `CHECKED_IN` encounter linked to Patient A's appointment. A separate future weekday `09:30 AM` slot stays available. The hospital scheduling timezone is `Asia/Kolkata`; appointment timestamps are canonical local-naive starts per the scheduling service. Doctor 2 has `status=Inactive`, so availability and mutation checks should reject it. Case C1 still requires an initial zero-appointment browser state; use a separate fresh fixture run or explicitly record a controlled browser state, since the appointment profile starts with seeded appointments.

For before/after checks, run `verify --profile appointments` after each case. `--verify-field appointments --verify-field encounters --verify-field notifications --verify-field audit_logs` limits the printed records; counts and IDs remain for side-effect comparisons. The redacted records include appointment ID, patient/doctor, canonical date/slot/status, encounter ID/link/status, notification recipient/type/recognized event, and audit actor/recognized action/appointment ID. Unknown event text is suppressed. No bodies, free-form audit details, credentials, or notes are printed. Compare counts and IDs before/after cancellation, reschedule, conflict, and repeated requests. This is an independent database read only when separately authorized and actually executed.

After stopping browser, Vite, and API, verify once more, then clean only the validated run:

```powershell
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId
$env:HMS_QA010B_CLEANUP = '1'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py cleanup --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId
Remove-Item Env:HMS_QA010B_CLEANUP
```

Cleanup rejects unowned users, doctors, appointments, encounter links/identity, clinical-chat rows, notification recipients, audit actors and appointment associations, or rows in other application tables. It deletes only validated IDs, encounters before appointments, and rolls back on failure. An independent read-only zero-row check precedes the cleaned state. Repeat both-role installed-schema/zero-row checks and approved cluster shutdown from Step 7. No live provision, connection, browser run, cleanup, or persisted result occurred in INT-001B.1A. INT-001B.2 stays NOT_STARTED/NOT_VERIFIED. The appointment response-loss controller remains the separate frontend assignment INT-001B.1B. The dialog Tab focus-trap gap remains outstanding accessibility work.


Prepared: 2026-12-06 from offline source inspection and local environment checks. **Preparation only (`INT-001B.1`).** Live browser/API execution (`INT-001B.2`) is **NOT_STARTED** and **NOT_VERIFIED**. Neither PostgreSQL, FastAPI, Vite, Docker, nor a browser test session was started during this preparation.

## 1. Scope and limitations

- **Objective:** Define a reproducible, resource-conscious, safety-gated standalone operator procedure and browser/API verification matrix for patient direct appointment management (`FE-002` / `FE-002A` + `BE-002` / `BE-002A`).
- **Out of scope for INT-001B.1 (and prohibited during preparation):** Starting PostgreSQL (`15432` or `5432`), connecting to any database, provisioning synthetic fixtures, starting FastAPI/Vite/Docker/browser sessions, running persisted tests or migrations, modifying production code, implementing `BE-008`, changing API contracts, installing Playwright/Selenium or other dependencies, modifying credentials/passfiles, or staging/committing/pushing.
- **Explicit contract and verification limitations:**
  1. Direct patient mutations (`POST /appointments/{appointment_id}/cancel` and `POST /appointments/{appointment_id}/reschedule`) currently have **no durable idempotency keys (`Idempotency-Key`) or persistent operation-reconciliation endpoints**. `BE-008` remains `NOT_STARTED`.
  2. Unresolved direct mutation tracking (`unresolvedByAppointmentId`, `inFlightByAppointmentId`) lives **strictly in-memory** inside `AppointmentManagementProvider` (`frontend/src/context/AppointmentManagementContext.jsx`): it survives SPA navigation within the active authenticated session, but **browser refresh, tab closure, logout, and account changes discard in-memory unresolved state**. Zero appointment/clinical data is written to `localStorage`, `sessionStorage`, `indexedDB`, or cookies.
  3. Reconciling via `GET /appointments/my` (`Check appointment status`) observes only current server state; **matching appointment state (`OBSERVED_MATCHING`) does NOT prove that a specific prior HTTP request caused the mutation** (nor can it rule out a delayed unkeyed request overtaking a later mutation on mutable `RESCHEDULE`, which therefore keeps conflicting controls paused in-session).
  4. **Simulated response loss** (via one-shot Chrome DevTools Protocol interception at `requestStage: 'Response'`) is **not genuine transport interruption** (TCP drop/reset before or during server receipt or response transmission).
  5. Database schema (`backend/src/models.py:81`) enforces `appointments.doctor_id NOT NULL` with a foreign key to `doctors.id`. Therefore, persisted PostgreSQL rows cannot have `doctor_id = null` or `doctor_id = 0`; live browser testing can verify positive `doctor_id` matching across identically named doctors, while missing/invalid `doctor_id` fail-closed UI handling relies on offline unit proof (`appointmentManagement.test.js`) unless tested with an explicit test-only response tamper.

## 2. Verified baseline

- **Repository baseline:** Branch `main`, HEAD `7cdaddb1d042da10cfe837edd939c379ca9acec0` (`CHECKPOINT-007`), initial Git working tree clean.
- **Completed prerequisite tasks:** `BE-002`, `BE-002A`, `FE-002`, `FE-002A`, `INT-001A` (`INTEGRATION_VERIFIED` for tested disposable PostgreSQL scope only), and `CHECKPOINT-007`.
- **Reviewed historical verification evidence (not rerun in INT-001B.1):**
  - `94` isolated backend tests passed (`BE-002A`).
  - `41` disposable database harness tests passed (`INT-001A.1`, 17 persisted skipped by default).
  - `13` targeted frontend appointment tests passed (`FE-002A`).
  - `58` combined frontend tests passed (`FE-002A`, overlapping with the 13 above).
  - Frontend production Vite build passed (`3,151` modules).
  - `17` persisted PostgreSQL appointment integration tests passed (`INT-001A.3`, `49.08s`, qualified by original PowerShell wrapper blank `.ExitCode`; corrected wrapper validated offline only).
  - Independent admin/test-role schema and zero-row cleanup verification passed before/after `INT-001A.3`.
- **Open overall status:** `INT-001` overall remains **open** until `INT-001B.2` live browser/API integration is executed and verified. `BE-008` remains `NOT_STARTED`.

### Inspected implementation paths preserved unchanged

- **Frontend appointment implementation:**
  - `frontend/src/App.jsx` (`AppointmentManagementProvider` mounted inside `AuthProvider`; `/appointments`, `/patient/login`, `/dashboard` routes)
  - `frontend/src/context/AppointmentManagementContext.jsx`
  - `frontend/src/context/useAppointmentManagement.js` (`resolvePatientAccountScope`)
  - `frontend/src/context/AuthContext.jsx`
  - `frontend/src/pages/patient/Appointments.jsx`
  - `frontend/src/pages/patient/appointmentManagementModel.js`
  - `frontend/src/pages/patient/appointmentManagementStore.js`
  - `frontend/src/pages/patient/appointmentManagement.test.js`
  - `frontend/src/pages/clinicalWriteErrors.js`
  - `frontend/src/components/appointments/AppointmentCard.jsx`
  - `frontend/src/components/appointments/AppointmentDateSlotFields.jsx`
  - `frontend/src/components/appointments/CancelAppointmentModal.jsx`
  - `frontend/src/components/appointments/RescheduleAppointmentModal.jsx`
  - `frontend/src/services/hospitalService.js`
  - `frontend/src/services/api.js`
- **Backend appointment contracts & guards (read-only inspection):**
  - `backend/src/routers/appointments_router.py` (`GET /appointments/my`, `GET /appointments/doctor/{doctor_id}/availability`, `POST /appointments`, `POST /appointments/{appointment_id}/cancel`, `POST /appointments/{appointment_id}/reschedule`, `PUT /appointments/{appointment_id}/status`)
  - `backend/src/appointment_service.py` (`ACTIVE_STATUSES`, `APPOINTMENT_TRANSITIONS`, `SLOT_INDEX`, `SLOT_LABELS`, `SchedulingError`, `require_slot_index`, `availability`, `book`, `reschedule`)
  - `backend/src/clinical_chat/clinical_actions.py` (`cancel_patient_appointment`, `check_appointment_availability`)
  - `backend/src/encounter_service.py` (`refuse_linked_appointment_change`)
  - `backend/src/models.py` (`Appointment` check constraint `ck_appointments_active_canonical_slot` and partial unique index `uq_appointments_active_doctor_start`)
  - `backend/src/api.py`, `backend/src/database.py`, `backend/src/auth.py`
- **Existing fixture and response-loss tooling inspected:**
  - `backend/scripts/qa010b_browser_fixture.py` and `backend/tests/test_qa010b_browser_fixture.py`
  - `backend/scripts/db003_verify.py` and `backend/tests/disposable_lab_harness.py`
  - `backend/tests/test_int001a_persisted.py`
  - `frontend/test_tools/qa010a2_response_loss.js`, `frontend/test_tools/qa010a2_cli.js`, `frontend/test_tools/qa010a2_response_loss.test.js`

### Preserved frontend/backend invariants to confirm live

- Backend-authoritative appointment `status` (`REQUESTED`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, etc.; rescheduling returns `REQUESTED`).
- Backend-authoritative eligibility flags (`can_cancel`, `can_reschedule`, `eligibility_reason`).
- Exact `doctor_id` matching for `GET /appointments/doctor/{doctor_id}/availability` without name-based fallback.
- Canonical appointment dates (`YYYY-MM-DD`) and 30-minute slots (`09:00 AM`–`04:30 PM` in `Asia/Kolkata`).
- Duplicate mutation protection (`inFlightKeys` / `inFlightByAppointmentId`).
- Shared operation state across SPA navigation (`AppointmentManagementProvider` in `App.jsx`).
- Conservative handling of ambiguous mutation outcomes (no automatic retry, no acknowledgement-only unlock, conflicting write locks retained across `UNRESOLVED`, `CHECKING`, `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`, and mutable `RESCHEDULE OBSERVED_MATCHING`).
- Account isolation (`sessionEpoch`, `accountScopeId`, stale-response suppression on logout/account switch/role change).

## 3. Browser/API verification matrix (Groups A–H)

For every future case in `INT-001B.2`, record: Browser Network status/payload shape (redacting tokens/secrets), visible UI state, synthetic run ID / appointment IDs, and independent read-only DB observations where indicated. Never log bearer tokens or private credentials.

### Group A — Authentication and ownership

#### Case A1: Synthetic patient login and correct patient appointment list
1. **Preconditions:** Disposable DB (`15432`), single Uvicorn worker (`8000`), Vite (`5173`), and fresh Chrome/Edge profile are running. Baseline fixtures committed.
2. **Synthetic fixture requirements:** Patient A (`role="patient"`), Doctor 1 (`Active`), at least 1 active appointment (`REQUESTED` or `CONFIRMED`) owned by Patient A.
3. **Operator actions:** Open `http://localhost:5173/patient/login`, enter Patient A email and synthetic password, submit, navigate to `/appointments`.
4. **Expected UI behavior:** Login succeeds and navigates to `/dashboard`; navigating to `/appointments` displays Patient A's appointment(s) under `My Appointments` with accurate metadata and no console errors.
5. **Expected API request and response:** `POST /token` (`200`, `access_token`), `GET /users/me` (`200`, `id == patient_a`, `role == "patient"`), `GET /appointments/my` (`200`, array containing only Patient A's rows with `doctor_id`, `can_cancel`, `can_reschedule`, `eligibility_reason`).
6. **Independent database assertions:** Read-only `verify` confirms `appointments` rows returned match `patient_id = patient_a`; no writes occurred from listing.
7. **Cleanup requirements:** None mid-run; scoped cleanup at end of session.
8. **Explicit pass/fail criteria:** PASS if Patient A sees only Patient A's appointments and all listed IDs match DB `patient_id = patient_a`; FAIL if login fails, list omits owned rows, or non-owned rows appear.
9. **Known limitations:** Auth token uses existing `localStorage.getItem('token')` mechanism (`AuthContext.jsx`).

#### Case A2: Foreign patient appointments are not exposed
1. **Preconditions:** Signed in as Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Patient A, Patient B, and at least one appointment (`foreign_app_id`) owned by Patient B (`patient_id = patient_b`).
3. **Operator actions:** (a) Inspect `GET /appointments/my` Network response and rendered cards for Patient A. (b) In DevTools Console/fetch with Patient A's bearer token (or temporary negative probe without modifying app code), issue `POST http://127.0.0.1:8000/appointments/{foreign_app_id}/cancel` and `POST .../reschedule` with valid date/slot.
4. **Expected UI behavior:** Patient B's appointment never appears in Patient A's UI.
5. **Expected API request and response:** `GET /appointments/my` excludes `foreign_app_id`. Direct `POST /appointments/{foreign_app_id}/cancel` and `POST /appointments/{foreign_app_id}/reschedule` both return `404` `{"detail":{"code":"NOT_FOUND","message":"Appointment not found."}}` (non-disclosing ownership denial).
6. **Independent database assertions:** Read-only `verify` confirms `foreign_app_id` status/date/slot are unchanged and zero notifications/audits were created by the denied attempt.
7. **Cleanup requirements:** No extra rows created; scoped cleanup at session end.
8. **Explicit pass/fail criteria:** PASS if `GET /appointments/my` omits Patient B's row and direct mutations return `404 NOT_FOUND` without modifying DB; FAIL if foreign data leaks or `200`/`403` reveals existence.
9. **Known limitations:** Direct foreign-ID probe uses DevTools/fetch because the UI correctly renders only owned rows.

#### Case A3: Unauthenticated and wrong-role portal access rejection
1. **Preconditions:** Fresh browser profile or signed out; API running.
2. **Synthetic fixture requirements:** Patient A and Doctor user (`role="doctor"`).
3. **Operator actions:** (a) Visit `http://localhost:5173/appointments` without logging in. (b) On `/patient/login`, attempt sign-in using the Doctor user credentials. (c) With an expired/cleared token (clear `localStorage.token` in DevTools Application tab while on `/appointments`), click `Refresh` (`GET /appointments/my`) or trigger a mutation.
4. **Expected UI behavior:** (a) Redirects immediately to `/patient/login`. (b) Login rejects with portal warning (`"Access denied. This account is registered for the Doctor Portal..."`), token is removed, `user` stays `null`. (c) `401` interceptor clears `token` and redirects to `/patient/login`; store displays `"Your session has expired. Sign in again."` if rendered before navigation.
5. **Expected API request and response:** Unauthenticated `GET /appointments/my`, `POST /appointments/{id}/cancel`, `POST /appointments/{id}/reschedule`, and `GET /appointments/doctor/{id}/availability` return `401`. Doctor calling `POST /appointments/{id}/cancel` or `/reschedule` directly returns `403` `{"detail":{"code":"PATIENT_REQUIRED",...}}`.
6. **Independent database assertions:** Zero appointments, notifications, or audit rows created/modified.
7. **Cleanup requirements:** Clear any residual browser storage in profile at end.
8. **Explicit pass/fail criteria:** PASS if unauthenticated UI routes redirect to login, doctor cannot enter patient portal or call direct patient mutations (`403 PATIENT_REQUIRED`), and `401` clears token; FAIL if any protected view or mutation succeeds unauthenticated or with doctor role.
9. **Known limitations:** `AuthContext.login` inspects `/users/me` client-side for `WRONG_PORTAL` UX after `/token` succeeds, then immediately deletes `token` from `localStorage`.

#### Case A4: Account switching and logout do not expose previous account data
1. **Preconditions:** Patient A signed in with appointments loaded and (optionally) an in-memory unresolved outcome or open dialog on `/appointments`.
2. **Synthetic fixture requirements:** Patient A (with Appointment A1) and Patient B (with Appointment B1).
3. **Operator actions:** (a) Log out via Sidebar (`Logout` clears `localStorage.token`, sets `user=null`, navigates to `/patient/login`). (b) Immediately sign in as Patient B in the same browser tab and navigate to `/appointments`. (c) Inspect `My Appointments`, `localStorage`, and `sessionStorage`. (d) For late-response suppression: throttle Network to `Slow 3G` or delay, trigger `Refresh` or mutation as Patient A, immediately log out and sign in as Patient B before A's request returns.
4. **Expected UI behavior:** Patient A's appointments, notice banners, modals, in-flight banners, and unresolved warnings disappear immediately on logout/account switch; Patient B sees only Appointment B1; delayed response from A never populates Patient B's screen.
5. **Expected API request and response:** `GET /appointments/my` with Patient B's token returns only Patient B's rows; any delayed response from A is ignored by `sessionEpoch` / `accountScopeId` guards in `appointmentManagementStore.js`.
6. **Independent database assertions:** Verify Patient B has zero access to or mutations on Patient A's rows.
7. **Cleanup requirements:** Scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if zero Patient A data, unresolved notices, or late responses appear under Patient B, and zero appointment data exists in `localStorage`/`sessionStorage`; FAIL if any Patient A state leaks across account switch.
9. **Known limitations:** Late-response timing in manual DevTools requires `Slow 3G` throttling or pausing; deterministic late-response suppression is also covered in unit tests (`appointmentManagement.test.js:676-770, 1094-1122`).

---

### Group B — Appointment listing and eligibility

#### Case B1: Correct appointment identity, doctor, date, slot, and status rendering
1. **Preconditions:** Signed in as Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Patient A appointments covering `REQUESTED` and `CONFIRMED` statuses with known `id`, `doctor_id`, `doctor_name`, `specialization`, `department_name`, `appointment_date`, `time_slot`, `reason`, `notes`.
3. **Operator actions:** Load `/appointments`, inspect Network JSON for `GET /appointments/my` and compare every rendered `AppointmentCard`.
4. **Expected UI behavior:** Each card shows exact `department_name`, timezone-safe formatted date (`D MMM YYYY (YYYY-MM-DD)` without UTC off-by-one shift), canonical `time_slot`, `Dr. <name>`, `specialization`, `reason`, `notes` (if present), and exact backend `status` badge.
5. **Expected API request and response:** `GET /appointments/my` returns `200` array with `id`, `doctor_id`, `doctor_name`, `specialization`, `department_name`, `appointment_date` (`YYYY-MM-DD HH:MM`), `time_slot`, `reason`, `status`, `notes`, `can_cancel`, `can_reschedule`, `eligibility_reason`.
6. **Independent database assertions:** Compare UI/API fields against read-only `appointments` snapshot (`id`, `doctor_id`, `appointment_date`, `time_slot`, `status`).
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if all displayed identity, date, slot, doctor, and status values match authoritative DB/API records without local timezone date drift; FAIL on any mismatch or fabricated default.
9. **Known limitations:** Browser timezone should be checked under Windows local timezone (`Asia/Kolkata` or non-UTC) to confirm `extractDateOnly` prevents date shifting.

#### Case B2: Authoritative `can_cancel`, `can_reschedule`, and ineligible controls
1. **Preconditions:** Signed in as Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Patient A rows in: (i) `REQUESTED` unlinked (`can_cancel: true, can_reschedule: true`), (ii) `CONFIRMED` unlinked (`can_cancel: true, can_reschedule: true`), (iii) `CANCELLED` (`can_cancel: false, can_reschedule: false, eligibility_reason: "INVALID_STATE"`), and (iv) `REQUESTED`/`CONFIRMED` linked to an `encounters` row (`can_cancel: false, can_reschedule: false, eligibility_reason: "VISIT_WORKFLOW_REQUIRED"`).
3. **Operator actions:** Inspect action buttons and explanatory text on all four cards.
4. **Expected UI behavior:** Rows (i) and (ii) show enabled `Reschedule` and `Cancel` buttons. Rows (iii) and (iv) hide/disable self-service buttons (`showActionButtons` is `false` when both backend flags are `false` and `doctorIdValid` is `true`) and display the mapped `eligibility_reason` message (`"Self-service changes are unavailable for this appointment in its current status."` vs `"Linked to a clinical visit. Manage changes through the visit workflow rather than self-service."`).
5. **Expected API request and response:** `GET /appointments/my` returns exact boolean `can_cancel`, `can_reschedule`, and `eligibility_reason` per row.
6. **Independent database assertions:** Confirm `appointments.status` and `encounters.appointment_id` match the returned flags.
7. **Cleanup requirements:** Scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if controls are enabled only when backend flags permit and ineligible appointments cannot open cancel/reschedule modals; FAIL if any ineligible row exposes active mutation buttons.
9. **Known limitations:** Linked-encounter fixture requires `encounters` support in the fixture tool (Section 5) or a Doctor-created encounter.

#### Case B3: Exact `doctor_id` usage and missing/invalid `doctor_id` behavior
1. **Preconditions:** Signed in as Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Two active doctors (`Doctor 1` and `Doctor 2`) with distinct `doctor_id`s (and optionally identical `full_name` if extended fixture supports it) or one active doctor with known `doctor_id`.
3. **Operator actions:** (a) Click `Reschedule` on an appointment assigned to `Doctor 1` and select `fixture_date`; inspect Network request URL. (b) If verifying missing/invalid `doctor_id` in browser without editing `src/`, use a one-time DevTools/CDP response override on `GET /appointments/my` setting `doctor_id: null` on a test row (explicitly labeled simulated payload test).
4. **Expected UI behavior:** (a) Availability request strictly targets `appointment.doctor_id`; no `/doctors` name search occurs. (b) On simulated `doctor_id: null`, `Reschedule` button is disabled (`rescheduleDoctorUnavailable: true`), `"Rescheduling is unavailable because the server did not include the assigned physician identifier..."` displays, while `Cancel` remains enabled and independent.
5. **Expected API request and response:** `GET /appointments/doctor/{doctor_id}/availability?date_str=...` uses exact integer `doctor_id` from `GET /appointments/my`.
6. **Independent database assertions:** Persisted `appointments.doctor_id` is verified `NOT NULL` matching `doctors.id`.
7. **Cleanup requirements:** Disable any DevTools override immediately after sub-check (b) and refresh.
8. **Explicit pass/fail criteria:** PASS if live reschedule queries exact `doctor_id` without name matching and simulated missing `doctor_id` fails closed for reschedule while keeping cancel independent; FAIL if any name-based doctor resolution occurs.
9. **Known limitations:** Because `appointments.doctor_id` is `NOT NULL FK` in PostgreSQL (`backend/src/models.py:81`), natural DB rows never omit `doctor_id`; the `null`/`0` branch is simulated if probed in-browser and unit-verified in `appointmentManagement.test.js:791-862`.

#### Case B4: Empty and error states are distinguishable
1. **Preconditions:** Signed in as Patient A (or a fresh synthetic Patient C with zero appointments, or after verifying empty baseline before booking).
2. **Synthetic fixture requirements:** Patient A before booking any appointment (0 rows), plus a controlled failure of `GET /appointments/my` (e.g., temporary backend stop or DevTools offline/blocked request for `GET /appointments/my`).
3. **Operator actions:** (a) Load `/appointments` when Patient A has 0 appointments. (b) Block `GET /appointments/my` (via DevTools Network request blocking on `/appointments/my` only) and click `Refresh`, then unblock and click `Retry`.
4. **Expected UI behavior:** (a) Empty state renders `"No appointment requests found."` with calendar icon and **no** error alert. (b) Error state renders `role="alert"` banner `"Could not load your appointments. Please try again."` with `Retry` button, distinct from the empty-list message (if list was already populated, previous rows or error alert remain distinct; when list is empty + error, `"No appointment requests found."` is suppressed because `!state.appointmentsError` is checked at `Appointments.jsx:604`). Clicking `Retry` after unblocking loads the list cleanly.
5. **Expected API request and response:** (a) `GET /appointments/my` returns `200 []`. (b) Blocked/failed `GET /appointments/my` rejects; retry returns `200 [...]`.
6. **Independent database assertions:** Zero rows in `appointments` for empty state.
7. **Cleanup requirements:** Ensure DevTools request blocking is removed immediately after test.
8. **Explicit pass/fail criteria:** PASS if empty `200 []` and failed `GET /appointments/my` render clearly distinct UI states and `Retry` recovers cleanly; FAIL if network error silently renders `"No appointment requests found."`.
9. **Known limitations:** Request blocking in DevTools must be removed before proceeding to subsequent cases.

---

### Group C — Cancellation

#### Case C1: Confirmation dialog displays actual appointment info and non-confirming close does not mutate
1. **Preconditions:** Signed in as Patient A on `/appointments` with an eligible `REQUESTED` or `CONFIRMED` appointment (`app_id`).
2. **Synthetic fixture requirements:** Active Patient A appointment (`app_id`) with known doctor, department, specialization, date, slot, and status.
3. **Operator actions:** Click `Cancel` on `app_id`. Inspect dialog fields (`Confirm Appointment Cancellation`). Close without confirming via: (a) `Keep appointment` button, (b) `X` button, (c) backdrop click, and (d) `Escape` key.
4. **Expected UI behavior:** Modal displays exact `doctor_name`, `department_name • specialization`, formatted date, canonical `time_slot`, and `status`. All four dismissal paths close the modal immediately and trigger **zero** `POST /appointments/{app_id}/cancel` requests.
5. **Expected API request and response:** Zero mutation requests on Network tab.
6. **Independent database assertions:** `verify` confirms `app_id` remains unchanged (`REQUESTED`/`CONFIRMED`), zero new notifications, zero new audit logs.
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if modal displays actual appointment details and all 4 non-confirming closures emit zero API mutations; FAIL if any closure mutates or shows wrong details.
9. **Known limitations:** None.

#### Case C2: Successful cancellation updates UI, agrees with DB, and produces doctor notification + audit
1. **Preconditions:** Signed in as Patient A on `/appointments` with eligible `app_id`. Capture pre-action `verify` snapshot.
2. **Synthetic fixture requirements:** Eligible Patient A appointment (`app_id`) with `Doctor 1` (`doctor_user`).
3. **Operator actions:** Click `Cancel` on `app_id`, then click `Cancel appointment`.
4. **Expected UI behavior:** While pending, `Cancel appointment` shows `"Cancelling appointment..."` and disables duplicate click; card displays in-flight status. On completion, modal closes, green `role="status"` banner shows `"Appointment #{app_id} status is now CANCELLED."`, card badge updates to `CANCELLED`, `Cancel` and `Reschedule` buttons disappear/disable, and `"Self-service changes are unavailable for this appointment in its current status."` renders. Refreshing page (`F5`) still shows `CANCELLED`.
5. **Expected API request and response:** Exactly one `POST /appointments/{app_id}/cancel` with empty body (`200` `{"id": app_id, "doctor_id": ..., "appointment_date": ..., "time_slot": ..., "status": "CANCELLED"}`), followed by one `GET /appointments/my` (`200` returning `status: "CANCELLED"`, `can_cancel: false`, `can_reschedule: false`, `eligibility_reason: "INVALID_STATE"`).
6. **Independent database assertions:** Read-only DB check confirms:
   - `appointments.status == 'CANCELLED'` for `app_id`.
   - Old slot is released for future booking/rescheduling (`GET /appointments/doctor/{doctor_id}/availability` shows the freed slot as available).
   - `notifications` gained `+1` row for `doctor_user` (`type='APPOINTMENT'`, `title='Appointment Cancelled'`).
   - `audit_logs` gained `+1` row for `patient_a` (`action='appointment_cancelled'`, `details.appointment_id == app_id`).
7. **Cleanup requirements:** Scoped cleanup at end of session.
8. **Explicit pass/fail criteria:** PASS if exactly one `POST` occurs, UI and `GET /appointments/my` agree with DB `CANCELLED` state, and `+1` notification + `+1` audit log are verified; FAIL on duplicate requests, stale UI state, or missing DB effects.
9. **Known limitations:** Existing `qa010b_browser_fixture.py verify` reports `notifications` and `audit_logs` total `counts` and `ids`; inspecting `title`/`action`/`details` requires the proposed redacted `verify` extension or read-only inspection query.

#### Case C3: Repeated cancellation does not create duplicate effects
1. **Preconditions:** Appointment `app_id` is already `CANCELLED` in DB (from C2).
2. **Synthetic fixture requirements:** Cancelled appointment `app_id` owned by Patient A.
3. **Operator actions:** Verify UI prevents clicking `Cancel` (control removed/disabled). Additionally, issue a direct stale-state `POST http://127.0.0.1:8000/appointments/{app_id}/cancel` using Patient A's bearer token (simulating a second tab or stale client).
4. **Expected UI behavior:** In UI, no `Cancel` button is available on `CANCELLED` cards. (If triggered from stale store state, `409 INVALID_STATE` displays `"This appointment can no longer be changed in its current status. Your appointment list has been refreshed."`, refreshes `GET /appointments/my`, and closes the modal.)
5. **Expected API request and response:** `POST /appointments/{app_id}/cancel` returns `409` `{"detail":{"code":"INVALID_STATE","message":"This appointment cannot be cancelled from its current status."}}`.
6. **Independent database assertions:** `appointments.status` remains `CANCELLED`; `notifications` and `audit_logs` counts are **unchanged** (`+0` rows).
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if `409 INVALID_STATE` returns with zero new notification or audit rows; FAIL if duplicate notification/audit or `200` occurs.
9. **Known limitations:** Cross-tab stale UI requires manual DevTools fetch because `AppointmentCard` already disables/hides buttons on `CANCELLED` rows.

---

### Group D — Rescheduling

#### Case D1: Fixed doctor and exact `doctor_id` availability lookup
1. **Preconditions:** Signed in as Patient A on `/appointments` with an eligible appointment `app_id` assigned to `Doctor 1` (`doctor_id = d1`).
2. **Synthetic fixture requirements:** Patient A appointment on `fixture_date` at `09:00 AM` with `Doctor 1` (`availability={"days": "all"}`).
3. **Operator actions:** Click `Reschedule` on `app_id`. Inspect modal header/summary and form fields. Select `fixture_date` in `New Appointment Date`.
4. **Expected UI behavior:** Modal displays fixed `Dr. <name>` summary with **no** department or doctor selector. Selecting `New Appointment Date` shows `"Checking live doctor availability..."`, then `"Times shown in Asia/Kolkata"` and enables `Available Time Slot` dropdown listing canonical 30-minute slots (`09:00 AM`–`04:30 PM`), marking `(current slot)` disabled on `09:00 AM` and `— unavailable` disabled on any booked slots.
5. **Expected API request and response:** `GET /appointments/doctor/{d1}/availability?date_str={fixture_date}` returns `200` with `success: true`, `doctor_id: d1`, `timezone: "Asia/Kolkata"`, `is_working_day: true`, `slots`, `available_slots`, `unavailable_slots`.
6. **Independent database assertions:** No writes occur during availability check.
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if physician cannot be changed, exact `d1` is queried, and current/occupied slots are disabled in dropdown; FAIL if doctor can be reassigned or wrong `doctor_id` is queried.
9. **Known limitations:** None.

#### Case D2: Canonical rescheduling, preserved identity/doctor, `REQUESTED` status, slot transition, and effects
1. **Preconditions:** Patient A has a `CONFIRMED` (or `REQUESTED`) appointment `app_id` on `date_1` at `09:00 AM` with `Doctor 1`. Note pre-action `verify` counts.
2. **Synthetic fixture requirements:** `CONFIRMED` (ideal, proving reset to `REQUESTED`) or `REQUESTED` appointment `app_id` on `Doctor 1`, plus an open future canonical slot (e.g., `11:00 AM` on `date_2 = fixture_date + 1 weekday`).
3. **Operator actions:** Open `Reschedule` on `app_id`, select `date_2`, pick `11:00 AM`, click `Confirm reschedule`. Then open booking form or another reschedule check for `Doctor 1` on `date_1` and `date_2` to verify slot occupancy.
4. **Expected UI behavior:** Submitting shows `"Rescheduling..."` and disables button. On success: modal closes, green `role="status"` banner displays `"Appointment #{app_id} rescheduled to {date_2} at 11:00 AM (REQUESTED)."`, card preserves `#app_id` and `Doctor 1`, updates date/slot to `date_2` / `11:00 AM`, and displays status badge **`REQUESTED`** (even if previously `CONFIRMED`). Refreshing (`F5`) shows the exact same persisted state. Checking availability on `date_1` shows `09:00 AM` available again; checking `date_2` shows `11:00 AM` unavailable.
5. **Expected API request and response:**
   - `POST /appointments/{app_id}/reschedule` with exact JSON body `{"appointment_date":"YYYY-MM-DD","time_slot":"11:00 AM"}` (no `doctor_id`/`patient_id`/`department_id`).
   - Returns `200` `{"id": app_id, "doctor_id": d1, "appointment_date": "{date_2} 11:00", "time_slot": "11:00 AM", "status": "REQUESTED"}`.
   - Followed by `GET /appointments/my` (`200`) returning refreshed list with `status: "REQUESTED"`.
6. **Independent database assertions:** Read-only DB check confirms:
   - Row `app_id` retains `id == app_id`, `patient_id == patient_a`, `doctor_id == d1`, `appointment_date == {date_2} 11:00:00`, `time_slot == '11:00 AM'`, `status == 'REQUESTED'`.
   - Unique index `uq_appointments_active_doctor_start` now covers `(d1, {date_2} 11:00:00)` and frees `(d1, {date_1} 09:00:00)`.
   - `notifications` gained `+1` row for `doctor_user` (`title='Appointment Rescheduled'`).
   - `audit_logs` gained `+1` row for `patient_a` (`action='appointment_rescheduled'`, `details` containing `old_date`, `old_slot`, `new_date`, `new_slot`).
7. **Cleanup requirements:** Scoped cleanup at end of session.
8. **Explicit pass/fail criteria:** PASS if identity/doctor preserved, status resets to `REQUESTED`, old slot freed, new slot occupied, and `+1` notification + `+1` audit verified; FAIL if status stays `CONFIRMED`, wrong slot/timezone persists, or DB effects are missing.
9. **Known limitations:** Creating a `CONFIRMED` starting state without an extended fixture requires signing in as `doctor_user` in a separate step (or API call) to call `PUT /appointments/{app_id}/status` with `{"status":"CONFIRMED"}` before Patient A logs back in.

---

### Group E — Conflicts and invalid states

#### Case E1: Occupied-slot conflict (`409 SLOT_UNAVAILABLE`)
1. **Preconditions:** Patient A opens `Reschedule` on `app_id`, loads availability for `date_2` where `11:30 AM` is currently shown as available, and selects `11:30 AM` (do not submit yet).
2. **Synthetic fixture requirements:** Patient B books `(Doctor 1, date_2, 11:30 AM)` via API (`POST /appointments` with Patient B's token) before Patient A clicks `Confirm reschedule`.
3. **Operator actions:** After Patient B's booking commits, Patient A clicks `Confirm reschedule` for `11:30 AM`.
4. **Expected UI behavior:** Modal stays open, displays `"That time slot is no longer available. Select another available slot."`, clears the selected slot (`targetSlot = ''`), and automatically re-fetches `GET /appointments/doctor/{d1}/availability?date_str={date_2}` showing `11:30 AM — unavailable`. Original appointment `app_id` remains completely intact in `My Appointments`.
5. **Expected API request and response:** `POST /appointments/{app_id}/reschedule` returns `409` `{"detail":{"code":"SLOT_UNAVAILABLE",...}}`; followed by `GET /appointments/doctor/{d1}/availability` (`200`) with `11:30 AM` moved to `unavailable_slots`.
6. **Independent database assertions:** `app_id` retains its original `appointment_date`, `time_slot`, and `status`; Patient B's active booking owns `(d1, date_2 11:30)`. Zero new notifications/audits for Patient A's failed reschedule.
7. **Cleanup requirements:** Scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if `409 SLOT_UNAVAILABLE` keeps original appointment intact, clears slot, and refreshes availability; FAIL if UI shows success or retains stale available slot.
9. **Known limitations:** Requires an out-of-band Patient B booking call (e.g. separate curl/PowerShell script with Patient B's token) while Patient A's modal is open so the UI doesn't pre-disable the slot.

#### Case E2: Same-slot rescheduling (`409 UNCHANGED_SLOT`)
1. **Preconditions:** Patient A has `app_id` on `date_1` at `09:00 AM`.
2. **Synthetic fixture requirements:** Active Patient A appointment `app_id`.
3. **Operator actions:** (a) Open `Reschedule` on `app_id` and select `date_1`: verify `09:00 AM (current slot)` is disabled in `<select>`. (b) Issue a direct API probe using Patient A's token: `POST /appointments/{app_id}/reschedule` with `{"appointment_date": date_1, "time_slot": "09:00 AM"}`.
4. **Expected UI behavior:** UI prevents selecting the current slot (`disabled={!isAvailable}` where active appointment occupies that slot and label appends `(current slot)`).
5. **Expected API request and response:** Direct `POST` returns `409` `{"detail":{"code":"UNCHANGED_SLOT","message":"Select a different slot to reschedule."}}`.
6. **Independent database assertions:** `app_id` unchanged; zero extra notifications or audit logs.
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if UI disables current slot and API rejects same-slot reschedule with `409 UNCHANGED_SLOT` and zero side effects; FAIL if same-slot reschedule commits or adds notification/audit.
9. **Known limitations:** None.

#### Case E3: Unavailable doctor (`is_working_day: false` / `409 DOCTOR_UNAVAILABLE`)
1. **Preconditions:** Patient A has an active appointment with a doctor whose schedule excludes a target date (e.g., `Doctor 2` with `availability: {"days": ["Monday"]}` or inactive status).
2. **Synthetic fixture requirements:** **Requires extended fixture** (Section 5) providing `Doctor 2` with restricted working days (`{"days": ["Monday"]}`) or `status="Inactive"`, and an appointment for Patient A with `Doctor 2`.
3. **Operator actions:** (a) Open `Reschedule` on `Doctor 2`'s appointment and choose a non-working date (e.g. Tuesday). (b) Also verify direct `POST /appointments/{app_id}/reschedule` to that non-working date (or inactive doctor).
4. **Expected UI behavior:** `AppointmentDateSlotFields` displays `"Doctor not scheduled on this date"` in the disabled slot dropdown and `"The assigned doctor is not scheduled on this date. Choose another date."`; `Confirm reschedule` remains disabled. If `409 DOCTOR_UNAVAILABLE` returns from server (e.g. doctor deactivated mid-modal), UI displays `"The assigned doctor is unavailable on the selected date. Choose another date."`, clears slot, refreshes availability, and preserves original appointment.
5. **Expected API request and response:** (a) `GET /appointments/doctor/{d2}/availability?date_str=...` returns `200` with `is_working_day: false, available_slots: []`. (b) Forced `POST` returns `409` `{"detail":{"code":"DOCTOR_UNAVAILABLE",...}}`.
6. **Independent database assertions:** Original appointment intact; zero extra notifications/audits.
7. **Cleanup requirements:** Scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if non-working day disables submission and `409 DOCTOR_UNAVAILABLE` preserves original appointment; FAIL if patient can submit on non-working day or appointment mutates.
9. **Known limitations:** `qa010b_browser_fixture.py` currently seeds only one doctor with `availability={"days": "all"}`, so testing E3 live requires the proposed Doctor 2 fixture extension.

#### Case E4: Invalid date or slot (`400 INVALID_DATE` / `INVALID_SLOT` / `PAST_SLOT` and `422`)
1. **Preconditions:** Signed in as Patient A on `/appointments` with eligible `app_id`.
2. **Synthetic fixture requirements:** Active Patient A appointment `app_id`.
3. **Operator actions:** (a) Try picking a past date in `<input type="date">` (`minDate = hospital_date` prevents past selection in browser picker, or type a past date manually) and check `availability`. (b) Send negative API probes with Patient A's token to `POST /appointments/{app_id}/reschedule` for: invalid date `"2099-02-30"` (`400 INVALID_DATE`), non-canonical slot `"10:15 AM"` (`400 INVALID_SLOT`), past date `"2020-01-01"` (`400 PAST_SLOT`), and malformed JSON `{}` (`422`).
4. **Expected UI behavior:** Local validation prevents invalid dates and non-canonical slots before HTTP submission (`hospitalService.js` `assertStrictDateOnly`, `validateRescheduleSelection`). Any `400`/`422` response displays safe validation guidance, clears slot on `INVALID_SLOT`/`PAST_SLOT`, and leaves appointment intact.
5. **Expected API request and response:** `400` `detail.code` in `{INVALID_DATE, INVALID_SLOT, PAST_SLOT}` and `422` validation array for missing JSON fields.
6. **Independent database assertions:** Original appointment intact; zero extra notifications/audits.
7. **Cleanup requirements:** None mid-run.
8. **Explicit pass/fail criteria:** PASS if invalid date/slot is rejected cleanly without mutating DB; FAIL if noncanonical slot or past date commits.
9. **Known limitations:** None.

#### Case E5: Linked clinical encounter restrictions (`409 VISIT_WORKFLOW_REQUIRED`)
1. **Preconditions:** Patient A has an appointment `app_linked_id` linked to an `encounters` row (either pre-seeded via extended fixture or linked mid-session by Doctor user via `POST /encounters` while Patient A's `Cancel`/`Reschedule` modal is already open).
2. **Synthetic fixture requirements:** **Requires `encounters` support in fixture/cleanup** (Section 5) and a Doctor user (`doctor_user`) + active `Doctor 1`.
3. **Operator actions:** (a) Pre-linked: view `app_linked_id` in `My Appointments`. (b) Mid-session link: load `app_id` while unlinked, open `Cancel` or `Reschedule` modal, have Doctor create an encounter linked to `app_id` (`POST /encounters`), then Patient A clicks `Cancel appointment` or `Confirm reschedule`.
4. **Expected UI behavior:** (a) Pre-linked card disables/hides `Cancel` and `Reschedule` and shows `"Linked to a clinical visit. Manage changes through the visit workflow rather than self-service."`. (b) Mid-session link: submission returns `409 VISIT_WORKFLOW_REQUIRED`, refreshes `GET /appointments/my`, closes modal, disables buttons on card, and shows visit-workflow banner.
5. **Expected API request and response:** `POST /appointments/{app_id}/cancel` or `/reschedule` returns `409` `{"detail":{"code":"VISIT_WORKFLOW_REQUIRED",...}}`; followed by `GET /appointments/my` (`200`) returning `can_cancel: false, can_reschedule: false, eligibility_reason: "VISIT_WORKFLOW_REQUIRED"`.
6. **Independent database assertions:** `app_id` status/date/slot unchanged; `encounters.appointment_id == app_id` intact; zero new cancellation/reschedule notifications or audits.
7. **Cleanup requirements:** Extended fixture cleanup must delete `encounters` before `appointments` (or Doctor-created test encounter cleaned via extended `cleanup`).
8. **Explicit pass/fail criteria:** PASS if linked encounter blocks both cancel and reschedule pre-load and mid-session (`409 VISIT_WORKFLOW_REQUIRED`) and preserves appointment; FAIL if linked appointment is cancelled or rescheduled.
9. **Known limitations:** Cannot run with unmodified `qa010b_browser_fixture.py` because `encounters` is not yet in `ALLOWED_TABLES` / `cleanup_rows`.

#### Case E6: Missing appointment (`404 NOT_FOUND`) and `503 SCHEDULING_NOT_READY` awareness
1. **Preconditions:** Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Active Patient A appointment + non-existent appointment ID probe (e.g., `999999999`).
3. **Operator actions:** Issue `POST /appointments/999999999/cancel` and `POST /appointments/999999999/reschedule` with Patient A's token (or simulate stale missing row). (Note: `503 SCHEDULING_NOT_READY` cannot occur on the healthy `d3e4f5a6b7c8` disposable DB because `uq_appointments_active_doctor_start` is installed and verified by `require_slot_index`, and must NOT be induced by dropping indexes on the disposable cluster; it remains covered by offline unit/backend tests).
4. **Expected UI behavior:** `404 NOT_FOUND` maps to `"This appointment could not be found for your account."`, refreshes `GET /appointments/my`, and closes the active modal if row is absent.
5. **Expected API request and response:** `404` `{"detail":{"code":"NOT_FOUND","message":"Appointment not found."}}`.
6. **Independent database assertions:** Zero mutations.
7. **Cleanup requirements:** None.
8. **Explicit pass/fail criteria:** PASS if `404 NOT_FOUND` refreshes list cleanly and creates no DB rows; FAIL if `500` or unhandled error occurs.
9. **Known limitations:** `503 SCHEDULING_NOT_READY` is verified at unit level (`appointmentManagement.test.js:581-592`); never drop `uq_appointments_active_doctor_start` in the disposable DB during browser testing.

---

### Group F — Duplicate and stale requests

#### Case F1: Rapid repeated cancellation and rescheduling clicks
1. **Preconditions:** Signed in as Patient A on `/appointments` with eligible `app_id`. Throttle Network in DevTools to `Slow 3G` so the request stays in flight long enough to double-click.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** (a) Open `Cancel`, rapidly double-click `Cancel appointment`. (b) On another eligible appointment (or reschedule first before cancelling), open `Reschedule`, pick valid date/slot, rapidly double-click `Confirm reschedule`.
4. **Expected UI behavior:** Button disables synchronously on first click (`inFlightByAppointmentId[app_id]`), preventing a second submission.
5. **Expected API request and response:** Strictly **1** `POST /appointments/{app_id}/cancel` (or `/reschedule`) observed in Network tab; never 2 concurrent POSTs.
6. **Independent database assertions:** Exactly `+1` notification and `+1` audit log for the single committed mutation.
7. **Cleanup requirements:** Restore DevTools Network throttling to `No throttling` afterward; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if only 1 `POST` is transmitted on rapid double-click; FAIL if 2 `POST` requests fire.
9. **Known limitations:** None.

#### Case F2: Conflicting actions on the same appointment
1. **Preconditions:** Network throttled to `Slow 3G`; eligible `app_id` on `/appointments`.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** Open `Cancel` on `app_id`, click `Cancel appointment`, immediately click `Hide dialog` while request is pending, then try to click `Reschedule` or `Cancel` on `app_id`'s card.
4. **Expected UI behavior:** Both `Reschedule` and `Cancel` buttons on `app_id`'s card are disabled while `inFlightByAppointmentId[app_id]` is set; card renders cyan in-flight status banner (`"Cancellation request is in progress on the server. Do not refresh or close the browser before completion."`).
5. **Expected API request and response:** Only the initial `POST /appointments/{app_id}/cancel` runs; zero reschedule requests fire.
6. **Independent database assertions:** Only the cancellation commits.
7. **Cleanup requirements:** Restore Network throttling; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if conflicting button remains disabled and in-flight banner stays visible until completion; FAIL if user can open Reschedule while Cancel is in flight.
9. **Known limitations:** None.

#### Case F3: Modal closure while request is in flight
1. **Preconditions:** Network throttled to `Slow 3G`; eligible `app_id` on `/appointments`.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** Open `Reschedule` on `app_id`, pick valid date/slot, click `Confirm reschedule`, and immediately close modal via `Hide dialog`, `X`, backdrop click, or `Escape` before response returns. Wait for response to settle.
4. **Expected UI behavior:** Modal closes cleanly without aborting the in-flight `POST`; card displays in-flight status banner (`"Reschedule request is in progress on the server..."`) and locks controls; when the server `200` returns, card updates to `REQUESTED` at the new slot and green notice banner appears.
5. **Expected API request and response:** `POST /appointments/{app_id}/reschedule` completes `200`, followed by `GET /appointments/my` `200`.
6. **Independent database assertions:** Appointment updated once with `+1` notification and `+1` audit.
7. **Cleanup requirements:** Restore Network throttling; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if closing modal keeps in-flight lock active and completes cleanly; FAIL if closing modal unlocks duplicate submissions or drops the result.
9. **Known limitations:** None.

#### Case F4: Stale availability responses
1. **Preconditions:** Open `Reschedule` modal on an eligible appointment (`Doctor 1`). Network throttled to `Slow 3G` (or observe rapid switching).
2. **Synthetic fixture requirements:** Active `Doctor 1` with `availability={"days": "all"}`.
3. **Operator actions:** Select `date_1` in `New Appointment Date` and immediately (before `date_1` availability returns) change `New Appointment Date` to `date_2`. Optionally select a slot once `date_2` loads.
4. **Expected UI behavior:** Switching `date_1 -> date_2` immediately clears any previously selected slot (`targetSlot = ''`). Even if `date_1`'s response arrives after `date_2` (or out of order), `rescheduleAvailabilitySeq` discards `date_1`; dropdown displays only `date_2`'s slots (`availability.date === date_2`), and `targetSlot` is preserved if valid for `date_2`.
5. **Expected API request and response:** Two `GET /appointments/doctor/{d1}/availability` calls (`date_str=date_1`, `date_str=date_2`); UI binds strictly to `date_2`.
6. **Independent database assertions:** Zero writes.
7. **Cleanup requirements:** Restore Network throttling.
8. **Explicit pass/fail criteria:** PASS if slot clears on date change and late `date_1` response never overwrites `date_2` availability; FAIL if `date_1` slots appear while input shows `date_2`.
9. **Known limitations:** In local loopback tests without artificial delay on `date_1` only, `date_1` and `date_2` may resolve in order; out-of-order arrival is strictly proved by unit test (`appointmentManagement.test.js:430-446`).

#### Case F5: Stale appointment-list responses
1. **Preconditions:** Patient A on `/appointments` with eligible `app_id`.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** Click `Refresh` (`GET /appointments/my`) and immediately trigger `Cancel` (or `Reschedule`) on `app_id` while the earlier `Refresh` is still pending (or use unit-verified `mutationRevision` timing under DevTools throttling).
4. **Expected UI behavior:** After `Cancel` succeeds (`CANCELLED`), if the earlier `GET /appointments/my` resolves late with old `REQUESTED` data, UI does **not** revert `app_id` back to `REQUESTED`; final `loadAppointments()` triggered by `submitCancel` keeps `CANCELLED` authoritative.
5. **Expected API request and response:** `GET /appointments/my` (stale) -> `POST /appointments/{app_id}/cancel` (`200`) -> `GET /appointments/my` (fresh).
6. **Independent database assertions:** `app_id` is `CANCELLED` in DB.
7. **Cleanup requirements:** Restore Network throttling.
8. **Explicit pass/fail criteria:** PASS if committed mutation status is never reverted by an earlier `GET /appointments/my`; FAIL if card briefly or permanently reverts to `REQUESTED`.
9. **Known limitations:** Exact inverse-order arrival over local loopback is timing-dependent; unit test `appointmentManagement.test.js:676-737` provides deterministic proof of `mutationRevision`.

#### Case F6: Navigation away and return during an unresolved or in-flight operation
1. **Preconditions:** Patient A on `/appointments` with an in-flight mutation (`Slow 3G`) OR an `UNRESOLVED` outcome (from Group G).
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** While `app_id` is in-flight or `UNRESOLVED`, click `Overview` (`/dashboard`) in the Sidebar, verify `/dashboard` loads cleanly, then click `Appointments` (`/appointments`) in the Sidebar to return.
4. **Expected UI behavior:** Returning to `/appointments` preserves `inFlightByAppointmentId[app_id]` (if still pending) or `unresolvedByAppointmentId[app_id]` (warning panel `"Appointment update outcome uncertain"` + `Check appointment status` button + disabled `Cancel`/`Reschedule` buttons), even though `Appointments.jsx` remounts and calls `store.loadAppointments()`.
5. **Expected API request and response:** Returning to `/appointments` issues `GET /appointments/my` (`200`), while `AppointmentManagementProvider` keeps `unresolvedByAppointmentId[app_id]` intact in memory.
6. **Independent database assertions:** Zero duplicate mutations caused by navigation/remount.
7. **Cleanup requirements:** Restore Network throttling; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if SPA navigation away and back preserves both in-flight and unresolved blocks without resetting or retrying; FAIL if returning clears the unresolved block and unlocks mutation buttons.
9. **Known limitations:** Full browser reload (`F5`) or tab closure **will** clear in-memory `AppointmentManagementProvider` state (`Appointments.jsx:586`, `AppointmentCard.jsx:205`) until `BE-008` is implemented.

---

### Group G — Ambiguous mutation outcomes

> **Mandatory acknowledgments for all Group G cases:**
> - Direct appointment mutations (`POST /appointments/{id}/cancel` and `POST /appointments/{id}/reschedule`) **do not yet have durable idempotency keys or operation reconciliation endpoints**.
> - **`BE-008` remains outstanding (`NOT_STARTED`)**.
> - **Browser refresh (`F5`), tab closure, and account changes discard in-memory unresolved operation state.**
> - **Matching appointment state (`OBSERVED_MATCHING`) must NOT be treated as definitive proof that a particular request caused the mutation.**
> - **Simulated response loss (CDP `Fetch.failRequest` / `Fetch.fulfillRequest`) is NOT genuine transport interruption.**

#### Case G1: Controlled network response failure (simulated response loss after server commit)
1. **Preconditions:** Dedicated Chrome/Edge instance running with `--remote-debugging-address=127.0.0.1 --remote-debugging-port=9223 --user-data-dir=<OS-temp>` and single tab on `http://localhost:5173/appointments` signed in as Patient A. Adapted one-shot appointment response-loss CLI armed (separate implementation prerequisite; see Section 6). Capture pre-action `verify` snapshot.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id` (run **separate trials** for `cancel` and `reschedule`).
3. **Operator actions:** Arm one-shot response-loss interception (`Fetch.failRequest(Failed)` at `requestStage: 'Response'`). Trigger `Cancel` (Trial 1) or `Reschedule` (Trial 2) once. Wait for controller to fire and disarm (`Fetch.disable`). Inspect UI and Network tab **before** clicking `Check appointment status`.
4. **Expected UI behavior:** Modal closes; yellow/amber `role="alert"` banner and card panel display `"Appointment update outcome uncertain"` / `"Your appointment may already have been updated. Refresh its status before trying again."` plus `"Check appointment status"` button. Both `Cancel` and `Reschedule` buttons are **disabled**. **Zero automatic retries** occur. No `"Acknowledge & unlock actions"` button exists.
5. **Expected API request and response:** Exactly **1** `POST /appointments/{app_id}/cancel` (or `/reschedule`) reaches backend and commits `200`, then browser receives simulated `Failed` transport error; **0** automatic retry POSTs.
6. **Independent database assertions:** Before clicking `Check appointment status`, independent `verify` confirms the mutation already committed in PostgreSQL (`CANCELLED` or rescheduled `REQUESTED` + `+1` notification + `+1` audit). Record interception proof separately from server commit proof.
7. **Cleanup requirements:** Ensure CDP controller exited cleanly (`Fetch.disable`); scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if browser enters `UNRESOLVED`, blocks conflicting writes, sends 0 auto-retries, and independent DB proves single commit; FAIL if auto-retry fires or actions remain unlocked.
9. **Known limitations:** Simulated `Fetch.failRequest` at response stage is not genuine network/transport interruption.

#### Case G2: Timeout or malformed `200` response
1. **Preconditions:** Dedicated Chrome/Edge profile on `/appointments` as Patient A; adapted one-shot interceptor armed (for `TimedOut` via `Fetch.failRequest(TimedOut)` or malformed `200 {}` via `Fetch.fulfillRequest` after backend `200`).
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** (a) Trial with `TimedOut`; (b) Separate trial with malformed `200` body `{}` (missing `id`/`doctor_id`/`appointment_date`/`time_slot`/`status`).
4. **Expected UI behavior:** Both cases classify as `UNCERTAIN` (`classifyAppointmentMutationOutcome`), display the unresolved warning panel with `Check appointment status`, block conflicting actions, and send **zero automatic retries**.
5. **Expected API request and response:** Exactly 1 `POST` sent; 0 retries.
6. **Independent database assertions:** Independent `verify` inspects exact committed DB state without assuming rollback.
7. **Cleanup requirements:** Disarm CDP tool; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if both timeout and malformed `200` classify `UNCERTAIN` without auto-retry or false `"Cancelled"`/`"Rescheduled"` success banner; FAIL if `{}` is treated as success or retried.
9. **Known limitations:** Malformed `200` requires an explicit `Fetch.fulfillRequest` test mode in the future adapted controller (or unit test proof `appointmentManagement.test.js:627-634`).

#### Case G3: Server-side failure (`500`/`503`) after a potentially committed mutation
1. **Preconditions:** Dedicated Chrome/Edge profile on `/appointments` as Patient A; adapted one-shot interceptor armed to replace a committed `200` response with `500 {"detail":"Simulated post-commit failure"}` (or generic `503` without `SCHEDULING_NOT_READY`) via `Fetch.fulfillRequest`.
2. **Synthetic fixture requirements:** Eligible Patient A appointment `app_id`.
3. **Operator actions:** Submit `Cancel` or `Reschedule` once. Observe UI and Network tab.
4. **Expected UI behavior:** `classifyAppointmentMutationOutcome` treats `500` and non-config `503` as `UNCERTAIN` (`HTTP_500`/`HTTP_503`), displays unresolved warning + `Check appointment status`, locks conflicting actions, and does **not** claim rollback or auto-retry.
5. **Expected API request and response:** 1 `POST` sent; browser receives `500`/`503`; 0 retries.
6. **Independent database assertions:** Independent `verify` confirms the underlying commit occurred once (matching `INT-001A` post-commit ambiguity model).
7. **Cleanup requirements:** Disarm CDP tool; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if `500`/generic `503` enters `UNRESOLVED` without claiming rollback or retrying; FAIL if UI tells user `"nothing changed"` or unlocks actions.
9. **Known limitations:** Genuine server-side post-commit exception was already proven at backend level in `INT-001A` (`test_int001a_persisted.py`); browser-level verification uses simulated `500`/`503` response interception unless a backend test fault is used.

#### Case G4: Independent `GET /appointments/my` reconciliation outcomes (`OBSERVED_MATCHING`, `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`)
1. **Preconditions:** Patient A has an appointment in `UNRESOLVED` state from G1/G2/G3.
2. **Synthetic fixture requirements:**
   - **Matching cancel:** `UNRESOLVED` cancel where DB has `status='CANCELLED'`.
   - **Matching reschedule:** `UNRESOLVED` reschedule to `(date_2, 11:00 AM)` where DB has `(date_2, 11:00 AM, REQUESTED)`.
   - **Differing outcome:** `UNRESOLVED` cancel or reschedule where DB still has original state (e.g. induced via simulated pre-commit failure or DevTools request abort/500 before commit, OR Doctor changed status to `REJECTED` before check).
   - **Missing outcome:** `UNRESOLVED` row absent from `GET /appointments/my` (e.g. if removed/unlisted in test probe).
   - **Refresh failed:** `GET /appointments/my` temporarily blocked/offline when clicking `Check appointment status`.
3. **Operator actions:** Click `Check appointment status` (`GET /appointments/my`) in each sub-case.
4. **Expected UI behavior:**
   - **Refresh failed (`REFRESH_FAILED`):** Shows `"Status verification failed"`, keeps `Check appointment status` enabled, keeps conflicting controls **blocked**.
   - **Differing (`OBSERVED_DIFFERING`):** Shows `"Appointment update still unconfirmed"` with current server status/date/slot and explicit note that direct requests lack idempotency keys; keeps conflicting controls **blocked**; **no** unlock button exists.
   - **Missing (`MISSING`):** Renders orphan `role="alert"` banner `"Appointment #{id} — status verification needed"` with `Check appointment status` and **no** `Dismiss` button.
   - **Matching cancel (`CANCEL` + `OBSERVED_MATCHING`):** Shows `"Appointment status refreshed"` (`"currently shows this appointment as CANCELLED. Note: refreshing confirms only the current server status."`) without causal claim; backend flags are `false`; `Dismiss` button is permitted and removes only the info banner.
   - **Matching reschedule (`RESCHEDULE` + `OBSERVED_MATCHING`):** Shows `"Appointment status refreshed — actions still paused"` (`"Note: refreshing confirms only the current server state; conflicting actions remain paused in this session."`) without causal claim; **`Cancel` and `Reschedule` remain disabled** and **no `Dismiss` button** appears.
5. **Expected API request and response:** `Check appointment status` sends only `GET /appointments/my` (`200` or failed network); **zero** `POST` mutations occur.
6. **Independent database assertions:** `verify` confirms zero additional writes occurred during reconciliation.
7. **Cleanup requirements:** Restore any network block; scoped cleanup at end.
8. **Explicit pass/fail criteria:** PASS if every phase matches the exact conservative locking rules above without causal overclaiming or auto-retry; FAIL if differing/missing/refresh-failed/reschedule-matching unlocks conflicting writes.
9. **Known limitations:** `MISSING` and `OBSERVED_DIFFERING` with an unmutated DB row require either a pre-commit failure (not natural `200` response loss) or a separate Doctor status transition (`REJECTED`) between the uncertain request and `Check appointment status`.

---

### Group H — Accessibility and user experience

#### Case H1: Keyboard navigation, dialog focus management, Escape, and ARIA labels
1. **Preconditions:** Signed in as Patient A on `/appointments` with an eligible appointment.
2. **Synthetic fixture requirements:** Active Patient A appointment.
3. **Operator actions:** Navigate the page using `Tab` / `Shift+Tab`. Activate `Cancel` via `Enter`/`Space`, verify initial focus lands on `Keep appointment` (`keepButtonRef`), press `Escape` to close. Activate `Reschedule` via `Enter`/`Space`, verify initial focus lands on close `X` (`closeButtonRef`), tab through date input, slot select, `Keep current appointment`, `Confirm reschedule`, press `Escape` to close. Inspect DOM attributes in DevTools Elements panel.
4. **Expected UI behavior:** Modals carry `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`. Slot `<select>` carries `aria-describedby` pointing to `#...-slot-help`. `Escape` closes the open modal without sending a mutation. Visible focus rings appear on inputs/buttons.
5. **Expected API request and response:** Zero mutations on `Escape` close.
6. **Independent database assertions:** Zero writes.
7. **Cleanup requirements:** None.
8. **Explicit pass/fail criteria:** PASS if focus moves into modals, `Escape` dismisses without mutating, and all interactive controls have accessible labels and keyboard operability; FAIL if focus fails to move, `Escape` is ignored, or unlabeled buttons exist.
9. **Known limitations:** Neither `CancelAppointmentModal` nor `RescheduleAppointmentModal` implements a full `Tab` focus-trap loop (Tab can move outside the dialog into background page elements if tabbed past the last button); record this observation honestly if encountered during `INT-001B.2`.

#### Case H2: Loading, disabled states, safe error messages, responsive layout, and zero fabricated info
1. **Preconditions:** Signed in as Patient A on `/appointments`.
2. **Synthetic fixture requirements:** Patient A appointment(s), including one with optional `reason`/`notes` omitted (`null`) to check missing optional display fields.
3. **Operator actions:** (a) Test desktop viewport (`1280×800`) and mobile viewport (`375×812` in DevTools Device Toolbar). (b) Observe loading indicators (`Loading appointments...`, `Checking live doctor availability...`, `Submitting cancellation/reschedule request...`). (c) Inspect rendered cards and `sessionStorage`/`localStorage` in DevTools Application tab.
4. **Expected UI behavior:**
   - Desktop renders 3-column grid (`lg:grid-cols-3`); mobile stacks cleanly with no horizontal page overflow and scrollable modals (`overflow-y-auto`).
   - Missing optional fields do not render fabricated clinical metrics, fake reasons, or placeholder notes; missing `department_name` falls back safely to `'Department unavailable'`, missing `doctor_name` to `'Assigned Doctor'`.
   - Error banners never display raw Python tracebacks, SQL queries, or stack traces.
   - `sessionStorage` contains **zero** appointment keys; `localStorage` contains only existing auth `token` (never appointment payloads).
5. **Expected API request and response:** `GET /appointments/my` and `GET /appointments/doctor/{id}/availability` return real synthetic DB fields only.
6. **Independent database assertions:** Zero unowned rows.
7. **Cleanup requirements:** Close DevTools Device Toolbar; clear isolated browser profile at end.
8. **Explicit pass/fail criteria:** PASS if layout is responsive without clipping/overflow, loading/disabled states work, errors are sanitized, and zero clinical/appointment info is fabricated or stored in browser storage; FAIL on horizontal overflow, fabricated values, or leaked stack traces.
9. **Known limitations:** None.

---

## 4. Synthetic fixture requirements and reuse assessment

### Required synthetic fixtures for full INT-001B.2 coverage

| Fixture | Role / purpose | Required attributes |
|---|---|---|
| Patient A | Primary test patient | `role="patient"`, unique `@example.test` email, unique synthetic mobile, hashed password via `src.auth.get_password_hash` |
| Patient B | Foreign isolation + slot contention actor | `role="patient"`, distinct `@example.test` email, distinct synthetic mobile, hashed password |
| Doctor account | Clinician actor for Doctor 1 | `role="doctor"`, distinct `@example.test` email, hashed password |
| Department | Shared clinical department | Unique run-marker `name` and `code` |
| Active Doctor 1 | Primary booking/reschedule clinician | `user_id = doctor_user`, `department_id = department`, `status="Active"`, `availability={"days": "all"}` |
| Available future slots | Target dates for booking/reschedule | Future weekdays `>= 21` days ahead (`fixture_date`, `fixture_date + 1 weekday`), canonical `09:00 AM`–`04:30 PM` slots (`Asia/Kolkata`) |
| Patient-owned appointments | Listing, cancel, reschedule, eligibility | At least one `REQUESTED` and/or `CONFIRMED` appointment for Patient A, plus one terminal `CANCELLED` (or cancelled during C2) |
| Foreign-owned appointment + Occupied slot | Ownership isolation (A2) + `409 SLOT_UNAVAILABLE` (E1) | Active appointment for Patient B on Doctor 1 at a known slot on `fixture_date` |
| Unavailable / restricted Doctor 2 *(proposed extension)* | `is_working_day: false` / `409 DOCTOR_UNAVAILABLE` (E3) | Second doctor user + `Doctor` row with restricted `availability` (e.g. `{"days": ["Monday"]}` or `status="Inactive"`) + Patient A appointment |
| Linked encounter fixture *(proposed extension)* | `409 VISIT_WORKFLOW_REQUIRED` (B2, E5) | `encounters` row referencing a Patient A appointment (`appointment_id`), plus `ALLOWED_TABLES` & FK-ordered cleanup |

### Reuse assessment of `backend/scripts/qa010b_browser_fixture.py`

Inspected `backend/scripts/qa010b_browser_fixture.py` (473 lines) and `backend/tests/test_qa010b_browser_fixture.py` (366 lines):

1. **What can be reused safely without duplication:**
   - Exact-target environment gate (`require_execution_environment`: `HMS_DISPOSABLE_LAB_TESTS=1`, `PYTHON_DOTENV_DISABLED=1`, exact URL `postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test`, `SYSTEM_ID=7713911594975124980`, private `PGPASSFILE` outside repo with Windows ACL check, no inline passwords).
   - `guard_connection` (`verify_identity`, `verify_restricted_role`, `verify_schema_layout`, `verify_required_objects`, `verify_operation_objects`).
   - Protected ID-only manifest (`qa010b-<run_id>.json` in `HMS_QA010B_APPROVED_ARTIFACT_DIR`), `NOWAIT` table locking, strict ownership verification (`owned_snapshot`), and FK-ordered cleanup (`cleanup_rows`) followed by independent `require_empty_rows(read_only_snapshot(...))`.
   - Existing `provision_rows` already creates **Patient A**, **Patient B**, **Doctor User**, **Department**, and **Active Doctor 1** (`availability={"days": "all"}`).

2. **Identified gaps for INT-001B.2 (why an unmodified run covers most but not all cases):**
   - **Gap 1 — `encounters` rejected by `owned_snapshot` and omitted from `cleanup_rows`:** `ALLOWED_TABLES` (lines 34–39) does not include `"encounters"`. Any linked encounter row causes `owned_snapshot` (`line 289`) to raise `IntegrationSafetyError("Unrelated application table contains rows")`, and `cleanup_rows` (`lines 394–400`) does not delete `encounters` before `appointments`.
   - **Gap 2 — No pre-seeded appointments or restricted Doctor 2:** `provision_rows` does not seed pre-existing appointments (e.g., `CONFIRMED`, `CANCELLED`, foreign-owned occupied slot, linked appointment) or a second restricted/inactive doctor (`E3`).
     - *Workaround without changing the script (for cases other than E3/E5):* Patient A can book via UI (`POST /appointments`), Patient B can book via API (`POST /appointments`), and `doctor_user` can confirm an appointment via `PUT /appointments/{id}/status` — all within `ALLOWED_TABLES` (`appointments`, `notifications`, `audit_logs`, `users`, `doctors`, `departments`). However, `E3` (`DOCTOR_UNAVAILABLE`) and `E5` (`VISIT_WORKFLOW_REQUIRED` with `encounters`) cannot pass `qa010b_browser_fixture.py verify/cleanup` without the minimal extension below.
   - **Gap 3 — `notifications` and `audit_logs` details not printed by `verify`:** `owned_snapshot` (`lines 366–381`) prints redacted `records` for `appointments`, `clinical_chat_operations`, and `clinical_messages`, whereas `notifications` and `audit_logs` appear only in `counts` and `ids`. Confirming exact notification titles (`Appointment Cancelled`, `Appointment Rescheduled`) and audit actions (`appointment_cancelled`, `appointment_rescheduled`) independently requires extending `verify` redacted output (never printing clinical bodies or secrets).

3. **Smallest proposed extension (separate authorized tooling assignment — DO NOT implement in INT-001B.1):**
   - Extend `qa010b_browser_fixture.py` (or add a narrow `--profile appointments` option preserving default `qa010b` behavior and manifest v1 compatibility) with:
     1. Add `"encounters"` to `ALLOWED_TABLES`, validate `encounters.patient_id in patients`, `encounters.doctor_id == ids["doctor"]`, `encounters.appointment_id in appointment_ids`, and delete `"encounters"` **before** `"appointments"` in `cleanup_rows` (plus any encounter child tables only if needed, otherwise keep child tables disallowed).
     2. Optional appointment-profile seeding (under explicit opt-in): second synthetic `doctor_2_user` + `doctor_2` (`availability={"days": ["Monday"]}` or `status="Inactive"`), Patient A `CONFIRMED` + linked-encounter `REQUESTED` appointments, and Patient B occupied-slot appointment on `fixture_date`. Keep all IDs deterministic from `run_id` and strict ownership-validated before `cleanup`.
     3. Add redacted `notifications` (`id`, `user_id`, `type`, `title`) and `audit_logs` (`id`, `user_id`, `action`, `details.appointment_id`) summaries to `owned_snapshot()["records"]`, and unit-test every new guard/cleanup path in `test_qa010b_browser_fixture.py`.

---

## 5. Disposable database safety gates

Future live execution (`INT-001B.2`) **must** use only the approved disposable cluster:

- **Host / Port:** `127.0.0.1:15432`
- **Database:** `medinexus_lab_disposable_test`
- **System identifier:** `7713911594975124980`
- **Data directory:** `D:/MediNexus-TestDB/db002/pgdata`
- **Expected Alembic revision:** `d3e4f5a6b7c8`
- **Expected schema:** `104` application tables (`105` total including `alembic_version`), `1,081` columns, **zero initial application rows**, `ck_appointments_active_canonical_slot` and `uq_appointments_active_doctor_start` intact.
- **Roles and separate protected passfiles:**
  - Restricted application/fixture role: `medinexus_db002_test` (use dedicated test-role passfile, e.g. `D:/MediNexus-TestDB/db002-private/medinexus_db002_test.pgpass.conf`, via interactive `Read-Host` without printing or inspecting contents).
  - Administrative verification role: `medinexus_db002_admin` (use combined/admin passfile via interactive `Read-Host` for `scripts/db003_verify.py installed medinexus_db002_admin` before fixtures and after cleanup).
- **Unrelated service isolation:** The unrelated PostgreSQL service (`postgresql-x64-18` on `0.0.0.0:5432`) **must remain untouched**. Never connect to port `5432` or `55432`.

### Mandatory database gate sequence
1. Offline `pg_ctl status` (`no server running`) and `pg_controldata` (`7713911594975124980`, `shut down`), plus `netstat` confirming `15432/8000/5173` free.
2. Start only `$dbData` on `127.0.0.1:15432`.
3. Run `scripts/db003_verify.py installed medinexus_db002_admin` (admin passfile) and `scripts/db003_verify.py installed medinexus_db002_test` (test-role passfile); both must pass with `d3e4f5a6b7c8`, `104` tables, `1,081` columns, **zero rows**, and intact guards.
4. Provision protected synthetic fixtures under `medinexus_db002_test` with manifest outside Git; run `verify` immediately to establish pre-test baseline.
5. Execute browser batches, running read-only `verify` between batches for independent row/effect assertions.
6. Stop Vite and FastAPI before cleanup.
7. Run `verify`, then `cleanup` (`HMS_QA010B_CLEANUP=1`), confirming **zero remaining application rows** across all `104` tables.
8. Rerun both `db003_verify.py installed` roles (`medinexus_db002_admin` and `medinexus_db002_test`); verify zero active/idle test-role sessions.
9. Fast-stop only `$dbData` (`pg_ctl -m fast -w stop`), confirm `shut down` state, unchanged offline ID `7713911594975124980`, and free port `15432`.

---

## 6. Controlled response-loss verification tooling (INT-001B.1B)

Reviewed `frontend/test_tools/qa010a2_response_loss.js` (229 lines), `qa010a2_cli.js` (15 lines), and `qa010a2_response_loss.test.js` (188 lines). Those clinical-chat tools remain untouched because they hardcode `/patient/chat` / `/dashboard`, `/clinical-chat/...` paths, and `Idempotency-Key` / `Idempotency-Replayed` / `Cache-Control: no-store` headers that do not exist on `BE-002` direct appointment routes (`BE-008` remains `NOT_STARTED`).

### Implemented standalone appointment controller (`UNIT_VERIFIED` offline)

- **Files (strictly outside `frontend/src/` and excluded from `frontend/dist`):**
  - `frontend/test_tools/int001b_appointment_response_loss.js`
  - `frontend/test_tools/int001b_appointment_response_loss_cli.js`
  - `frontend/test_tools/int001b_appointment_response_loss.test.js`
- **Explicit operator authorization & allowlists:**
  - Starts `disarmed`; requires `--arm` and `--authorize-synthetic-test`, exact `--operation <cancel|reschedule>`, positive safe integer `--appointment-id` (no wildcards), explicit `--fault`, approved local `--frontend-origin http://localhost:5173`, `--backend-origin http://127.0.0.1:8000`, loopback `--cdp-endpoint http://127.0.0.1:9223`, and bounded `--timeout-ms` (`1000`–`300000`, default `120000`).
  - Does **not** prove database ownership by itself; operators must obtain and verify the synthetic appointment ID from the protected `qa010b-<run_id>.json` manifest and `qa010b_browser_fixture.py verify --profile appointments` **before** arming.
- **Exact request & response-stage matching:**
  - `selectLocalTab` requires **exactly one** `type: 'page'` tab at `http://localhost:5173/appointments` with a loopback `ws://127.0.0.1:9223/devtools/page/...` socket.
  - `requestPattern` subscribes at `requestStage: 'Response'` for `http://127.0.0.1:8000/appointments/{appointment_id}/{cancel|reschedule}`.
  - `responseMatches` requires `POST`, exact backend origin with no query/hash, exact path, `Number.isInteger(responseStatusCode) && responseStatusCode === 200`, and no `responseErrorReason` (rejecting request-stage events, `OPTIONS`, `GET`, login, clinical chat, and foreign appointment IDs). Never relies on `Idempotency-Key` or inspects `Authorization` / `Cookie` / `postData`.
- **Supported controlled fault modes (one-shot after matching `200`):**
  - `response_loss` — `Fetch.failRequest({ requestId, errorReason: 'Failed' })` (simulated response delivery failure).
  - `timeout` — `Fetch.failRequest({ requestId, errorReason: 'TimedOut' })` (simulated timeout-style delivery failure; does not reproduce an Axios timeout or genuine network drop).
  - `malformed_200` — `Fetch.fulfillRequest` with status `200`, CORS headers (`Access-Control-Allow-Origin: http://localhost:5173`, `Access-Control-Allow-Credentials: true`), and `{}` body (simulated malformed-for-contract response).
  - `server_500` — `Fetch.fulfillRequest` with status `500`, CORS headers, and `{"detail":"Simulated post-success server error."}`.
  - `server_503` — `Fetch.fulfillRequest` with status `503`, CORS headers, and `{"detail":"Simulated post-success upstream unavailable."}` (without `SCHEDULING_NOT_READY`, so frontend treats it as `UNCERTAIN`).
- **Bounded lifecycle deadline, abort/cleanup policy, and one-shot safety:**
  - **Shared overall active deadline (`config.timeoutMs` + `2000 ms` cleanup grace):** A single active deadline (`startTime + config.timeoutMs`) starts at `run()` invocation and bounds DevTools target discovery (`fetchFn` + `response.json()` via `AbortController` and `raceWithDeadlineAndAbort`), WebSocket handshake (`openBoundedSocket` handling `open`, `error`, `close`, abort, timeout, and late open/resolution closure), `Fetch.enable` (capped at `min(5000 ms, remaining)`), armed waiting, and fault command execution (`Fetch.failRequest` / `Fetch.fulfillRequest`). Teardown establishes one absolute `cleanupDeadlineAt = nowFn() + 2000 ms` budget (`HANDLER_DRAIN_GRACE_MS = 250 ms` drain included inside that `2000 ms`, never added on top); every sequential `Fetch.continueRequest` in `releasePausedRequests` and final `Fetch.disable` recomputes `cleanupDeadlineAt - nowFn()` immediately before starting, stops starting further awaited commands once remaining budget reaches `0`, retains unconfirmed `pausedRequestIds`, and performs synchronous `session.dispose()` and `abandonConnectingSocket(socket)`, capping maximum cleanup time at `2000 ms` and total execution time at `config.timeoutMs + 2000 ms`.
  - **Late connecting-socket disposal:** If `openBoundedSocket` times out, aborts, or errors while connecting (`socket.readyState !== 3` and `socket.closed !== true`), `abandonConnectingSocket` attempts `safeCloseSocket(socket)` and, if initial `close()` throws or leaves the socket non-closed, retains minimal late-disposal listeners (`open`, `error`, `close`, holding no controller or timer state) until a terminal close state is reached, calling `safeCloseSocket` if `'open'` or `'error'` arrives later. *Residual limitation:* Under WebSocket transport semantics, closing a connecting socket is not guaranteed to succeed immediately, listener detachment does not by itself prove underlying OS socket teardown, and if a connecting socket neither closes nor emits a subsequent `'open'`/`'error'`/`'close'` event (or the host exits), an abandoned connection could outlive bounded controller teardown.
  - **One-shot & concurrency:** Claims `this.state = 'failing'` and `this.faultAttempted = true` synchronously before awaiting CDP fault delivery so concurrent or subsequent matching CDP events continue via `Fetch.continueRequest` and `reset()`/`arm()` cannot re-arm a controller after any fault attempt. Failed or timed-out CDP fault commands never report `matchResult: 'matched'`.
  - **Truthful teardown (`disarmResult`):** Prints redacted JSON metadata (`simulated: true`, `operation`, `appointmentId`, `faultMode`, `matchResult`, `interceptionCount`, `disarmResult`, `errorClassification`) and closes only its owned WebSocket without terminating external browser processes. Reports `not_armed` if canceled/failed before `Fetch.enable` was sent, `disarmed_and_disabled` only when all tracked paused requests were confirmed released and `Fetch.disable` succeeded, and explicit uncertainty states (`cleanup_uncertain_release_failed`, `cleanup_uncertain_disable_failed`, `cleanup_uncertain_socket_closed`) whenever cleanup fails, times out, exhausts the `2000 ms` budget, or loses the socket.
  - **Residual connection-loss limitation:** Actual Chrome behavior after unexpected CDP disconnection remains unverified. If the connection is lost while a request is paused, the operator must treat response delivery and interception cleanup as uncertain, inspect the dedicated browser state, and independently verify the synthetic database outcome. Do not automatically retry the appointment mutation.
- **Explicit truth boundary:** Simulated response-stage failure, malformed `200`, and simulated `500`/`503` are **not** genuine transport interruptions or backend-generated failures, and actual CDP interception and Chrome disconnect behavior remain **NOT_VERIFIED** until `INT-001B.2`.

---

## 7. Resource-conscious execution plan (8 GB RAM Windows laptop)

### Observed local environment (2026-12-06 offline check)

- **Available RAM during preparation:** `1,272 MiB` (`1.24 GiB`) via `(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue`.
- **D:\ free disk space:** `132.30 GiB` (`142,053,711,872` bytes).
- **Available tools (no installs required):**
  - Chrome: `C:\Program Files\Google\Chrome\Application\chrome.exe`
  - Edge: `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
  - Node: `v24.16.0`; `npm.cmd`: `11.13.0` (`npm.cmd` required under Windows PowerShell execution policy)
  - Vite binary: `frontend\node_modules\.bin\vite.cmd`
  - Python venv: `backend\venv\Scripts\python.exe` (`Python 3.11.0`)
  - Playwright / Selenium: **Not installed** (do not install; use manual Chrome/Edge + DevTools + Node CDP tool).
- **Port & PostgreSQL state:** Only `0.0.0.0:5432` (unrelated PostgreSQL service PID `10044`) listening among `15432|5432|55432|8000|5173|5174|9223`. Offline `pg_ctl` reports `no server running`; `pg_controldata` confirms `7713911594975124980` and `shut down`.

### Memory gates and safe stop conditions

- **Established minimum database gates (PRESERVED, NEVER LOWERED):**
  - **>= 1,024 MiB (1 GiB)** available RAM before starting disposable PostgreSQL.
  - **>= 512 MiB** available RAM after PostgreSQL startup.
- **Proposed browser-stack memory gates (PROPOSED / UNVERIFIED thresholds, not established product requirements):**
  - **Gate 0 (Pre-stack floor, before PostgreSQL start):** **>= 2,048 MiB (2.0 GiB)** available RAM (consistent with `QA-010A` planning floor). *Note: Current idle reading `1,272 MiB` with IDE/agent running is below `2,048 MiB`; close IDE/agent/background browsers before running the standalone operator session.*
  - **Gate 1 (After PostgreSQL 15432 start):** **>= 1,792 MiB** available RAM (and strictly `>= 512 MiB` DB minimum).
  - **Gate 2 (After FastAPI 8000 single-worker start):** **>= 1,400 MiB** available RAM.
  - **Gate 3 (After Vite 5173 dev server start):** **>= 1,100 MiB** available RAM.
  - **Gate 4 (After opening 1 Chrome/Edge window, 1 tab + DevTools):** **>= 512 MiB** available RAM.
- **Safe stop & batch-splitting rule:** If available RAM falls below any gate, stop immediately before starting the next process and close operator-selected background apps. **Do not lower thresholds.** If full-stack RAM stays tight (`< 2,048 MiB` even after closing background apps), **defer live execution** or split compatible cases into smaller standalone sessions (e.g., **Batch 1**: A1–A4, B1–B4, C1–C3; **Batch 2**: D1–D2, E1–E6, F1–F6; **Batch 3**: G1–G4, H1–H2, stopping Vite/Chrome between batches or cleaning up cleanly after each session). Never run `vite build`, `pytest`, or Docker concurrently with the live browser stack.
- **SQLAlchemy connection headroom note:** `backend/src/database.py:30` sets `pool_size=10, max_overflow=20`, while disposable PostgreSQL `max_connections` is `15`. Running `--workers 1` with **one browser tab** keeps active API DB connections low (typically 1–3), leaving connections for `qa010b_browser_fixture.py verify`. Never open multiple concurrent browser tabs or `--reload`/multi-worker Uvicorn.

---

## 8. Future standalone operator startup, execution, and shutdown commands

> **Do not run these commands during INT-001B.1.** All commands below require separate `INT-001B.2` authorization and satisfied memory/tool prerequisites. Use three separate foreground PowerShell consoles (`Console DB`, `Console API`, `Console UI`), plus one temporary `Console CDP` only during Group G trials.

### Step 1: Offline preflight & start disposable PostgreSQL (`Console DB`)

```powershell
$intBin = 'C:\Program Files\PostgreSQL\18\bin'
$intData = 'D:\MediNexus-TestDB\db002\pgdata'
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
[System.IO.DriveInfo]::GetDrives() | Where-Object Name -eq 'D:\' | Select-Object Name,AvailableFreeSpace
& (Join-Path $intBin 'pg_ctl.exe') -D $intData status
& (Join-Path $intBin 'pg_controldata.exe') -D $intData | Select-String 'Database system identifier|Database cluster state'
netstat -ano -p tcp | Select-String ':(15432|5432|55432|8000|5173|5174|9223)\s'
```

Require `>= 2048` MiB RAM (proposed browser-stack gate; strictly `>= 1024` MiB DB gate), `no server running`, `7713911594975124980`, `shut down`, and only `5432` listening. Start only `$intData` and recheck RAM:

```powershell
& (Join-Path $intBin 'pg_ctl.exe') -D $intData -l 'D:\MediNexus-TestDB\db002\logs\int001b2.log' -o '-h 127.0.0.1 -p 15432' -w start
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
```

### Step 2: Independent admin & test-role preflight (`Console DB`)

Use separate protected passfiles by role (never print passfile contents):

```powershell
Set-Location D:\PROJECTS\MediNexus\backend
$env:PYTHON_DOTENV_DISABLED = '1'
Remove-Item Env:HMS_DATABASE_URL,Env:DATABASE_URL,Env:PGPASSWORD,Env:PGSERVICE,Env:PGOPTIONS -ErrorAction SilentlyContinue
$env:PGPASSFILE = Read-Host 'Protected combined/admin passfile path'
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_admin
$env:PGPASSFILE = Read-Host 'Protected dedicated test-role passfile path'
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_test
```

Require `revision: d3e4f5a6b7c8`, `tables: 104`, `columns: 1081`, `rows: 0`, and intact guards for both roles.

### Step 3: Synthetic fixture provision & baseline snapshot (`Console DB`)

Use the `INT-001B.1A` `--profile appointments` profile and independently verify fixture ownership before browser work:

```powershell
$qaArtifacts = Read-Host 'Approved protected artifact directory outside Git'
$env:HMS_QA010B_APPROVED_ARTIFACT_DIR = $qaArtifacts
$env:SECRET_KEY = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:HMS_DISPOSABLE_LAB_TESTS = '1'
$env:HMS_DISPOSABLE_LAB_APPROVED_DATABASE = 'medinexus_lab_disposable_test'
$env:HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY = 'D:/MediNexus-TestDB/db002/pgdata'
$env:HMS_DISPOSABLE_LAB_APPROVED_ROLE = 'medinexus_db002_test'
$env:HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID = '7713911594975124980'
$env:HMS_DISPOSABLE_LAB_DATABASE_URL = 'postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test'
$env:HMS_DISPOSABLE_LAB_UPLOAD_ROOT = Join-Path $env:TEMP ('medinexus-db002-uploads-' + [guid]::NewGuid().ToString('N'))
$env:HMS_QA010B_OPT_IN = '1'
$env:HMS_QA010B_PROVISION = '1'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py provision --profile appointments --artifact-dir $qaArtifacts
Remove-Item Env:HMS_QA010B_PROVISION
$qaRunId = Read-Host 'Run ID printed by fixture tool'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId --verify-field appointments --verify-field encounters --verify-field notifications --verify-field audit_logs
```

From the protected manifest (`$qaArtifacts\qa010b-$qaRunId.json`, `ids`) and the independent `verify` output above, confirm Patient A owns `cancel_app`, `reschedule_app`, and `confirmed_app` before arming any Group G trial.

### Step 4: Start single-worker FastAPI (`Console API`)

Open a fresh PowerShell console, check RAM (`>= 1792` MiB), then set process-scoped isolated variables:

```powershell
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
Set-Location D:\PROJECTS\MediNexus\backend
$env:PGPASSFILE = Read-Host 'Protected dedicated test-role passfile path'
$env:PYTHON_DOTENV_DISABLED = '1'
Remove-Item Env:DATABASE_URL,Env:HMS_FRESH_DATABASE_URL,Env:HMS_DISPOSABLE_LAB_DATABASE_URL,Env:PGPASSWORD,Env:PGSERVICE,Env:PGOPTIONS -ErrorAction SilentlyContinue
Remove-Item Env:GEMINI_API_KEY,Env:OPENAI_API_KEY,Env:SMTP_PASSWORD,Env:SMTP_EMAIL -ErrorAction SilentlyContinue
$env:HMS_DATABASE_URL = 'postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test'
$env:SECRET_KEY = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:HMS_CHAT_HMAC_ACTIVE_VERSION = '1'
$env:HMS_CHAT_HMAC_KEYS_JSON = @{ '1' = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48)) } | ConvertTo-Json -Compress
$env:HMS_HOSPITAL_TIMEZONE = 'Asia/Kolkata'
$env:HMS_SEED_DEFAULTS = 'false'
$env:LLM_PROVIDER = 'offline'
$env:ANONYMIZED_TELEMETRY = 'False'
$env:CORS_ALLOW_ORIGINS = 'http://localhost:5173'
$env:HMS_UPLOAD_ROOT = Join-Path $env:TEMP ('medinexus-int001b-uploads-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:HMS_UPLOAD_ROOT -Force | Out-Null
.\venv\Scripts\python.exe -m uvicorn src.api:app --host 127.0.0.1 --port 8000 --workers 1
```

Confirm startup schema check passes and `Application startup complete`. Recheck RAM (`>= 1400` MiB).

### Step 5: Start Vite dev server (`Console UI`)

Open a fresh PowerShell console, check RAM (`>= 1400` MiB), then run:

```powershell
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
Set-Location D:\PROJECTS\MediNexus
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
npm.cmd --prefix frontend run dev -- --host localhost --port 5173 --strictPort
```

Recheck RAM (`>= 1100` MiB).

### Step 6: Launch single isolated browser session

Launch one dedicated Chrome (or Edge) profile in OS temp, never an existing signed-in profile:

```powershell
$browserProfile = Join-Path $env:TEMP ('medinexus-int001b-chrome-' + [guid]::NewGuid().ToString('N'))
# Standard cases (Groups A-F, H):
Start-Process 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList "--user-data-dir=$browserProfile","--no-first-run","--no-default-browser-check","http://localhost:5173/patient/login"
# Group G controlled CDP interception cases (add loopback DevTools flags):
# Start-Process 'C:\Program Files\Google\Chrome\Application\chrome.exe' -ArgumentList "--remote-debugging-address=127.0.0.1","--remote-debugging-port=9223","--user-data-dir=$browserProfile","--no-first-run","--no-default-browser-check","http://localhost:5173/patient/login"
```

Recheck RAM (`>= 512` MiB). Open DevTools (`Preserve log` in Network, inspect Application storage without exporting tokens). Run independent `verify` from `Console DB` after each batch/trial.

### Step 6B: Group G controlled response-loss and reconciliation procedure (`Console CDP` + `Console DB`)

1. Ensure the dedicated Chrome profile was launched with `--remote-debugging-address=127.0.0.1 --remote-debugging-port=9223` and **only one tab** open at `http://localhost:5173/appointments` signed in as synthetic Patient A.
2. Obtain the target Patient A synthetic appointment ID (`$targetAppId`, e.g. `cancel_app`, `reschedule_app`, or `confirmed_app`) from the verified `verify --profile appointments` output in Step 3.
3. In a separate foreground `Console CDP` under `D:\PROJECTS\MediNexus\frontend`, arm **one** trial and wait for `{"status":"armed",...}`:

```powershell
Set-Location D:\PROJECTS\MediNexus\frontend
$targetAppId = Read-Host 'Verified synthetic appointment ID owned by Patient A'

# Trial A (Case G1) — simulated response delivery failure (run cancel or reschedule in separate trials):
node test_tools/int001b_appointment_response_loss_cli.js --arm --authorize-synthetic-test --operation cancel --appointment-id $targetAppId --fault response_loss --frontend-origin http://localhost:5173 --backend-origin http://127.0.0.1:8000 --cdp-endpoint http://127.0.0.1:9223 --timeout-ms 120000

# Trial B (Case G2) — simulated timeout-style delivery failure:
# node test_tools/int001b_appointment_response_loss_cli.js --arm --authorize-synthetic-test --operation reschedule --appointment-id $targetAppId --fault timeout --frontend-origin http://localhost:5173 --backend-origin http://127.0.0.1:8000 --cdp-endpoint http://127.0.0.1:9223 --timeout-ms 120000

# Trial C (Case G2) — simulated malformed HTTP 200 ({}) response:
# node test_tools/int001b_appointment_response_loss_cli.js --arm --authorize-synthetic-test --operation cancel --appointment-id $targetAppId --fault malformed_200 --frontend-origin http://localhost:5173 --backend-origin http://127.0.0.1:8000 --cdp-endpoint http://127.0.0.1:9223 --timeout-ms 120000

# Trial D (Case G3) — simulated post-success HTTP 500 or 503 response:
# node test_tools/int001b_appointment_response_loss_cli.js --arm --authorize-synthetic-test --operation reschedule --appointment-id $targetAppId --fault server_500 --frontend-origin http://localhost:5173 --backend-origin http://127.0.0.1:8000 --cdp-endpoint http://127.0.0.1:9223 --timeout-ms 120000
# node test_tools/int001b_appointment_response_loss_cli.js --arm --authorize-synthetic-test --operation cancel --appointment-id $targetAppId --fault server_503 --frontend-origin http://localhost:5173 --backend-origin http://127.0.0.1:8000 --cdp-endpoint http://127.0.0.1:9223 --timeout-ms 120000
```

4. Trigger the intended mutation **once** in the browser (use `Ctrl+C` in `Console CDP` to disarm cleanly within the bounded `2000 ms` cleanup grace if aborting before submission). Confirm the CLI prints `matchResult: "matched"`, `interceptionCount: 1`, `disarmResult: "disarmed_and_disabled"`, and exits. If the CLI instead reports `cleanup_uncertain_*` or loses the CDP connection while paused, inspect the dedicated browser state, run independent DB `verify`, and do not automatically retry the appointment mutation.
5. Verify the frontend enters `UNRESOLVED` without automatic retry and locks `Cancel`/`Reschedule` buttons; verify SPA navigation (`/appointments` -> `/dashboard` -> `/appointments`) preserves the unresolved lock, while confirming reload/tab-closure/account-switch behavior separately as specified in F6/G4.
6. **Before** clicking `Check appointment status`, run independent DB verification from `Console DB`:

```powershell
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId --verify-field appointments --verify-field encounters --verify-field notifications --verify-field audit_logs
```

Confirm actual persisted DB appointment status/date/slot and `+1` notification/`+1` audit entry (distinguishing real persisted state from the simulated browser fault).
7. Click `Check appointment status` in the UI (`GET /appointments/my`). Verify:
   - Matching cancellation (`CANCEL OBSERVED_MATCHING`) shows refreshed `CANCELLED` state without claiming causal proof and allows dismissing only when `!can_cancel && !can_reschedule`.
   - Matching reschedule (`RESCHEDULE OBSERVED_MATCHING`) shows refreshed `REQUESTED` slot without claiming causal proof and **keeps conflicting actions paused** in-session.
   - Differing, missing, or failed refresh keeps conflicting controls blocked with zero automatic retries.
8. Close Chrome/Edge when finished and delete `$browserProfile` (and `$env:HMS_UPLOAD_ROOT`).

### Step 7: Reverse-order shutdown, cleanup, and independent verification

1. Close Chrome/Edge browser window and delete `$browserProfile` (and `$env:HMS_UPLOAD_ROOT` temp dir).
2. Stop Vite (`Ctrl+C` in `Console UI`); verify port `5173` listener is gone.
3. Stop Uvicorn (`Ctrl+C` in `Console API`); verify port `8000` listener is gone.
4. Keep disposable PostgreSQL (`15432`) running for scoped cleanup (`Console DB`):

```powershell
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId --verify-field appointments --verify-field encounters --verify-field notifications --verify-field audit_logs
$env:HMS_QA010B_CLEANUP = '1'
.\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py cleanup --profile appointments --artifact-dir $qaArtifacts --run-id $qaRunId
Remove-Item Env:HMS_QA010B_CLEANUP
```

5. Rerun independent installed verification for **both** roles (`medinexus_db002_test` with test passfile, then switch `$env:PGPASSFILE` to combined/admin passfile for `medinexus_db002_admin`), verifying `rows: 0`, `revision: d3e4f5a6b7c8`, `tables: 104`, `columns: 1081`, and zero active/idle test-role sessions:

```powershell
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_test
$env:PGPASSFILE = Read-Host 'Protected combined/admin passfile path'
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_admin
```

6. Fast-stop **only** `$intData`, verify shutdown, unchanged offline system ID, and free ports (`5432` untouched):

```powershell
& (Join-Path $intBin 'pg_ctl.exe') -D $intData -m fast -w stop
& (Join-Path $intBin 'pg_ctl.exe') -D $intData status
& (Join-Path $intBin 'pg_controldata.exe') -D $intData | Select-String 'Database system identifier|Database cluster state'
netstat -ano -p tcp | Select-String ':(15432|5432|8000|5173|9223)\s'
```

---

## 9. Readiness checklist & remaining prerequisites

| Prerequisite | Current state | Required before `INT-001B.2` live execution |
|---|---|---|
| Clean baseline & offline unit/persisted proof | **READY** (`BE-002`, `BE-002A`, `FE-002`, `FE-002A`, `INT-001A` verified) | Preserve clean baseline |
| Disposable cluster `15432` & separate passfiles | **READY** (`7713911594975124980`, `d3e4f5a6b7c8`, `INT-001A.3` verified) | Reverify live before fixtures |
| Available RAM (`>= 2,048 MiB` proposed floor) | **NOT_READY** (`757 MiB` measured 2026-12-07 during reconciliation) | Close IDE/background apps; recheck all staged RAM gates before browser-stack startup |
| Extended appointment fixture/verify/cleanup (`--profile appointments`, `encounters`, `Doctor 2`, notification/audit redacted summary) | **INTEGRATION_VERIFIED for DB-only fixture lifecycle** by `INT-001B.2A` (one synthetic run, cleaned baseline) | Repeat fresh exact-target/empty-baseline gates for separately authorized browser execution; do not reuse the cleaned run |
| Standalone appointment response-loss/fault CDP controller (`frontend/test_tools/int001b_appointment_response_loss*`) | **UNIT_VERIFIED offline** by `INT-001B.1B.3` / `.2` / `.1` (CHECKPOINT-008R3 complete; mocked CDP transport only, actual Chrome behavior unverified) | Live CDP browser interception remains for separately authorized `INT-001B.2C` |
| Modal `Tab` focus-trap looping (`CancelAppointmentModal`, `RescheduleAppointmentModal`) | **OPEN** (initial focus and `Escape` exist; `Tab` trapping outstanding) | Tracked as outstanding accessibility work (do not block `INT-001B.2` observation; record honestly) |
| Explicit live execution authorization for `INT-001B.2B and INT-001B.2C` | **NOT_STARTED** | Separate coordinator/operator approval; INT-001B.2A approval covered only the fixture lifecycle |

### Recommended next task

Current recommendation (2026-12-07): Prepare INT-001B.2B normal browser/API workflow under separate authorization and a fresh exact-target/empty-baseline gate. Require at least 2048 MiB before stack start, 1792 after PostgreSQL, 1400 after FastAPI, 1100 after Vite, and 512 after one browser tab; preserve the established 1024/512 MiB database gates, one worker/tab and protected passfiles. Current 757 MiB is insufficient. INT-001B.2C CDP response-loss trials remain a separate NOT_STARTED phase with fresh authorization and independent persisted-state checks. The numbered list below is historical INT-001B.1 planning context.

1. **Protected checkpoint (`CHECKPOINT-008R2` — fresh review required):** `CHECKPOINT-008R` stopped during review due to shared-cleanup-deadline and late-socket-disposal findings; submit the updated `INT-001B.1` / `INT-001B.1A` / `INT-001B.1B` / `INT-001B.1B.1` / `INT-001B.1B.2` scope for a fresh protected checkpoint review before live runs.
2. **Then:** Authorize **`INT-001B.2`** standalone operator execution when available RAM meets `>= 2,048 MiB` (or run in small batches under satisfied memory gates).
3. **Follow-on tasks:** Address modal `Tab` focus trapping in a separate frontend accessibility task and schedule **`BE-008`** (direct appointment `Idempotency-Key` + persistent operation reconciliation) after initial `INT-001` verification closes.

## SYNC-001B Linux browser preparation (2026-12-08)

Frontend source is integrated and validated offline (112 source tests, 28 CDP
controller tests, targeted lint and 3,153-module Vite build). Browser E2E remains
unrun. The current Ubuntu 24.04 Codespace has no Chrome/Chromium/Edge executable
on PATH. For the next separately authorized browser task, obtain the official
Stable `linux64` Chrome for Testing URL from
`https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json`;
download only `chrome`, validate archive integrity, extract into a private 0700
directory outside Git, and inspect `chrome-linux64/deb.deps` plus `ldd` for missing
libraries. Reserve at least 1 GiB free disk as a planning allowance. Do not use
the Ubuntu 24.04 `chromium-browser` transitional Snap package for this isolated
run. No browser or system package was installed in SYNC-001B.

After separate installation authorization, a local operator can use these
commands (replace `PRIVATE_BROWSER_ROOT` with a new 0700 directory outside Git):

```bash
mkdir -m 700 PRIVATE_BROWSER_ROOT
curl -fsSLo PRIVATE_BROWSER_ROOT/versions.json https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json
python3 - PRIVATE_BROWSER_ROOT/versions.json <<'BROWSER_URL'
import json,sys
stable=json.load(open(sys.argv[1]))['channels']['Stable']['downloads']['chrome']
print(next(x['url'] for x in stable if x['platform']=='linux64'))
BROWSER_URL
# Use the printed official linux64 URL as BROWSER_URL after checking its host.
curl -fL BROWSER_URL -o PRIVATE_BROWSER_ROOT/chrome-linux64.zip
unzip -q PRIVATE_BROWSER_ROOT/chrome-linux64.zip -d PRIVATE_BROWSER_ROOT
ldd PRIVATE_BROWSER_ROOT/chrome-linux64/chrome
```

Check `ldd` for `not found` and inspect `chrome-linux64/deb.deps` before any
separately authorized system-package installation. Record a local SHA-256 and
actual download/extraction sizes. Do not install ChromeDriver or Playwright for
the existing Node WebSocket CDP controllers; they connect directly to port 9223.

After separate authorization and fresh exact-target/zero-row preflight, use a
protected process launcher with the restricted test-role URL/passfile, synthetic
`SECRET_KEY` and HMAC keys, `PYTHON_DOTENV_DISABLED=1`, disabled seeding and
`HMS_HOSPITAL_TIMEZONE=Asia/Kolkata`. Keep all secrets out of shell command text
and logs. Launch only one API worker with
`backend/.venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port 8000 --workers 1`;
launch `npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort`
with `VITE_API_BASE_URL=http://127.0.0.1:8000`. Start one private browser
profile with `chrome --headless=new --remote-debugging-address=127.0.0.1
--remote-debugging-port=9223 --user-data-dir=PRIVATE_0700_PROFILE
http://localhost:5173/appointments`. Check 2048/1792/1400/1100/512 MiB
browser-stack RAM gates from INT-001B.2B/C before and after each process/tab.
Do not forward database, API or CDP ports publicly.

Run protected synthetic appointment and clinical-chat fixture lifecycle,
INT-001B.2B/2C and QA-010B normal/browser response-loss matrices, patient,
doctor and admin smoke, then INT-002 clinical chain when its specialist fixtures
are authorized. Use `frontend/test_tools/int001b_appointment_response_loss_cli.js`
and `qa010a2_cli.js` only with their explicit arming flags, exact local URL/ID,
and independent read-only database effect checks. Preserve one-tab/one-worker
limits; stop services, scoped fixture cleanup, independent all-role installed
schema/zero-row proof and no-forward check at the end. Chrome remote debugging
uses a separate profile; see
https://developer.chrome.com/blog/remote-debugging-port and the official
Chrome for Testing repository at https://github.com/GoogleChromeLabs/chrome-for-testing .
