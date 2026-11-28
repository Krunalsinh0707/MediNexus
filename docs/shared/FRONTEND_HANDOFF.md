# Frontend handoff

Purpose: persistent Antigravity-to-Codex frontend handoff. Owner: Antigravity; coordinator reconciles shared status. Updated: 2026-11-28. Source: [routes](../../frontend/src/App.jsx), [patient dashboard](../../frontend/src/pages/patient/PatientDashboard.jsx), [dashboard hook](../../frontend/src/hooks/useDashboard.js), [appointments](../../frontend/src/pages/patient/Appointments.jsx), [API client](../../frontend/src/services/hospitalService.js). Related: [contracts](API_CONTRACTS.md), [tasks](REMAINING_TASKS.md), [integration](INTEGRATION_TRACKER.md). Verification: source inspection only; no frontend tests or browser checks ran for DOC-001.

## Current state

Source implements protected workspaces for patient, doctor, admin and departments, plus module services and pages. Patient dashboard currently contains fixed fallback measurements and simulated trend/confidence values. Direct patient appointment cancellation/rescheduling controls are absent from the inspected page; backend contract needs BE-002 review. Existing frontend modified/untracked files are user work; ownership does not authorize overwriting them.

| Item | State | Evidence / next action |
|---|---|---|
| Current task | FE-001 proposed, NOT_STARTED | Remove fabricated clinical display data and show unavailable state. |
| Subsequent task | FE-002 BLOCKED | Await verified cancellation/rescheduling contract from BE-002. |
| Frontend tests | NOT_VERIFIED this session | `frontend/package.json` has lint/build and focused Node test scripts; run only when authorized. |
| API dependencies | PARTIAL | `hospitalService.js` appointment calls; confirm response/error mapping in [API contracts](API_CONTRACTS.md). |
| Design decision | PENDING | Patient-facing unavailable data presentation; preserve units, timestamps, provenance. |

## Handoff FE-H001

- **Date / task / from / to / status:** 2026-11-28 / FE-001 / ChatGPT / Antigravity / PROPOSED.
- **Summary / files changed:** Remove fixed vitals, simulated trends and artificial confidence presentation. No application files changed by DOC-001.
- **API dependencies / required action:** Inspect real dashboard response and render missing fields as unavailable; request backend provenance contract if needed.
- **Acceptance criteria:** No patient-facing measurement or score without source data; preserve real value, unit, time and source; empty/error states work.
- **Tests executed / limitations / blockers:** None in DOC-001; source evidence only. Backend data provenance may need agreement.

## Handoff protocol

After FE-001, record exact diff and tests, update task status and [integration tracker](INTEGRATION_TRACKER.md). For FE-002, read BE-002 contract and error behavior before editing patient controls. Do not edit backend application code; send a contract request through [backend handoff](BACKEND_HANDOFF.md).
