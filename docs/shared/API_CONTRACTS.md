# API contracts and route inventory

## INT-ML-001 — Research ML frontend/backend contract alignment (2026-12-11, offline UNIT_VERIFIED against backend commit `24ebd513`)

Frontend research ML modules (`researchMlService.js`, `verifiedResearchModels.js`, `researchMlViewModel.js`, `researchMlWorkspaceController.js`, `ResearchMlWorkspace.jsx`, `ResearchModelForm.jsx`, `ResearchPredictionPanel.jsx`, `AdminPage.jsx`, `App.jsx`, `clinicalHeaderModel.js`) are aligned on `feature/frontend-ml-integration` against published backend commit `24ebd513d35467da4a7e7a7dfefcd0e6a10d95ce` (`feature/backend-research-ml`) without merging the backend branch or enabling clinical inference by default.

- **Same-origin proxy & auth:** Preserves `api.js` development same-origin `/api` proxy (`vite.config.js` -> `http://127.0.0.1:8000`) and bearer token authentication.
- **Role boundary:** Restricted strictly to canonical roles `doctor`, `emergency_doctor`, `admin`, and `hospital_admin` across `researchMlViewModel.js`, `researchMlService.js`, `App.jsx` (`/research-ml`, `/doctor/research-ml`), `AdminPage.jsx` (`/admin/research-ml`), `Sidebar.jsx`, and `clinicalHeaderModel.js`. Excludes `patient`, `user`, `department_admin`, `research`, and unrelated roles (matching backend `APPROVED_ROLES`). `department_admin` retains existing read access to `/admin/models` metadata without access to `/admin/research-ml` or `/ml/research/*`.
- **Controlled activation:** Disabled by default (`RESEARCH_ML_BOUNDARY_DEFAULTS`: `statusEndpointImplemented: false`, `backendInferenceImplemented: false`). Explicitly enabled via `VITE_ENABLE_RESEARCH_ML_INTEGRATION=true` (or boolean test overrides in `resolveResearchMlCapabilities`), which queries authenticated `GET /ml/research/status` and permits `POST` only when `backend_implemented === true`, `research_inference_enabled === true`, `inference_available === true`, and the selected model reports `enabled === true`, `status === "READY"`, and `artifact_verified === true`. Metadata alone (`artifact_verified: true` or `/admin/models`) never enables inference.
- **`GET /ml/research/status` (`StatusResponse`):** Validates `backend_implemented=true`, `research_inference_enabled` (boolean), `research_only=true`, `clinically_validated=false`, `inference_available` (boolean), `reason` (string), and per-model `heart`/`diabetes` `ModelStatus` (`enabled`, `status` in the 12 backend enum codes `READY`, `RESEARCH_INFERENCE_DISABLED`, `ARTIFACT_UNAVAILABLE`, `ARTIFACT_INTEGRITY_FAILURE`, `ARTIFACT_UNTRUSTED`, `DEPENDENCY_INCOMPATIBILITY`, `WORKER_UNAVAILABLE`, `WORKER_TIMEOUT`, `WORKER_PROTOCOL_INVALID`, `WORKER_BUSY`, `MODEL_STRUCTURE_INVALID`, `CONFIGURATION_INVALID`, `reason`, `artifact_verified`).
- **`POST /ml/research/heart` (`HeartRequest`):** Exact 13 canonical UCI Cleveland fields (`age` 18–110, `sex` `{0,1}`, `cp` `{1,2,3,4}`, `trestbps` 60–260, `chol` 80–700, `fbs` `{0,1}`, `restecg` `{0,1,2}`, `thalach` 50–240, `exang` `{0,1}`, `oldpeak` 0–10, `slope` `{1,2,3}`, nullable `ca` `{0,1,2,3}|null`, nullable `thal` `{3,6,7}|null`), 4096-byte request guard, `25000 ms` client timeout.
- **`POST /ml/research/diabetes` (`DiabetesRequest`):** Exact 8 fields (`glucose` 20–600, `diastolic_blood_pressure_mmhg` 20–180, `blood_pressure_type: "diastolic"`, nullable `skin_thickness` 1–120|`null`, nullable `insulin` 1–1200|`null`, `bmi` 10–80, `diabetes_pedigree_function` 0–5, `age` 21–110), explicit diastolic confirmation checkbox, no systolic/ambiguous reuse, and no unsupported five-year prediction claim.
- **Prediction response (`PredictionResponse`) & errors:** Requires `model_slug`, `model_version: "1.0.0"`, `artifact_sha256` (`^[a-f0-9]{64}$`), finite `probability` in `[0,1]` (preserving `0`), `predicted_class` coherent with `probability >= threshold_used` (`threshold_used: 0.5`), `imputed_optional_features` allowlisted per model, `research_only: true`, `clinically_validated: false`, `requires_doctor_review: true`, non-empty `target_definition`, non-empty `limitations[]`, and non-empty `disclaimer`. Handles `401`, `403`, `404`, `413` (`>4096` bytes), `422` (FastAPI validation array/string), `503` (`detail.code` for all 11 `ResearchUnavailable` codes), and client timeouts safely without fabricating scores.
- **`GET /admin/models`:** `AdminPage.jsx` (`normalizeAdminModelEntry`) handles `Research-Only (Ready)`, `Research-Only (Disabled)`, `Research Inference Unavailable`, and `Deterministic Rules / Deferred`, surfacing `inference_status`, `artifact_verified`, `model_version`, `ece_10_bin`, `evaluation_metrics`, `dataset_provenance`, and `limitations` while preserving `null`/`Unavailable` metrics when artifacts are absent.

## FE-008 / BE-008 direct appointment idempotency and reconciliation contract (PROPOSED / NOT_IMPLEMENTED on backend)

Frontend support is implemented behind a disabled-by-default capability guard (`APPOINTMENT_RECOVERY_CAPABILITIES_DEFAULTS = { keyedMutationsEnabled: false, reconciliationEndpointEnabled: false }`) in `frontend/src/pages/patient/appointmentManagementModel.js` and `frontend/src/services/hospitalService.js` on `feature/frontend-appointment-reliability`. Backend `BE-008` endpoints, `appointment_operations` table, and Alembic migration remain pending Codex implementation; zero requests are sent to unsupported endpoints in the default application.

- **Keyed mutation endpoints (proposed extension to `BE-002`):**
  - `POST /appointments/{appointment_id}/cancel`: no request body (empty body; `appointment_id: int > 0` in path). Canonical HMAC fields: `{"appointment_id": int}`.
  - `POST /appointments/{appointment_id}/reschedule`: JSON request body `{"appointment_date": "YYYY-MM-DD", "time_slot": "<canonical slot>"}` (`AppointmentReschedule`; `appointment_id: int > 0` in path). Canonical HMAC fields: `{"appointment_id": int, "appointment_date": str, "time_slot": str}`.
  - Request headers: `Authorization: Bearer <token>` (`patient` / `user` role only via `_patient_appointment_actor`) and optional `Idempotency-Key: <canonical lowercase UUIDv4>` (36 chars; omitting the header preserves legacy unkeyed `BE-002` behavior, whereas `FE-008` requires `Idempotency-Key` when enabled and applies a `15000 ms` request timeout).
  - Response headers on keyed requests: `Cache-Control: no-store` on all responses/envelopes; `Idempotency-Replayed: "false"` (fresh commit) or `"true"` (stored replay) on `200`; `Retry-After: "2"` (seconds) on `409 OPERATION_IN_PROGRESS`.
  - Canonical HMAC-SHA256 binding uses dedicated `HMS_APPOINTMENT_HMAC_ACTIVE_VERSION` / `HMS_APPOINTMENT_HMAC_KEYS_JSON` (32+ byte base64 keys, never `SECRET_KEY`) and a dedicated `appointment_operations` table (not `clinical_chat_operations`), binding `(actor_user_id, operation_type, appointment_id, fields)` where `operation_type` is `"appointment_cancel"` or `"appointment_reschedule"`.
  - `POST` `200` `AppointmentMutationResponse` body: `{"id": int, "doctor_id": int, "appointment_date": "YYYY-MM-DD HH:MM", "time_slot": str, "status": "CANCELLED" | "REQUESTED"}`.
  - Same-key replay (`200`, `Idempotency-Replayed: true`) returns the committed `AppointmentMutationResponse` snapshot atomically persisted with the original appointment update without repeating `Notification`/`AuditLog`. Frontend must refresh `GET /appointments/my` before unlocking further actions, never overwrites newer authoritative appointment rows with a historical snapshot, and persists `refresh_required` across page reload if `GET /appointments/my` fails.
  - Pre-write browser storage guard: if `sessionStorage` cannot persist pending metadata (`STORAGE_UNAVAILABLE`) before sending `POST`, `FE-008` blocks initiating a keyed mutation rather than promising unrecoverable durability.
- **Proposed reconciliation endpoint:** `GET /appointments/operations/{operation_type}/{key}` (`operation_type` in `{"appointment_cancel", "appointment_reschedule"}`, `key` canonical lowercase UUIDv4; bearer auth, `patient`/`user` role only; response header `Cache-Control: no-store`; HMAC keys are NOT required for read lookup):
  - `200` (committed operation matching `actor_user_id` and `operation_type`): `{"operation_type": "appointment_cancel" | "appointment_reschedule", "appointment_id": int, "response_status": 200, "response": {"id": int, "doctor_id": int, "appointment_date": "YYYY-MM-DD HH:MM", "time_slot": str, "status": "CANCELLED" | "REQUESTED"}}`.
  - `202` (operation currently executing under lock for `actor_user_id`): header `Retry-After: "2"`, body `{"detail": {"code": "OPERATION_IN_PROGRESS", "message": "..."}}`.
  - `404`: `{"detail": {"code": "NO_COMMITTED_RESULT", "message": "..."}}` (non-disclosing for absent, uncommitted, rolled-back, purged, or foreign-owned keys). Frontend treats `404` as `UNKNOWN_OUTCOME` (never `RECONCILED_REJECTION`), preserves pending metadata, refreshes `GET /appointments/my`, and never unlocks mutations.
  - `400` / `403` lookup errors: `GET` lookup failures (including `400 INVALID_IDEMPOTENCY_KEY` / `INVALID_OPERATION_TYPE` and `403 PATIENT_REQUIRED`) stay `UNKNOWN_OUTCOME` (`CONTRACT_BLOCKED` / `LOOKUP_DENIED`), preserve metadata without discarding or unlocking, and display lookup-specific messages without claiming original mutation failure.
- **Complete HTTP status & error codes (`{"detail": {"code": "...", "message": "..."}}`):**
  - `400`: `INVALID_IDEMPOTENCY_KEY`, `INVALID_OPERATION_TYPE`
  - `401`: unauthenticated / expired token
  - `403`: `PATIENT_REQUIRED` (non-patient role; never expose another account's rows)
  - `404`: `NOT_FOUND` (missing/foreign appointment on `POST`), `NO_COMMITTED_RESULT` (on `GET`)
  - `409`: `OPERATION_IN_PROGRESS` (with `Retry-After: 2`), `IDEMPOTENCY_KEY_REUSED`, plus existing `BE-002` business conflicts (`INVALID_STATE`, `SLOT_UNAVAILABLE`, `PAST_APPOINTMENT`, `ENCOUNTER_LOCKED`, etc.)
  - `422`: FastAPI schema validation errors (`AppointmentReschedule`)
  - `503`: `IDEMPOTENCY_CONFIG_UNAVAILABLE`, `IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE`, `UNSUPPORTED_RESPONSE_SCHEMA`, `RESPONSE_UNAVAILABLE`, `SCHEDULING_NOT_READY`

## FE-ML-001 proposed research ML inference contract (PROPOSED / NOT_IMPLEMENTED)

Codex has not yet implemented research ML backend routes. Frontend `researchMlService.js` enforces a fail-closed client boundary (`backendInferenceImplemented: false`, `statusEndpointImplemented: false`) and makes zero requests to unimplemented endpoints until backend availability and authorization are verified.

- **Role & gating policy:** Allowed roles only (`admin`, `hospital_admin`, `department_admin`, `doctor`, `emergency_doctor`, `research`). Routine patient-facing portals (`patient`/`user`) must remain blocked (`403`) and never auto-score. Server flags `HMS_ENABLE_RESEARCH_ML_INFERENCE=false`, `HMS_RESEARCH_ML_HEART_ENABLED=false`, and `HMS_RESEARCH_ML_DIABETES_ENABLED=false` default to disabled (`503 RESEARCH_MODEL_UNAVAILABLE`). Server startup must verify artifact SHA-256 checksums and exact runtime dependencies (`scikit-learn==1.6.1`, `numpy==2.1.3`, `pandas==2.3.3`, `scipy==1.16.3`, `joblib==1.6.0`). Research inference responses must never be saved automatically to `patient_reports`, `heart_reports`, or `ai_analyses`.
- **Proposed `GET /ml/research/status`:** Returns `{"inference_available": bool, "reason": str, "models": {"heart": {"enabled": bool, "status": str, "reason": str}, "diabetes": {"enabled": bool, "status": str, "reason": str}}}`.
- **Proposed `POST /ml/research/heart`:** Accepts exact 13 canonical UCI Cleveland fields (`age` [18–110], `sex` `{0,1}`, `cp` `{1,2,3,4}` [0 rejected], `trestbps` [60–260], `chol` [80–700], `fbs` `{0,1}`, `restecg` `{0,1,2}`, `thalach` [50–240], `exang` `{0,1}`, `oldpeak` [0.0–10.0], `slope` `{1,2,3}` [0 rejected], nullable `ca` `{0,1,2,3}|null`, nullable `thal` `{3,6,7}|null` [0–2 rejected]). Rejects invalid/missing/NaN/Inf values with `422`.
- **Proposed `POST /ml/research/diabetes`:** Accepts 7 schema-aligned fields (`glucose` [20–600, 0 rejected], `diastolic_blood_pressure_mmhg` [20–180, 0 rejected, mapped internally to `blood_pressure`], `blood_pressure_type: "diastolic"`, nullable `skin_thickness` [1–120|null, 0 rejected], nullable `insulin` [1–1200|null, 0 rejected], `bmi` [10–80, 0 rejected], `diabetes_pedigree_function` [0.0–5.0], `age` [21–110]). Never substitutes systolic or ambiguous historical `PatientReport.blood_pressure`.
- **Proposed inference response (`200`):** Must include `research_only: true`, `clinically_validated: false`, `model_slug` (`"heart"`|`"diabetes"`), `model_version`, `artifact_sha256`, `target_definition`, `predicted_class` (`0`|`1`), `probability` (`[0.0, 1.0]`), `threshold_used`, `imputed_optional_features`, `requires_doctor_review: true`, `limitations`, and `disclaimer`.
- **`GET /admin/models` alignment:** Currently returns `status: "Unavailable"` and `null` metrics in `admin_router.py:152-162`. When populated from verified `*_metadata.json` after SHA-256 checks, `AdminPage.jsx` supports `validation_status`, `f1_score`, `brier_score`, `test_sample_count`, and `limitations` without fabricating values when `null`.

## QA-BATCH-03A medical report, OCR, and PDF contract reconciliation (2026-12-09)

- **Existing verified source contracts (inspected on `development/codespaces-baseline`):**
  - `POST /medical-reports/upload`: `.pdf`, `.png`, `.jpg`, `.jpeg`, matching MIME, magic bytes, non-empty, `<= 10 MB`, `10/60s`. Runs `extract_parameters_from_pdf` on `.pdf` only; non-PDF images store `extracted_parameters = {}` (`status: "UPLOADED"`). Upload ambiguity (500/503/network/post-transfer cancel) must direct the user to check `GET /medical-reports/my` rather than blindly retrying.
  - `GET /medical-reports/my`, `GET /medical-reports/doctor/queue`, `GET /medical-reports/patient/{patient_id}`: existing field differences (`extracted_json` in `/doctor/queue` vs `extracted_parameters` in `/my` and `/patient/{id}`).
  - `POST /medical-reports/{report_id}/review`, `GET /medical-reports/{report_id}/review/revisions`, `POST /medical-reports/{report_id}/review/revisions`, `POST /medical-reports/{report_id}/request-review`.
  - `GET /reports/pdf/{report_type}/{report_id}`: legacy screening types (`diabetes`, `heart`, `hypertension`, `cbc`) for owning `current_user.user_id` only.
- **Proposed endpoints for Codex (not yet enabled in frontend):** `GET /medical-reports/{report_id}/file` (authorized original-document retrieval), `GET /medical-reports/{report_id}/pdf` (`MedicalReport` PDF export), image OCR activation, structured measurement/confidence projection, and `DoctorReviewCreate.corrected_parameters` persistence. See [BACKEND_HANDOFF](BACKEND_HANDOFF.md).

## QA-BATCH-02 emergency and appointment contract (2026-12-09)

- `POST /emergency/request`: patient/user role only; explicit patient-reported `severity` (`LOW|MEDIUM|HIGH|CRITICAL`) and nonblank `symptoms` required. Returns `emergency_id`, `status: REQUESTED` and a submission-for-review message. It does not claim clinical triage or guaranteed notification. `GET /emergency/my` is patient/user only and owner scoped.
- `GET /emergency/queue`: emergency_doctor/admin/hospital_admin see active queue; an ordinary active doctor sees only assigned requests; patients cannot access it. Includes `assigned_doctor_id`. `GET /emergency/clinicians`: emergency_doctor/admin/hospital_admin only; active emergency clinician ID/name for assignment.
- `PUT /emergency/{id}/status`: authorized staff only, with a locked current row and 409 on stale/invalid transition. Allowed edges: REQUESTED→ACKNOWLEDGED/ASSIGNED/CANCELLED; ACKNOWLEDGED→ASSIGNED/IN_REVIEW/CANCELLED; ASSIGNED→IN_REVIEW/CANCELLED; IN_REVIEW→IN_TREATMENT/CANCELLED; IN_TREATMENT→RESOLVED/CANCELLED. ASSIGNED requires an active emergency clinician ID; ordinary doctors may update only their assigned rows. Status, patient notification and audit entry commit together.
- `PUT /appointments/{id}/status` rejects direct `COMPLETED` with 409. Complete a linked encounter through the canonical encounter endpoint; that workflow updates the appointment.

## QA-BATCH-01A integration (2026-12-09)

- Frontend `passwordResetService.resetPassword(email, otp, password, confirm_password)` sends the required six-digit `otp` to `POST /reset-password`. Verified OTP exists only in tab memory and never appears in URL or localStorage. Missing/expired/consumed authorization directs the user to request a new code.
- Development Axios default is same-origin `/api` when `VITE_API_BASE_URL` is unset; Vite rewrites `/api/*` to the local backend. Explicit `VITE_API_BASE_URL` still wins. Production default is unchanged; live proxy/runtime behavior remains unverified.
- Admin cards show null metrics, null training date and unavailable status without capability claims. Public doctor directory booking uses `id` and `department_id` only; no registration/contact fields are displayed.
- `HMS_TRUSTED_PROXY_CIDRS` alone cannot undo Uvicorn peer rewriting. Disable Uvicorn proxy headers unless the deployment has a reviewed trusted forwarding proxy, and align its trusted-hop list with the application CIDRs.


## QA-BATCH-01 backend contract changes (2026-12-09)

- `POST /forgot-password` returns the same successful generic message for unknown, ineligible and email-delivery-failure cases. `POST /verify-otp` returns a generic invalid/expired message on failure. `POST /reset-password` now requires `{email, otp, password, confirm_password}`. The `otp` is the same six-digit code accepted by `/verify-otp`; final reset requires an unexpired verified challenge, matches the code, consumes it atomically, and returns a generic invalid/expired authorization message on failure. The frontend was aligned in QA-BATCH-01A.
- `GET /doctors` remains callable without auth and retains booking keys `id`, `department_id`, name, specialty, qualification, experience and status. It no longer returns `user_id`, `email`, `mobile_no` or `license_number`. `GET /doctors/me` retains the clinician profile fields.
- `GET /reports/admin` includes both `user` and `patient` roles; patients without a recorded diabetes risk have `latest_risk_level: null`. `GET /admin/stats` counts both roles. `GET /admin/logs` labels the recorded actor role or `System`, rather than assuming every actor is an admin.
- `GET /admin/models` retains four cards and field names; algorithm, metrics and training date are `null`, and status is `Unavailable` pending verified artifacts.
- Rate-limit proxy trust is configured with `HMS_TRUSTED_PROXY_CIDRS` (comma-separated CIDRs). Uvicorn forwarding trust must be disabled unless that proxy boundary is explicitly configured; otherwise its middleware may rewrite the peer before the app can inspect it.


CHECKPOINT-006 (2026-12-04): BE-002/BE-002A direct patient appointment routes and the authoritative `doctor_id` field on `GET /appointments/my` are committed locally and UNIT_VERIFIED by isolated tests. No direct operation key or authoritative reconciliation endpoint exists yet. BE-008 is accepted as a P1 follow-up after initial INT-001 verification, NOT_STARTED; persisted/API and browser proof remain INT-001A/B, NOT_STARTED.

BE-007 CORS update (2026-12-04): The production FastAPI `CORSMiddleware` explicitly allows the `Idempotency-Key` request header and exposes `Idempotency-Replayed` and `Retry-After` response headers. Existing default origins (`localhost` and `127.0.0.1` on 5173/5174), `CORS_ALLOW_ORIGINS` extension, GET/POST/PUT/DELETE/PATCH/OPTIONS methods, credentials policy, and other allowed headers are unchanged. Isolated TestClient checks pass; live browser behavior is QA-010 NOT_VERIFIED. The historical FE-006 observation below describes the pre-BE-007 state.

QA-009D.2 disposable observation (2026-12-03): Three additional restricted-role PostgreSQL cases passed for real completed-operation constraint failure and atomic rollback/retry, same-key replay across omitted/explicit defaults and reversed JSON order, and patient-message committed JSONB equal to the patient-safe POST, replay and authenticated GET response. `Cache-Control: no-store` remained on tested keyed/reconciliation responses. Combined with QA-009C, BE-006 is INTEGRATION_VERIFIED for the tested disposable patient-chat backend scope only. The earlier source-only contract below retains its historical wording; no API implementation changed in QA-009D.2. FE-006, deployed API, transport interruption and broader nested action-result policy remain outside this verification.

QA-009C disposable backend observation (2026-12-03): 13 persisted tests passed for keyed patient conversation creation and existing-conversation messages, exact response replay, request/path mismatch 409, actor isolation, revoked-role 403, bounded lock 409 and GET pending 202, absent 404, authorized committed GET, HMAC rotation/fail-closed errors, real competing bookings and postcommit acknowledgment replay. These are restricted-role PostgreSQL observations at revision `d3e4f5a6b7c8`, not frontend or deployed API evidence. Full coverage gaps are in TEST_RESULTS. The earlier BE-006B heading below describes source status at implementation time.

## BE-006B patient chat idempotency contract (source implemented; database pending)

`POST /clinical-chat/conversations` and the patient branch of `POST /clinical-chat/conversations/{conversation_id}/messages` accept optional `Idempotency-Key`: canonical lowercase UUIDv4, 36 characters. Missing header keeps legacy unkeyed behavior and offers no retry guarantee. First keyed success returns the existing `200` body with `Idempotency-Replayed: false`; identical authorized replay returns the committed patient-safe snapshot with `Idempotency-Replayed: true` and no repeated action. The clinician message branch is unchanged. Keyed success and idempotency-origin errors use `Cache-Control: no-store`.

New `GET /clinical-chat/operations/{operation_type}/{key}` accepts `conversation_create` or `patient_message` for an authenticated patient. It returns `200 {"operation_type":"...","response_status":200,"response":{...}}` for an authorized committed result, `202` with `Retry-After: 2` while the operation lock is held, or `404` with `detail.code=NO_COMMITTED_RESULT` when no committed result is observed after the lock is free. A different actor sees the same 404; lost conversation access returns 403. GET never executes a clinical action. Existing role and conversation checks apply again on replay.

New errors: `400 INVALID_IDEMPOTENCY_KEY` or `INVALID_OPERATION_TYPE`; `409 IDEMPOTENCY_KEY_REUSED` for payload/path mismatch; `409 OPERATION_IN_PROGRESS` plus `Retry-After: 2` on bounded POST lock wait; `503 IDEMPOTENCY_CONFIG_UNAVAILABLE`, `IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE`, `UNSUPPORTED_RESPONSE_SCHEMA`, or `RESPONSE_UNAVAILABLE`. These use `{"detail":{"code":"...","message":"..."}}`. Current auth and other business errors retain existing shapes. Same-key POST requires identical validated fields; the GET enables reconciliation without storing patient text in browser storage. HMAC config and installed migration are deployment prerequisites, not verified runtime behavior.

Purpose: source-derived route inventory and cross-agent contract checkpoint. Owner: Codex for backend facts; Antigravity records consumer observations; coordinator resolves conflicts. Updated: 2026-11-28. Source: [FastAPI app](../../backend/src/api.py), [routers](../../backend/src/routers), [frontend clients](../../frontend/src/services). Related: [integration tracker](INTEGRATION_TRACKER.md), [backend handoff](BACKEND_HANDOFF.md), [frontend handoff](FRONTEND_HANDOFF.md). Verification: static AST inspection only; no HTTP requests or tests. A declared route is not proof of deployment, permission correctness, response shape, or E2E integration.

## Contract rules

- This inventory records source-declared method, path, handler, signature names, dependency names, response model and declared status. Router prefixes are joined from literal `APIRouter(prefix=...)` values. Dynamic prefixes or extra app mounts require manual review.
- A `NOT_VERIFIED` dependency/response means no explicit declaration was found by this static extractor. It does **not** mean the endpoint is unauthenticated; handler code and nested dependencies must be inspected before use.
- Parameter names do not establish body/query/path position or validation. Open the linked handler and Pydantic schema before changing a consumer. Path parameters are the names inside braces. Query filters, pagination, ownership checks and status/error semantics are NOT_VERIFIED by this inventory unless described below.
- Standard 401 (authentication), 403 (role/ownership), 404 (missing resource), 409 (state/concurrency), 422 (validation), and 503 (unavailable gateway) must be confirmed per endpoint, not assumed globally.
- No proposed endpoint is listed as implemented. Changes require the [contract-first handoff](BACKEND_HANDOFF.md).

## High-priority workflow contracts requiring verification

| Workflow | Source owner | Frontend consumer | Known contract concern |
|---|---|---|---|
| Availability / booking / status | [appointments_router.py](../../backend/src/routers/appointments_router.py), [appointment_service.py](../../backend/src/appointment_service.py) | [hospitalService.js](../../frontend/src/services/hospitalService.js), [Appointments.jsx](../../frontend/src/pages/patient/Appointments.jsx) | BE-002/BE-002A (`doctor_id`, eligibility flags, direct cancel/reschedule) and FE-002/FE-002A are `UNIT_VERIFIED` offline; installed DB/slot guard, persisted concurrency, and direct idempotency/operation reconciliation (`BE-008` proposed) remain `NOT_VERIFIED` / pending `INT-001`. |
| Chatbot cancellation & availability | [clinical_actions.py](../../backend/src/clinical_chat/clinical_actions.py), [orchestration.py](../../backend/src/clinical_chat/orchestration.py), [clinical_chat_router.py](../../backend/src/routers/clinical_chat_router.py) | [clinicalChatService.js](../../frontend/src/services/clinicalChatService.js) | BE-001 `UNIT_VERIFIED`: request/success payloads unchanged and expected business rejections keep action-result messages; unexpected DB/infrastructure faults on chat and standalone doctor-availability endpoints now propagate as server errors. Persisted DB verification pending (`QA-009`). |
| Patient dashboard history | [reports_router.py](../../backend/src/routers), [heart_router.py](../../backend/src/routers), [hypertension_router.py](../../backend/src/routers), [cbc_router.py](../../backend/src/routers) | [dashboardService.js](../../frontend/src/services/dashboardService.js), [useDashboard.js](../../frontend/src/hooks/useDashboard.js) | `FE-001` `UNIT_VERIFIED`: existing history endpoints do not supply BMI, separate diastolic BP (unless provided), or multi-point HR/BMI trend series; frontend renders missing fields as unavailable without inventing contracts. |
| Signed order to lab/radiology | [clinical_orders_router.py](../../backend/src/routers/clinical_orders_router.py), [laboratory_router.py](../../backend/src/routers/laboratory_router.py), [radiology_router.py](../../backend/src/routers/radiology_router.py) | department services and workspaces | Authorization, revisions, transaction rollback and clinician result reader require INT-002/QA-002/QA-003. |
| Medication to pharmacy | [pharmacy_router.py](../../backend/src/routers/pharmacy_router.py), [pharmacy_service.py](../../backend/src/pharmacy_service.py) | [pharmacyService.js](../../frontend/src/services/pharmacyService.js) | Dispensing remains disabled while inventory gateway is unavailable. |
| Billing / insurer | [billing_router.py](../../backend/src/routers/billing_router.py), [insurance_router.py](../../backend/src/routers/insurance_router.py) | matching frontend services | Manual payment record is not verified settlement; live insurer eligibility unavailable. |

## Route declarations

## admin_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/reports/admin` | `get_admin_data` | current_user: get_current_admin | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/admin_router.py#L24) |
| `GET` | `/admin/stats` | `get_admin_stats` | db: get_db, current_user: get_current_admin | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/admin_router.py#L112) |
| `GET` | `/admin/models` | `get_admin_models` | db: get_db, current_user: get_current_admin | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/admin_router.py#L154) |
| `GET` | `/admin/logs` | `get_admin_logs` | db: get_db, current_user: get_current_admin | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/admin_router.py#L188) |

## analytics_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/analytics/patient` | `get_patient_analytics` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/analytics_router.py#L12) |
| `GET` | `/analytics/hospital` | `get_hospital_analytics` | db: get_db, current_user: get_current_admin | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/analytics_router.py#L36) |

## appointments_router

### BE-002A appointment-list correction (2026-12-04)

`GET /appointments/my` retains bearer authentication and `Appointment.patient_id == current_user.user_id` filtering. Each patient-owned row now includes `doctor_id` taken directly from `Appointment.doctor_id`, alongside all previous fields: `id`, `doctor_name`, `specialization`, `department_name`, `appointment_date`, `time_slot`, `reason`, `status`, `notes`, `can_cancel`, `can_reschedule`, and `eligibility_reason`. Example synthetic row: `{"id":18,"doctor_id":7,"doctor_name":"Synthetic Doctor","specialization":"General","department_name":"General","appointment_date":"2099-12-01 10:30","time_slot":"10:30 AM","reason":"Synthetic reason","status":"REQUESTED","notes":null,"can_cancel":true,"can_reschedule":true,"eligibility_reason":null}`. The `doctor_id` is the path parameter for `GET /appointments/doctor/{doctor_id}/availability`; no name matching is needed. The route declares no response model that could omit the field during serialization. If a synthetic malformed appointment has a null or invalid doctor reference, the returned value is that record value (no identifier is fabricated); FE-002 already fails closed for a missing or invalid positive doctor ID. No mutation rules changed. Isolated BE-002A route/serialization evidence is recorded in TEST_RESULTS; live DB and browser proof remain INT-001.

### BE-002 direct patient mutations (2026-12-04, offline UNIT_VERIFIED)

Bearer authentication uses `get_current_user`; only `patient`/`user` roles may call these two routes. The token's current database-backed role and user ID determine ownership. An absent or foreign appointment returns the same `404` `{ "detail": { "code": "NOT_FOUND", "message": "Appointment not found." } }`. Role denial is `403 PATIENT_REQUIRED`; missing/invalid bearer credentials are `401`. These routes do not accept patient, doctor, department or recipient IDs in the body.

| Method/path | Request | 200 response |
|---|---|---|
| `POST /appointments/{appointment_id}/cancel` | No body | `{"id":18,"doctor_id":7,"appointment_date":"2099-12-01 10:30","time_slot":"10:30 AM","status":"CANCELLED"}` |
| `POST /appointments/{appointment_id}/reschedule` | `{"appointment_date":"2099-12-01","time_slot":"11:00 AM"}` | `{"id":18,"doctor_id":7,"appointment_date":"2099-12-01 11:00","time_slot":"11:00 AM","status":"REQUESTED"}` |

For both mutations, `REQUESTED`/`CONFIRMED` are eligible, a linked encounter blocks mutation (`409 VISIT_WORKFLOW_REQUIRED`), and cancellation of an already cancelled row returns `409 INVALID_STATE` without another notification/audit. The existing cancellation action has no past-appointment deadline check; no hospital cancellation deadline is defined in source. Rescheduling preserves ID, doctor and relationships, validates strict date/slot, future hospital-local time, doctor workday and unique active slot; same slot returns `409 UNCHANGED_SLOT`. It resets status to `REQUESTED`. The route commits once; the service uses a nested savepoint and does not commit. Audit and notification rows share the request session. An ambiguous response after commit must be reconciled by refreshing `GET /appointments/my`; these direct routes have no request key or exactly-once guarantee.

Errors use FastAPI `detail` objects with `code` and `message`: `400 INVALID_DATE`, `INVALID_SLOT`, `PAST_SLOT`, `DEPARTMENT_MISMATCH`; `409 INVALID_STATE`, `UNCHANGED_SLOT`, `DOCTOR_UNAVAILABLE`, `SLOT_UNAVAILABLE`, `VISIT_WORKFLOW_REQUIRED`; `503 SCHEDULING_NOT_READY`; framework `422` for malformed/missing JSON fields. Unexpected failures roll back and propagate as server errors without a promised machine code. Existing booking maps missing and unavailable doctors to `409 DOCTOR_UNAVAILABLE`; historical `404` expectation remains a compatibility decision, so BE-002 did not change booking. `GET /appointments/my` adds `can_cancel`, `can_reschedule` booleans and nullable `eligibility_reason` (`INVALID_STATE` or `VISIT_WORKFLOW_REQUIRED`) per row. Refresh availability before choosing a slot and again after a conflict; refresh the appointment list after success or an uncertain response. Disable repeated submissions while pending.

> **BE-002A & FE-002A contract alignment (2026-12-04):** BE-002A resolved the missing `doctor_id` contract gap on `GET /appointments/my`; FE-002A verified fixed-doctor availability lookup using exact `doctor_id`, fail-closed handling when `doctor_id` is missing/invalid, and independent `can_cancel`. Because `POST /appointments/{id}/cancel` and `/reschedule` do not yet support idempotency keys or authoritative operation reconciliation, FE-002A removed acknowledgement-only unlocking (`Acknowledge & unlock actions`) and keeps conflicting mutations paused across `UNRESOLVED`, `CHECKING`, `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`, and mutable `RESCHEDULE OBSERVED_MATCHING` within the active SPA session. Adding idempotency & reconciliation is proposed separately as `BE-008` (awaiting coordinator scheduling). Live `INT-001` proof remains pending.

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/appointments` | `book_appointment` | db: get_db, current_user: get_current_user, _limiter: rate_limit(max_requests=15, window_seconds=60, prefix='book_app') | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/appointments_router.py#L29) |
| `GET` | `/appointments/my` | `get_patient_appointments` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/appointments_router.py#L50) |
| `GET` | `/appointments/doctor` | `get_doctor_appointments` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/appointments_router.py#L71) |
| `GET` | `/appointments/doctor/{doctor_id}/availability` | `get_appointment_availability` | db: get_db, current_user: get_current_user | `doctor_id, date_str` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/appointments_router.py#L99) |
| `PUT` | `/appointments/{appointment_id}/status` | `update_appointment_status` | db: get_db, current_user: get_current_user | `appointment_id, update` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/appointments_router.py#L119) |

## auth_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/register` | `register` | _limiter: rate_limit(max_requests=5, window_seconds=600, prefix='register') | `user` | `Token` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/auth_router.py#L61) |
| `POST` | `/token` | `login` | form_data: dependency, _limiter: rate_limit(max_requests=10, window_seconds=60, prefix='login') | `none explicit` | `Token` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/auth_router.py#L130) |
| `GET` | `/users/me` | `read_users_me` | current_user: get_current_user | `none explicit` | `User` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/auth_router.py#L170) |
| `PUT` | `/users/me` | `update_user_me` | current_user: get_current_user | `user_update` | `User` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/auth_router.py#L204) |
| `GET` | `/users/me/activity` | `get_user_activity` | current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/auth_router.py#L270) |

## billing_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/billing/patients` | `search_patients` | db: get_db, actor: billing_actor | `q` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L47) |
| `GET` | `/billing/tariffs` | `tariffs` | db: get_db, actor: billing_actor | `department_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L73) |
| `POST` | `/billing/tariffs` | `create_tariff` | db: get_db, actor: billing_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/billing_router.py#L84) |
| `GET` | `/billing/invoices` | `invoices` | db: get_db, actor: billing_actor | `patient_id, department_id, encounter_id, status, from_date, to_date, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L107) |
| `GET` | `/billing/patients/{patient_id}/statement` | `statement` | db: get_db, actor: billing_actor | `patient_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L154) |
| `POST` | `/billing/invoices` | `create_invoice` | db: get_db, actor: billing_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/billing_router.py#L184) |
| `GET` | `/billing/invoices/{invoice_id}` | `detail` | db: get_db, actor: billing_actor | `invoice_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L199) |
| `POST` | `/billing/invoices/{invoice_id}/charges` | `charge` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L204) |
| `POST` | `/billing/invoices/{invoice_id}/issue` | `issue` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L209) |
| `POST` | `/billing/invoices/{invoice_id}/cancel` | `cancel` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L214) |
| `POST` | `/billing/invoices/{invoice_id}/adjustments` | `adjust` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L219) |
| `POST` | `/billing/invoices/{invoice_id}/adjustments/{adjustment_id}/decision` | `decide` | db: get_db, actor: billing_actor | `invoice_id, adjustment_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L224) |
| `POST` | `/billing/invoices/{invoice_id}/payments` | `payment` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L230) |
| `POST` | `/billing/invoices/{invoice_id}/payments/{payment_id}/reverse` | `reverse` | db: get_db, actor: billing_actor | `invoice_id, payment_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L235) |
| `POST` | `/billing/invoices/{invoice_id}/refund-requests` | `refund` | db: get_db, actor: billing_actor | `invoice_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/billing_router.py#L241) |

## cbc_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/cbc/upload-report` | `upload_cbc_report` | current_user: get_current_user, _limiter: rate_limit(max_requests=10, window_seconds=60, prefix='cbc_upload') | `file` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/cbc_router.py#L47) |
| `POST` | `/cbc/analyze` | `analyze_manual_cbc` | current_user: get_current_user | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/cbc_router.py#L84) |
| `POST` | `/cbc/save` | `save_cbc_report` | current_user: get_current_user | `report` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/cbc_router.py#L93) |
| `GET` | `/cbc/history` | `get_cbc_history` | current_user: get_current_user | `limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/cbc_router.py#L123) |

## chatbot_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/chatbot/conversations` | `list_conversations` | current_user: get_current_user | `response` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/chatbot_router.py#L31) |
| `POST` | `/chatbot/conversations` | `create_new_session` | current_user: get_current_user | `input_data, response` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/chatbot_router.py#L44) |
| `GET` | `/chatbot/conversations/{conversation_id}/messages` | `get_session_messages` | current_user: get_current_user | `conversation_id, response` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/chatbot_router.py#L57) |
| `DELETE` | `/chatbot/conversations/{conversation_id}` | `delete_session` | current_user: get_current_user | `conversation_id, response` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/chatbot_router.py#L70) |
| `POST` | `/chatbot/message` | `send_chat_message` | current_user: get_current_user, _limiter: rate_limit(max_requests=20, window_seconds=60, prefix='chatbot_msg') | `input_data, response` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/chatbot_router.py#L83) |

## clinical_chat_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/clinical-chat/conversations` | `create_patient_conversation` | db: get_db, current_user: require_patient_role | `req`, optional `Idempotency-Key` | `PatientSafeConversationResponse` | 200 / BE-006B source, live NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py) |
| `GET` | `/clinical-chat/operations/{operation_type}/{key}` | `get_patient_operation` | db: get_db, current_user: require_patient_role | `operation_type`, `key` | completed response envelope or 202 | BE-006B source, live NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py) |

> **Frontend CORS observation (FE-006, 2026-12-03):** `backend/src/api.py:136-144` sets `ALLOWED_CORS_HEADERS = ["Authorization", "Content-Type", "Accept", "Origin", "X-Requested-With"]` (omitting `Idempotency-Key`) and does not set `expose_headers` for `Idempotency-Replayed` or `Retry-After`. Because `frontend/src/services/api.js` sends cross-origin requests from Vite (`http://localhost:5173`) to `http://127.0.0.1:8000`, live browser `QA-010` execution requires Codex to update `CORSMiddleware` configuration in `backend/src/api.py`.
| `GET` | `/clinical-chat/conversations/my` | `get_my_conversations` | db: get_db, current_user: require_patient_role | `none explicit` | `List[PatientSafeConversationResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L103) |
| `DELETE` | `/clinical-chat/conversations/{conversation_id}` | `delete_patient_conversation` | db: get_db, current_user: get_current_user | `conversation_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L147) |
| `GET` | `/clinical-chat/doctors/{doctor_id}/availability` | `get_doctor_availability_endpoint` | db: get_db, current_user: get_current_user | `doctor_id, date_str` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L176) |
| `GET` | `/clinical-chat/conversations/{conversation_id}` | `get_conversation_detail` | db: get_db, current_user: get_current_user | `conversation_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L204) |
| `GET` | `/clinical-chat/conversations/{conversation_id}/messages` | `get_conversation_messages` | db: get_db, current_user: get_current_user | `conversation_id` | `List[ClinicalMessageResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L288) |
| `POST` | `/clinical-chat/conversations/{conversation_id}/messages` | `post_conversation_message` | db: get_db, current_user: get_current_user | `conversation_id, req`, optional patient `Idempotency-Key` | patient result or clinician result | 200 / BE-006B patient source, live NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py) |
| `GET` | `/clinical-chat/doctor/inbox` | `get_doctor_inbox` | db: get_db, current_user: require_doctor_role | `queue, status_filter, urgency_filter, search, updated_since` | `DoctorInboxResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L378) |
| `POST` | `/clinical-chat/conversations/{conversation_id}/acknowledge` | `acknowledge_alert` | db: get_db, current_user: require_doctor_role | `conversation_id, req` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L514) |
| `POST` | `/clinical-chat/conversations/{conversation_id}/assign` | `assign_conversation` | db: get_db, current_user: require_doctor_role | `conversation_id, req` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L548) |
| `POST` | `/clinical-chat/conversations/{conversation_id}/escalate` | `escalate_conversation` | db: get_db, current_user: require_doctor_role | `conversation_id, req` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L604) |
| `POST` | `/clinical-chat/conversations/{conversation_id}/resolve` | `resolve_conversation` | db: get_db, current_user: require_doctor_role | `conversation_id, req` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L645) |
| `GET` | `/clinical-chat/conversations/{conversation_id}/events` | `get_conversation_events` | db: get_db, current_user: require_doctor_role | `conversation_id` | `List[ClinicalEventResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L680) |
| `GET` | `/clinical-chat/conversations/{conversation_id}/ai-analysis` | `get_conversation_ai_analyses` | db: get_db, current_user: require_doctor_role | `conversation_id` | `List[ClinicalAIAnalysisResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L727) |
| `GET` | `/clinical-chat/routing-rules` | `list_routing_rules` | db: get_db, current_user: require_admin_role | `none explicit` | `List[RoutingRuleResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L757) |
| `POST` | `/clinical-chat/routing-rules` | `create_routing_rule` | db: get_db, current_user: require_admin_role | `req` | `RoutingRuleResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L783) |
| `PUT` | `/clinical-chat/routing-rules/{rule_id}` | `update_routing_rule` | db: get_db, current_user: require_admin_role | `rule_id, req` | `RoutingRuleResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L823) |
| `GET` | `/clinical-chat/doctor-memberships` | `list_doctor_memberships` | db: get_db, current_user: get_current_user | `department_id` | `List[DoctorDepartmentMembershipResponse]` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L868) |
| `POST` | `/clinical-chat/doctor-memberships` | `create_doctor_membership` | db: get_db, current_user: require_admin_role | `req` | `DoctorDepartmentMembershipResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_chat_router.py#L900) |

## clinical_orders_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/clinical-orders` | `create_order` | db: get_db, actor: order_actor | `data` | `ClinicalOrderResponse` | 201 | [source](../../backend/src/routers/clinical_orders_router.py#L43) |
| `GET` | `/clinical-orders` | `list_orders` | db: get_db, actor: order_actor | `patient_id, encounter_id, status, limit, offset` | `ClinicalOrderListResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_orders_router.py#L48) |
| `GET` | `/clinical-orders/{order_id}` | `get_order` | db: get_db, actor: order_actor | `order_id` | `ClinicalOrderResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_orders_router.py#L77) |
| `POST` | `/clinical-orders/{order_id}/transitions` | `transition_order` | db: get_db, actor: order_actor | `order_id, data` | `ClinicalOrderResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/clinical_orders_router.py#L86) |

## communication_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/communications` | `send_message` | db: get_db, current_user: get_current_user, _limiter: rate_limit(max_requests=30, window_seconds=60, prefix='comm_msg') | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/communication_router.py#L21) |
| `GET` | `/communications/doctor/{doctor_id}` | `get_conversation_with_doctor` | db: get_db, current_user: get_current_user | `doctor_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/communication_router.py#L100) |
| `GET` | `/communications/patient/{patient_id}` | `get_conversation_with_patient` | db: get_db, current_user: get_current_user | `patient_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/communication_router.py#L120) |

## departments_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/departments` | `list_departments` | db: get_db | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/departments_router.py#L260) |
| `POST` | `/departments` | `create_department` | db: get_db, current_user: get_current_admin | `dept` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/departments_router.py#L285) |
| `GET` | `/departments/{dept_identifier}` | `get_department_details` | db: get_db | `dept_identifier` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/departments_router.py#L297) |
| `GET` | `/departments/{dept_id}/doctors` | `get_department_doctors` | db: get_db | `dept_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/departments_router.py#L385) |

## doctors_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/doctors` | `list_doctors` | db: get_db | `department_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/doctors_router.py#L27) |
| `POST` | `/doctors` | `create_doctor` | db: get_db, current_user: get_current_admin | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/doctors_router.py#L53) |
| `GET` | `/doctors/me` | `get_doctor_profile` | db: get_db, current_user: get_current_doctor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/doctors_router.py#L98) |
| `GET` | `/doctors/patient/{patient_id}` | `get_patient_clinical_summary` | db: get_db, current_user: get_current_doctor | `patient_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/doctors_router.py#L119) |

## emergency_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/emergency/request` | `trigger_emergency` | db: get_db, current_user: get_current_user, _limiter: rate_limit(max_requests=5, window_seconds=300, prefix='emergency_req') | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/emergency_router.py#L31) |
| `GET` | `/emergency/my` | `get_my_emergencies` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/emergency_router.py#L69) |
| `GET` | `/emergency/queue` | `get_emergency_queue` | db: get_db, current_user: get_current_doctor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/emergency_router.py#L88) |
| `PUT` | `/emergency/{emergency_id}/status` | `update_emergency_status` | db: get_db, current_user: get_current_doctor | `emergency_id, update` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/emergency_router.py#L113) |

## encounters_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/encounters` | `create` | db: get_db, actor: encounter_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/encounters_router.py#L38) |
| `GET` | `/encounters` | `list_visits` | db: get_db, actor: encounter_actor | `patient_id, status, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L43) |
| `GET` | `/encounters/{encounter_id}` | `get_visit` | db: get_db, actor: encounter_actor | `encounter_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L61) |
| `PUT` | `/encounters/{encounter_id}/assignment` | `assign` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L70) |
| `POST` | `/encounters/{encounter_id}/transitions` | `transition` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L75) |
| `POST` | `/encounters/{encounter_id}/notes` | `note` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L80) |
| `POST` | `/encounters/{encounter_id}/addenda` | `addendum` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L85) |
| `POST` | `/encounters/{encounter_id}/vitals` | `vitals` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L90) |
| `POST` | `/encounters/{encounter_id}/diagnoses` | `diagnosis` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L95) |
| `GET` | `/encounters/{encounter_id}/allergies` | `allergies` | db: get_db, actor: encounter_actor | `encounter_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L100) |
| `POST` | `/encounters/{encounter_id}/allergies` | `allergy` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L109) |
| `POST` | `/encounters/{encounter_id}/allergy-review` | `review` | db: get_db, actor: encounter_actor | `encounter_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/encounters_router.py#L114) |

## inpatient_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/inpatient/wards` | `wards` | db: get_db, actor: inpatient_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L44) |
| `GET` | `/inpatient/beds` | `beds` | db: get_db, actor: inpatient_actor | `ward_id, status` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L56) |
| `GET` | `/inpatient/rooms` | `rooms` | db: get_db, actor: inpatient_actor | `ward_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L71) |
| `GET` | `/inpatient/beds/{bed_id}/history` | `bed_history` | db: get_db, actor: inpatient_actor | `bed_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L83) |
| `POST` | `/inpatient/beds/{bed_id}/status` | `bed_status` | db: get_db, actor: inpatient_actor | `bed_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L98) |
| `POST` | `/inpatient/beds/{bed_id}/reservations` | `reserve` | db: get_db, actor: inpatient_actor | `bed_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L103) |
| `POST` | `/inpatient/beds/{bed_id}/reservations/release` | `release_reservation` | db: get_db, actor: inpatient_actor | `bed_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L108) |
| `GET` | `/inpatient/admissions` | `admissions` | db: get_db, actor: inpatient_actor | `status, patient_id, ward_id, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L114) |
| `GET` | `/inpatient/admissions/{admission_id}` | `admission` | db: get_db, actor: inpatient_actor | `admission_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L145) |
| `POST` | `/inpatient/admissions` | `request_admission` | db: get_db, actor: inpatient_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/inpatient_router.py#L150) |
| `POST` | `/inpatient/admissions/{admission_id}/decisions` | `decision` | db: get_db, actor: inpatient_actor | `admission_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L155) |
| `POST` | `/inpatient/admissions/{admission_id}/transfers` | `transfer` | db: get_db, actor: inpatient_actor | `admission_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L161) |
| `POST` | `/inpatient/admissions/{admission_id}/discharge` | `discharge` | db: get_db, actor: inpatient_actor | `admission_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L167) |
| `POST` | `/inpatient/admissions/{admission_id}/discharge-plan` | `plan_discharge` | db: get_db, actor: inpatient_actor | `admission_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inpatient_router.py#L173) |

## insurance_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/insurance/policies` | `policies` | db: get_db, actor: insurance_actor | `patient_id, department_id, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L37) |
| `POST` | `/insurance/policies` | `create_policy` | db: get_db, actor: insurance_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/insurance_router.py#L61) |
| `GET` | `/insurance/policies/{policy_id}` | `policy_detail` | db: get_db, actor: insurance_actor | `policy_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L70) |
| `PUT` | `/insurance/policies/{policy_id}` | `update_policy` | db: get_db, actor: insurance_actor | `policy_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L84) |
| `POST` | `/insurance/policies/{policy_id}/eligibility` | `eligibility` | db: get_db, actor: insurance_actor | `policy_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L90) |
| `POST` | `/insurance/policies/{policy_id}/release` | `release_policy` | db: get_db, actor: insurance_actor | `policy_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L96) |
| `GET` | `/insurance/claims` | `claims` | db: get_db, actor: insurance_actor | `patient_id, department_id, status, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L102) |
| `POST` | `/insurance/claims` | `create_claim` | db: get_db, actor: insurance_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/insurance_router.py#L131) |
| `GET` | `/insurance/claims/{claim_id}` | `claim_detail` | db: get_db, actor: insurance_actor | `claim_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L140) |
| `POST` | `/insurance/claims/{claim_id}/transitions` | `transition` | db: get_db, actor: insurance_actor | `claim_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L154) |
| `POST` | `/insurance/claims/{claim_id}/corrections` | `correction` | db: get_db, actor: insurance_actor | `claim_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L160) |
| `POST` | `/insurance/claims/{claim_id}/release` | `release_claim` | db: get_db, actor: insurance_actor | `claim_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L166) |
| `POST` | `/insurance/claims/{claim_id}/remittances` | `reconcile` | db: get_db, actor: insurance_actor | `claim_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/insurance_router.py#L172) |

## inventory_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/inventory/locations` | `locations` | db: get_db, actor: inventory_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L35) |
| `GET` | `/inventory/items` | `items` | db: get_db, actor: inventory_actor | `search, category, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L43) |
| `POST` | `/inventory/items` | `create_item` | db: get_db, actor: inventory_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/inventory_router.py#L60) |
| `GET` | `/inventory/items/{item_id}` | `item_detail` | db: get_db, actor: inventory_actor | `item_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L68) |
| `GET` | `/inventory/batches` | `batches` | db: get_db, actor: inventory_actor | `location_id, item_id, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L77) |
| `POST` | `/inventory/receipts` | `receipt` | db: get_db, actor: inventory_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/inventory_router.py#L89) |
| `GET` | `/inventory/batches/{batch_id}` | `batch_detail` | db: get_db, actor: inventory_actor | `batch_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L97) |
| `POST` | `/inventory/batches/{batch_id}/movements` | `movement` | db: get_db, actor: inventory_actor | `batch_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L102) |
| `GET` | `/inventory/movements` | `movements` | db: get_db, actor: inventory_actor | `location_id, limit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L110) |
| `GET` | `/inventory/reports/stock` | `stock` | db: get_db, actor: inventory_actor | `location_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L127) |
| `GET` | `/inventory/discrepancies` | `discrepancies` | db: get_db, actor: inventory_actor | `location_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L132) |
| `POST` | `/inventory/batches/{batch_id}/counts` | `count` | db: get_db, actor: inventory_actor | `batch_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/inventory_router.py#L145) |
| `POST` | `/inventory/discrepancies/{discrepancy_id}/decision` | `decide` | db: get_db, actor: inventory_actor | `discrepancy_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/inventory_router.py#L155) |

## laboratory_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/laboratory/orders` | `queue` | db: get_db, actor: laboratory_actor | `search, order_id, encounter_id, priority, status, limit, offset` | `LaboratoryQueueResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/laboratory_router.py#L42) |
| `GET` | `/laboratory/orders/{order_id}` | `detail` | db: get_db, actor: laboratory_actor | `order_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/laboratory_router.py#L59) |
| `GET` | `/laboratory/orders/{order_id}/final-results` | `final_results` | db: get_db, actor: laboratory_reader | `order_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/laboratory_router.py#L64) |
| `POST` | `/laboratory/orders/{order_id}/transitions` | `transition` | db: get_db, actor: laboratory_actor | `order_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/laboratory_router.py#L69) |
| `POST` | `/laboratory/orders/{order_id}/results` | `create_result` | db: get_db, actor: laboratory_actor | `order_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/laboratory_router.py#L74) |
| `POST` | `/laboratory/orders/{order_id}/results/{result_id}/transitions` | `transition_result` | db: get_db, actor: laboratory_actor | `order_id, result_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/laboratory_router.py#L79) |

## medical_history_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/medical-history/me` | `my_history` | db: get_db, actor: get_current_user | `limit, after, before, cursor` | `HistoryPage` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_history_router.py#L33) |
| `GET` | `/medical-history/patients/{patient_id}` | `patient_history` | db: get_db, actor: get_current_user | `patient_id, limit, after, before, cursor` | `HistoryPage` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_history_router.py#L42) |

## medical_reports_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/medical-reports/my` | `get_my_reports` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L64) |
| `POST` | `/medical-reports/upload` | `upload_existing_report` | db: get_db, current_user: get_current_user, _limiter: rate_limit(max_requests=10, window_seconds=60, prefix='report_upload') | `file, report_title` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L120) |
| `POST` | `/medical-reports/hospital` | `create_hospital_report` | db: get_db, current_user: get_current_user | `data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L210) |
| `GET` | `/medical-reports/doctor/queue` | `get_reports_pending_review` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L267) |
| `GET` | `/medical-reports/patient/{patient_id}` | `get_patient_reports_for_doctor` | db: get_db, current_user: get_current_user | `patient_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L309) |
| `GET` | `/medical-reports/{report_id}/review/revisions` | `get_report_review_revisions` | db: get_db, current_user: get_current_user | `report_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L348) |
| `POST` | `/medical-reports/{report_id}/review/revisions` | `amend_report_review` | db: get_db, current_user: get_current_user | `report_id, payload` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L353) |
| `POST` | `/medical-reports/{report_id}/review` | `review_report` | db: get_db, current_user: get_current_user | `report_id, review_data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L359) |
| `POST` | `/medical-reports/{report_id}/request-review` | `request_report_review` | db: get_db, current_user: get_current_user | `report_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medical_reports_router.py#L414) |

## medication_orders_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/medication-orders` | `create` | db: get_db, actor: medication_actor | `data` | `MedicationOrderResponse` | 201 | [source](../../backend/src/routers/medication_orders_router.py#L45) |
| `GET` | `/medication-orders` | `list_orders` | db: get_db, actor: medication_actor | `patient_id, encounter_id, status, limit, offset` | `MedicationOrderListResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medication_orders_router.py#L50) |
| `GET` | `/medication-orders/{order_id}` | `get_order` | db: get_db, actor: medication_actor | `order_id` | `MedicationOrderResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medication_orders_router.py#L78) |
| `POST` | `/medication-orders/{order_id}/transitions` | `transition` | db: get_db, actor: medication_actor | `order_id, data` | `MedicationOrderResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/medication_orders_router.py#L87) |

## notifications_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/notifications/my` | `get_my_notifications` | db: get_db, current_user: get_current_user | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/notifications_router.py#L11) |
| `PUT` | `/notifications/{notification_id}/read` | `mark_read` | db: get_db, current_user: get_current_user | `notification_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/notifications_router.py#L30) |

## nursing_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/nursing/census` | `census` | db: get_db, actor: nursing_actor | `ward_id, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/nursing_router.py#L37) |
| `GET` | `/nursing/admissions/{admission_id}` | `workspace` | db: get_db, actor: nursing_actor | `admission_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/nursing_router.py#L51) |
| `POST` | `/nursing/admissions/{admission_id}/observations` | `observation` | db: get_db, actor: nursing_actor | `admission_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/nursing_router.py#L56) |
| `POST` | `/nursing/admissions/{admission_id}/notes` | `note` | db: get_db, actor: nursing_actor | `admission_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/nursing_router.py#L62) |
| `POST` | `/nursing/admissions/{admission_id}/plans` | `plan` | db: get_db, actor: nursing_actor | `admission_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/nursing_router.py#L68) |
| `POST` | `/nursing/admissions/{admission_id}/plans/{plan_id}/transitions` | `plan_transition` | db: get_db, actor: nursing_actor | `admission_id, plan_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/nursing_router.py#L74) |
| `POST` | `/nursing/admissions/{admission_id}/plans/{plan_id}/tasks` | `task` | db: get_db, actor: nursing_actor | `admission_id, plan_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/nursing_router.py#L80) |
| `POST` | `/nursing/admissions/{admission_id}/tasks/{task_id}/transitions` | `task_transition` | db: get_db, actor: nursing_actor | `admission_id, task_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/nursing_router.py#L86) |

## password_reset

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/forgot-password` | `forgot_password` | db: get_db, _limiter: rate_limit(max_requests=5, window_seconds=600, prefix='forgot_pw') | `req, request` | `PasswordResetResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/password_reset.py#L46) |
| `POST` | `/verify-otp` | `verify_otp` | db: get_db, _limiter: rate_limit(max_requests=10, window_seconds=60, prefix='verify_otp') | `req` | `PasswordResetResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/password_reset.py#L95) |
| `POST` | `/reset-password` | `reset_password` | db: get_db, _limiter: rate_limit(max_requests=5, window_seconds=600, prefix='reset_pw') | `req` | `PasswordResetResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/password_reset.py#L120) |

## patients_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/patients/search` | `search_patients` | db: get_db, actor: require_patient_management_role | `request` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/patients_router.py#L97) |
| `POST` | `/patients` | `register_patient` | db: get_db, actor: require_patient_management_role | `request` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/patients_router.py#L121) |

## pharmacy_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/pharmacy/prescriptions` | `queue` | db: get_db, actor: pharmacy_actor | `search, prescription_id, priority, status, limit, offset` | `PharmacyQueueResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/pharmacy_router.py#L20) |
| `GET` | `/pharmacy/prescriptions/{order_id}` | `detail` | db: get_db, actor: pharmacy_actor | `order_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/pharmacy_router.py#L40) |
| `POST` | `/pharmacy/prescriptions/{order_id}/transitions` | `transition` | db: get_db, actor: pharmacy_actor | `order_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/pharmacy_router.py#L45) |

## radiology_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/radiology/orders` | `create` | db: get_db, actor: clinician | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/radiology_router.py#L19) |
| `GET` | `/radiology/orders` | `queue` | db: get_db, actor: staff | `search, order_id, encounter_id, modality, body_region, priority, status, limit, offset` | `RadiologyQueueResponse` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/radiology_router.py#L21) |
| `GET` | `/radiology/orders/{order_id}` | `detail` | db: get_db, actor: staff | `order_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/radiology_router.py#L26) |
| `GET` | `/radiology/orders/{order_id}/released-report` | `released` | db: get_db, actor: clinician | `order_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/radiology_router.py#L28) |
| `POST` | `/radiology/orders/{order_id}/transitions` | `transition` | db: get_db, actor: staff | `order_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/radiology_router.py#L30) |
| `POST` | `/radiology/orders/{order_id}/reports` | `report` | db: get_db, actor: staff | `order_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/radiology_router.py#L32) |
| `POST` | `/radiology/orders/{order_id}/reports/{report_id}/transitions` | `report_transition` | db: get_db, actor: staff | `order_id, report_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/radiology_router.py#L34) |

## reports_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `POST` | `/reports/save` | `save_report` | current_user: get_current_user | `report` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L49) |
| `GET` | `/reports/history` | `get_user_history` | current_user: get_current_user | `limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L112) |
| `POST` | `/heart/save` | `save_heart_report` | current_user: get_current_user | `report` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L143) |
| `GET` | `/heart/history` | `get_heart_history` | current_user: get_current_user | `limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L173) |
| `POST` | `/hypertension/save` | `save_htn_report` | current_user: get_current_user | `report` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L194) |
| `GET` | `/hypertension/history` | `get_htn_history` | current_user: get_current_user | `limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L224) |
| `GET` | `/reports/pdf/{report_type}/{report_id}` | `export_report_pdf` | current_user: get_current_user | `report_type, report_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/reports_router.py#L244) |

## workforce_router

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/workforce/departments` | `departments` | db: get_db, actor: workforce_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L58) |
| `GET` | `/workforce/wards` | `wards` | db: get_db, actor: workforce_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L65) |
| `GET` | `/workforce/locations` | `locations` | db: get_db, actor: workforce_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L74) |
| `GET` | `/workforce/staff` | `staff` | db: get_db, actor: workforce_actor | `search, role, department_id, active, limit, offset` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L83) |
| `GET` | `/workforce/staff/{user_id}` | `staff_detail` | db: get_db, actor: workforce_actor | `user_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L152) |
| `GET` | `/workforce/assignments` | `assignments` | db: get_db, actor: workforce_actor | `user_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L161) |
| `POST` | `/workforce/assignments` | `create_assignment` | db: get_db, actor: workforce_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/workforce_router.py#L172) |
| `POST` | `/workforce/assignments/{assignment_id}/change` | `change_assignment` | db: get_db, actor: workforce_actor | `assignment_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L178) |
| `GET` | `/workforce/assignments/{assignment_id}/events` | `assignment_events` | db: get_db, actor: workforce_actor | `assignment_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L185) |
| `GET` | `/workforce/shifts` | `shifts` | db: get_db, actor: workforce_actor | `user_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L195) |
| `POST` | `/workforce/shifts` | `create_shift` | db: get_db, actor: workforce_actor | `data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/workforce_router.py#L209) |
| `POST` | `/workforce/shifts/{shift_id}/change` | `change_shift` | db: get_db, actor: workforce_actor | `shift_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L214) |
| `GET` | `/workforce/shifts/{shift_id}/events` | `shift_events` | db: get_db, actor: workforce_actor | `shift_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L221) |
| `GET` | `/workforce/attendance` | `attendance` | db: get_db, actor: workforce_actor | `user_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L231) |
| `POST` | `/workforce/shifts/{shift_id}/clock-in` | `clock_in` | db: get_db, actor: workforce_actor | `shift_id` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/workforce_router.py#L247) |
| `POST` | `/workforce/attendance/{attendance_id}/clock-out` | `clock_out` | db: get_db, actor: workforce_actor | `attendance_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L253) |
| `POST` | `/workforce/attendance/{attendance_id}/corrections` | `correction` | db: get_db, actor: workforce_actor | `attendance_id, data` | `NOT_VERIFIED` | 201 | [source](../../backend/src/routers/workforce_router.py#L260) |
| `GET` | `/workforce/attendance/{attendance_id}/events` | `attendance_events` | db: get_db, actor: workforce_actor | `attendance_id` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L270) |
| `GET` | `/workforce/corrections` | `corrections` | db: get_db, actor: workforce_actor | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L280) |
| `POST` | `/workforce/corrections/{correction_id}/decision` | `decision` | db: get_db, actor: workforce_actor | `correction_id, data` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/routers/workforce_router.py#L293) |

## api

| Method | Path | Handler | Declared dependency | Signature inputs | Declared response model | Declared status | Source |
|---|---|---|---|---|---|---|---|
| `GET` | `/` | `root` | NOT_VERIFIED (inspect handler) | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/api.py#L210) |
| `GET` | `/health` | `health_check` | db: get_db | `none explicit` | `NOT_VERIFIED` | framework default / NOT_VERIFIED | [source](../../backend/src/api.py#L219) |

Inventory count: 205 statically discovered decorators across 30 source files. Registration and full semantics must be traced through `src/api.py` before release.
