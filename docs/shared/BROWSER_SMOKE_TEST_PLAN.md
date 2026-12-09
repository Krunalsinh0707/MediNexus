# MediNexus Final Browser Smoke-Test Plan

Purpose: define the end-to-end browser verification plan to execute in GitHub Codespaces before final academic submission. Owner: Antigravity (`QA-BATCH-04A`, 2026-12-10). Related: [Deployment Guide](DEPLOYMENT_GUIDE.md), [Demo Guide](DEMO_GUIDE.md), [INT-001B Plan](INT001B_BROWSER_API_PLAN.md), [QA-010A Plan](QA010A_BROWSER_API_PLAN.md), [TEST_RESULTS](TEST_RESULTS.md).

> **Verification Honesty Rule:** All live browser E2E checks listed in Section 3 are currently **`NOT_VERIFIED` / `NOT_STARTED`** unless backed by a recorded live Codespaces run. Offline unit tests (`node --test`), ESLint, Vite production build, and disposable PostgreSQL persisted backend tests do **not** substitute for live browser execution.

---

## 1. Verified vs. Planned Verification Status

| Scope | Current Status | Evidence Basis |
|---|---|---|
| Backend isolated unit/regression & disposable PostgreSQL (`BE-006`/`QA-009`, `DB-003`, `INT-001A`, `CLOUD-006`, `QA-BATCH-01A`, `QA-BATCH-02`) | **UNIT_VERIFIED / INTEGRATION_VERIFIED** *(disposable DB scope only)* | Recorded in [TEST_RESULTS](TEST_RESULTS.md) |
| Frontend JS view-models, stores, recovery logic, ESLint, Vite production build | **UNIT_VERIFIED** *(offline Node tests only)* | Recorded in [TEST_RESULTS](TEST_RESULTS.md) |
| Synthetic demo seed guard & schema alignment (`test_seed_synthetic_demo.py`) | **UNIT_VERIFIED** *(offline; seed not executed against DB)* | Recorded in [TEST_RESULTS](TEST_RESULTS.md) |
| Docker Compose static config, live container runtime, live Nginx `/api/` proxy | **`NOT_VERIFIED` (runtime)** | Config audited statically; Codespaces runtime pending |
| Live Chromium / Chrome DevTools browser E2E workflows (Matrices 1–13 below) | **`NOT_STARTED` / `NOT_VERIFIED`** | Pending Codespaces browser execution |

---

## 2. Minimum Browser Installation Requirements (GitHub Codespaces)

To avoid bloating `frontend/package.json` or exhausting laptop RAM, run browser verification in **GitHub Codespaces** with a minimal headless/CDP-capable Chromium installation:

1. **System packages (Ubuntu/Debian Codespace):**
   - Option A (Playwright Chromium binary without adding npm deps to repo):
     `npx --yes playwright install chromium` and `sudo npx --yes playwright install-deps chromium` (or `apt-get install -y chromium` / `google-chrome-stable` if available).
   - Required shared libraries when running Chromium headless on Debian/Ubuntu: `libnss3`, `libnspr4`, `libatk1.0-0`, `libatk-bridge2.0-0`, `libcups2`, `libdrm2`, `libxkbcommon0`, `libxcomposite1`, `libxdamage1`, `libxfixes3`, `libxrandr2`, `libgbm1`, `libasound2t64` (or `libasound2`), `libpango-1.0-0`, `libcairo2`.
2. **CDP Launch Flags for Test Tools (`frontend/test_tools/`):**
   - Launch Chromium with a dedicated temporary `--user-data-dir=/tmp/medinexus-cdp-profile` and `--remote-debugging-port=9223 --remote-debugging-address=127.0.0.1` (for `qa010a2_response_loss.js` / `int001b_appointment_response_loss.js`).
   - Keep **one browser window and one DevTools/CDP tab** during response-loss trials.
3. **Resource Gate:** Confirm at least `>= 2,048 MiB` free RAM before starting PostgreSQL + FastAPI + Vite + Chromium (`free -m` in Codespaces).
4. **Precondition:** Initialize a fresh Codespaces PostgreSQL database at Alembic head `d3e4f5a6b7c8` and seed synthetic demo accounts via `backend/scripts/seed_synthetic_demo.py` (using an external `0600` credentials file).

---

## 3. Browser Smoke-Test Matrix (Planned — `NOT_VERIFIED`)

Execute each case against `http://localhost:5173` (Vite `/api` proxy -> `127.0.0.1:8000`) and then repeat key checks against Docker Compose Nginx (`http://localhost:<FRONTEND_PORT>` -> `/api/`).

| ID | Workflow Area | Actor(s) | Verification Steps & Expected Result |
|---|---|---|---|
| **SM-01** | **Authentication & Authorization** | All roles + unauthenticated | Log in at `/patient/login`, `/doctor/login`, `/admin/login` with synthetic accounts; verify `/api/users/me` role hydration, 401 redirect on expired/cleared token, cross-portal route guard rejection (`/admin` blocked for patient, `/doctor` blocked for patient), and logout clearing token + in-memory clinical state. Check password reset UI flow (`ForgotPassword` -> `VerifyOTP` -> `ResetPassword` retaining 6-digit OTP in tab memory). |
| **SM-02** | **Appointment Booking, Cancellation & Rescheduling** | `patient_1`, `doctor_card`, `doctor_genmed` | On `/appointments` and `/doctors`, verify registration IDs are absent from public `/doctors` list; book a future 30-min slot; cancel a `REQUESTED` appointment (`CancelAppointmentModal`); reschedule another `REQUESTED` appointment (`RescheduleAppointmentModal` loading fixed `doctor_id` slots); verify `CONFIRMED` appointment linked to encounter blocks direct cancel/reschedule with clear backend `eligibility_reason`. Reload page and confirm persisted DB state. |
| **SM-03** | **Encounter Workflows** | `doctor_genmed`, `doctor_card`, `patient_1` | Confirm pending appointment -> check in patient (`CHECKED_IN`) -> start encounter (`IN_PROGRESS`) -> record vitals, allergy review (`NO_KNOWN`), diagnosis, and consultation note -> complete encounter -> verify direct appointment `COMPLETED` is blocked before encounter completion and succeeds via encounter completion. |
| **SM-04** | **Medical Report Upload & OCR** | `patient_1`, `doctor_card` | Upload valid synthetic PDF (`<= 10 MB`) and PNG/JPEG image; verify rejected >10 MB file (HTTP 413) and spoofed extension/magic-byte file (HTTP 400); inspect `OCR_EXTRACTED` / `UPLOADED` state, extracted parameter provenance, and explicit unavailable display for unmeasured fields. |
| **SM-05** | **Original Report & PDF Retrieval** | `patient_1` | Retrieve legacy PDF export via `GET /reports/pdf/{type}/{id}` (confirm binary PDF download and JSON error-blob handling on 404/500); verify `ReportDetailModal` does not leak raw server filesystem `file_path` and handles original-file capability gating safely (note `feature/frontend-report-workflow` integration if merged). |
| **SM-06** | **Signed Review & Amendment Workflows** | `doctor_card`, `patient_1` | Request review (`POST /medical-reports/{id}/request-review`), sign initial review (`POST /medical-reports/{id}/review`), submit an append-only signed amendment (`POST /medical-reports/{id}/review/revisions` with `expected_revision_number` & `amendment_reason`), verify patient sees read-only latest revision and audit history without overwriting original review. |
| **SM-07** | **Emergency Requests** | `patient_1`, `emerg_doctor`, `doctor_card` | Submit emergency request from `/emergency` with explicit urgency (`HIGH`) and symptoms (verify duplicate-submit lock); log in as `emerg_doctor` on `/emergency/queue`, claim/assign and advance status (`REQUESTED -> ASSIGNED -> IN_REVIEW`); log in as ordinary `doctor_card` and verify queue shows only requests assigned to `doctor_card`; verify patient cannot open `/emergency/queue` and staff cannot submit `/emergency/request`. |
| **SM-08** | **Patient & Clinician Chatbot** | `patient_1`, `doctor_card` | Patient creates conversation and sends message from both `/chat` (`PatientChatPage`) and `ChatbotDrawer`; verify `Idempotency-Key` header, `200` reply (offline clinical template when LLM keys are unset), deduplicated IDs, and 6-field nonclinical `sessionStorage` metadata only. Clinician opens `/doctor/chat`, inspects routed inbox/timeline, and posts reply without sending patient `Idempotency-Key`. |
| **SM-09** | **Research ML Workspace** | `hospital_admin`, `doctor_card`, `patient_1` | Verify `/admin/models` shows `status: "Unavailable"` with `null` metrics (zero fabricated accuracy/AUC). If `feature/frontend-research-ml` is merged for demo, verify `/ml-studio` (or `/research-ml`) blocks patients, displays disabled-backend boundary (`503`/unavailable inference), shows held-out evaluation disclaimer, and never auto-saves predictions to patient clinical records. |
| **SM-10** | **Department Operations** | `lab_staff`, `rad_staff`, `pharm_staff`, `nurse_staff`, `inventory_staff`, `billing_staff`, `hospital_admin` | Open each workspace: **Lab** (accept `DEMO-LAB-CBC`, collect specimen, verify missing reference-range notice); **Radiology** (accept/schedule `DEMO-RAD-CXR`, verify `PACS unavailable` banner); **Pharmacy** (view `DEMO-MED-001`, confirm dispensing remains disabled); **Nursing/Inpatient** (view `DEMO-WARD-A` / `101-A`); **Inventory** (view `DEMO-PHARM-LOC` / `DEMO-LOT-2026A`); **Billing & Insurance** (inspect `DEMO-INV-2026-0001` manual payment & masked `DEMO-INS` policy); **Workforce** (inspect staff/shifts/attendance as `hospital_admin`). |
| **SM-11** | **Mobile Responsiveness** | Patient & Doctor | Test at `375x812` (mobile), `768x1024` (tablet), and `1280x800` (desktop): verify collapsible sidebar/drawer, non-overlapping headers, scrollable data tables, and accessible touch targets across dashboards, appointments, and emergency forms. |
| **SM-12** | **Keyboard Accessibility** | Patient & Doctor | Navigate portals using `Tab` / `Shift+Tab` / `Enter` / `Escape`: verify `CancelAppointmentModal`, `RescheduleAppointmentModal`, `ReportDetailModal`, and decline dialogs trap focus, close on `Escape`, restore focus to trigger, and announce errors via `role="alert"`. |
| **SM-13** | **Error & Response-Loss Handling** | `patient_1` | (a) Arm `frontend/test_tools/qa010a2_cli.js` for one-shot `response_loss` on `patient_message`, trigger send, confirm `Check request status` reconciles committed message without duplicate write. (b) Arm `frontend/test_tools/int001b_appointment_response_loss_cli.js` for `cancel` (`response_loss`) and `reschedule` (`server_503`), confirm conflicting controls remain locked until reconciled via `GET /appointments/my`, and confirm browser refresh clears in-memory appointment lock cleanly. (c) Stop backend briefly and confirm actionable `503`/network alerts with retry buttons (never silent empty states). |

---

## 4. Recording Live Results

After executing the smoke test in Codespaces:
1. Capture exact commands, Chromium version, container/process logs (with secrets redacted), and pass/fail counts per `SM-01`..`SM-13`.
2. Update [TEST_RESULTS](TEST_RESULTS.md), [PROJECT_STATUS](PROJECT_STATUS.md), [INTEGRATION_TRACKER](INTEGRATION_TRACKER.md), and [SESSION_CONTEXT](SESSION_CONTEXT.md).
3. Clean up temporary `/tmp/medinexus-cdp-profile` and ephemeral demo credentials files before closing the session.
