# BE-008 → Antigravity: activation corrections

Date: 2026-12-11. Backend: feature/backend-appointment-reliability, implementation f01f40782a303ef6f7e274a9f0c1bfb8096f12fc. Frontend source inspected read-only at c3dff5c4bd3ecaf698dacf09e3d4527dfb5d8559. FE-008 remains disabled; no frontend implementation was edited. Current native execution evidence is recorded in shared TEST_RESULTS and the BE-008 runbook.

## Exact server evidence and response examples

Examples use illustrative synthetic appointment 18; real operation keys remain canonical lowercase UUIDv4. Normal bearer authentication and current patient/user ownership are mandatory. Both mutation bodies remain unchanged: cancel has no body; reschedule has appointment_date/time_slot only. Keyed responses and reconciliation use Cache-Control: no-store. The server never automatically retries a mutation.

**Committed successful cancellation:** POST /appointments/18/cancel, Idempotency-Key supplied, returns HTTP200 and Idempotency-Replayed:false. Matching replay returns the same body with Idempotency-Replayed:true:

```json
{"id":18,"doctor_id":7,"appointment_date":"2099-12-01 10:30","time_slot":"10:30 AM","status":"CANCELLED"}
```

GET /appointments/operations/appointment_cancel/{key} returns HTTP200:

```json
{"operation_type":"appointment_cancel","appointment_id":18,"outcome":"succeeded","response_status":200,"response":{"id":18,"doctor_id":7,"appointment_date":"2099-12-01 10:30","time_slot":"10:30 AM","status":"CANCELLED"}}
```

**Persisted terminal business rejection:** after an owned appointment is locked and the action savepoint has rolled back, POST /appointments/18/reschedule with an unchanged slot returns HTTP409 and Idempotency-Replayed:false. A matching request replay has Idempotency-Replayed:true and the same HTTP409/body:

```json
{"detail":{"code":"UNCHANGED_SLOT","message":"Select a different slot to reschedule."}}
```

GET /appointments/operations/appointment_reschedule/{key} returns HTTP200, not HTTP409, for that durable historical rejection:

```json
{"operation_type":"appointment_reschedule","appointment_id":18,"outcome":"rejected","response_status":409,"response":{"detail":{"code":"UNCHANGED_SLOT","message":"Select a different slot to reschedule."}}}
```

Terminal rejection status is 400 or 409; allowed codes are INVALID_DATE, INVALID_SLOT, PAST_SLOT, DEPARTMENT_MISMATCH, INVALID_STATE, UNCHANGED_SLOT, DOCTOR_UNAVAILABLE, SLOT_UNAVAILABLE, VISIT_WORKFLOW_REQUIRED. A valid actor/type/appointment-bound GET200 snapshot or a keyed terminal POST response with a valid replay header is durable operation evidence. A failed lookup or a pre-write denial is not that evidence.

**Still executing:** GET returns HTTP202, Retry-After:2:

```json
{"detail":{"code":"OPERATION_IN_PROGRESS","message":"Operation is still being resolved."}}
```

Concurrent same-key POST returns HTTP409 OPERATION_IN_PROGRESS, Retry-After:2. Both remain unresolved; Retry-After paces GET, not automatic POST.

**Nothing currently committed/visible:** GET returns HTTP404:

```json
{"detail":{"code":"NO_COMMITTED_RESULT","message":"No committed result is currently visible; a delayed request may still execute."}}
```

Preserve original metadata/key and action lock. Foreign-account keys return the same non-disclosing no-result. Missing visibility cannot rule out delayed execution; no replacement key or automatic POST is safe.

**Uncertain infrastructure/COMMIT:** keyed POST returns HTTP503, Retry-After:2:

```json
{"detail":{"code":"OPERATION_UNRESOLVED","message":"No terminal result confirmed; reconcile using the original key."}}
```

GET503 OPERATION_UNRESOLVED means lookup unavailable, not mutation failure. Auth expiration is401; role denial403 PATIENT_REQUIRED; missing/foreign appointment404 NOT_FOUND. Key/type validation400 INVALID_IDEMPOTENCY_KEY/INVALID_OPERATION_TYPE. Request validation422. POST503 IDEMPOTENCY_CONFIG_UNAVAILABLE is a pre-write configuration denial for that attempt; on a retry it cannot establish the earlier original outcome. POST409 IDEMPOTENCY_KEY_REUSED is a fingerprint conflict, not permission to discard original uncertainty. Unknown historical HMAC/response schema/body returns503 IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE / UNSUPPORTED_RESPONSE_SCHEMA / RESPONSE_UNAVAILABLE. Read-only GET needs no HMAC configuration, never exposes fingerprints and never executes an action.

## Required corrections in the published frontend

1. **Parse committed business rejections.** In appointmentManagementModel.js, classifyKeyedAppointmentReconcileOutcome around lines1000–1025 accepts only response_status===200 with an appointment snapshot. Add a separately validated terminal rejection branch for GET200: operation_type matches pending type; appointment_id is the expected positive ID; outcome is rejected; response_status is400/409; response is the exact safe detail.code/message shape and the code is in the backend's documented terminal business set. Map that to RECONCILED_REJECTION, preserve its historical nature and require authoritative refresh. Reject unknown/mismatched/malformed envelopes without unlocking. Do not reinterpret GET400/401/403/404/503 as this branch.

2. **Preserve original uncertainty after a manual retry's pre-write/auth/ownership denial.** In classifyKeyedAppointmentMutationOutcome around lines917–953, broad400/403/404/409/422 handling returns CONFIRMED_REJECTION even when isRetryAttempt is true. A retry may be denied before acquiring the original operation lock or matching its fingerprint while an earlier authorized request is delayed or already committed. Without valid durable terminal evidence, retain original metadata/key/frozen payload and UNKNOWN_OUTCOME, distinguish retry-denied text, and do not re-enable writes. Continue treating key reuse/historical-key errors as unresolved. Locally blocked retry/storage/capability errors also cannot prove the earlier operation failed.

3. **Refresh before clearing rejection metadata/unlocking.** In appointmentManagementStore.js around lines1093–1145, the CONFIRMED_REJECTION path calls updateOperationState(appointmentId,null) before awaiting loadAppointments. Retain a refresh-required operation until a successful authoritative GET /appointments/my; persist that marker through refresh failure, reload, same-account sign-in and navigation. Both recovered success and validated terminal rejection require this barrier. Historical snapshots must never replace newer list data. Follow the same rule in the RECONCILED_REJECTION path around lines1838 onward.

Retain existing bounds: 15s keyed mutation timeout, no automatic POST retries, at most five automatic reconciliation GETs, at most20 unresolved operations, original key/frozen payload for manual retry, metadata-only account-scoped browser storage and disabled VITE_ENABLE_BE008_APPOINTMENT_RECOVERY. Different keys are independent; no cross-tab exactly-once guarantee exists.

## Required frontend regression scenarios

- GET200 succeeded historical snapshot followed by a newer appointment list: newer state wins; no unlock before successful refresh.
- GET200 rejected, response_status409/UNCHANGED_SLOT or SLOT_UNAVAILABLE: recognized as durable terminal rejection; no clinical mutation inferred; refresh barrier enforced.
- GET200 rejected with status400, and malformed/unknown code, wrong appointment_id/type, extra sensitive fields or malformed response: valid cases resolve only after refresh; invalid cases stay locked.
- GET202/Retry-After, GET404 NO_COMMITTED_RESULT and GET400/401/403/503: metadata preserved and original operation never labeled terminal rejection; no automatic POST.
- Manual original-key retry403/404/400/422 or local contract/storage failure after earlier uncertainty: original entry remains recoverable and conflicting writes remain blocked. First-attempt rejection and uncertain-retry denial must be distinguished.
- Keyed terminal POST rejection with Idempotency-Replayed:true/false and valid business code: validate durable evidence; failed authoritative refresh must preserve refresh_required across reload.
- Authoritative refresh failure after either rejection path: no metadata clearing/unlock; successful later refresh releases only that resolved operation.
- Same-key mismatch409/key reuse and503 historical/schema/body failures: do not generate replacement keys or claim failure of the original mutation.
- Account/role switching: retain isolation, never expose another actor's operation; same-account recovery works under the reviewed storage policy.

Backend references: src/appointment_operations.py snapshot/execute_keyed/reconcile; routers/appointments_router.py _direct_mutation/get_appointment_operation; tests/test_be008_persisted.py cancellation visibility/isolation, historical reschedule/rejection, atomic failures, committed response loss, same-key and different-key concurrency, slot/key conflicts; tests/test_be008_operations.py HTTP/status/HMAC/header/error/replay contracts. Native tests call real database transactions with synthetic actors; they do not establish browser behavior or full deployed bearer-auth E2E. Combined synthetic browser/API verification and review are required before activation.
