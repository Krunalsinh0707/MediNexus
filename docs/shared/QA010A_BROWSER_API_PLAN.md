# QA-010A low-memory browser/API preparation

Prepared 2026-12-04 from source and offline checks. **Preparation only.** QA-010B and QA-010 remain NOT_STARTED. None of the commands below was used to start a service, connect to PostgreSQL, create fixtures, or run a browser test in QA-010A. QA-010A.1 added offline-verified guarded fixture tooling; QA-010A.2 added an offline-verified one-shot response-loss controller. Their live commands below still require separate QA-010B authorization.

## Offline evidence and stop gates

- Git: `main`, HEAD `8a619f019dddaecfdb8a5ed3da93f4617b888000`, ahead 16, with FE-006/FE-006A/BE-007/README/shared-document changes unstaged. Preserve all of them.
- Windows `Get-Counter '\Memory\Available MBytes'` returned **791 MiB**. `D:\` has **142.26 GiB available** (`System.IO.DriveInfo`). `Get-CimInstance` access was denied and `Get-PSDrive` returned zeroes, so neither is used as resource proof. Recheck memory immediately before each future gate; 791 MiB is insufficient for the proposed PostgreSQL + API + Vite + Chrome stack. A planning floor is 2 GiB available before starting and at least 1 GiB after each step; stop and close only operator-selected applications if below it. Run the browser cases in small batches with one browser window and one DevTools instance. The floor is a conservative test-operations choice, not a measured product requirement.
- Ten existing `postgres.exe` processes and running `postgresql-x64-18` service were observed. `netstat -ano -p tcp` showed only port **5432** listening (PID 11112) among 5432/55432/15432/8000/5173/5174. No process was started or stopped. Do not touch the 5432 service. Offline elevated read-only `pg_ctl -D D:\MediNexus-TestDB\db002\pgdata status` reported **no server running**; `pg_controldata` reported system ID **7713911594975124980**, control state **shut down**. The ordinary sandbox could not read this directory; the two offline commands succeeded with read-only elevation. Connected identity and live row counts are historical QA-009D.2 evidence, not current QA-010A proof.
- Existing `backend/venv/Scripts/python.exe` (Python 3.11.0), `frontend/node_modules/.bin/vite.cmd`, Node v24.16.0, npm.cmd 11.13.0, Chrome and Edge were found. `npm` PowerShell script is blocked by execution policy; use `npm.cmd`. No frontend `.env*` file or local Playwright, Selenium, or browser runner was found in the inspected paths. Manual Chrome DevTools is the available browser path. No install is planned.
- Abort on an unexpected listener, mismatched offline/connected system ID/path/role/revision/schema, nonzero baseline application rows, private credential exposure, external call, default upload/vector-store access, insufficient RAM, or inability to perform scoped cleanup. Preserve state for diagnosis; never reset sequences, truncate tables, migrate, or switch to 5432/55432.

## Source-backed startup configuration

`backend/src/api.py` loads dotenv unless `PYTHON_DOTENV_DISABLED=1`, and its lifespan calls `require_current_schema()` on startup. `HMS_SEED_DEFAULTS` must remain `false` to prevent department/admin seeding. `backend/src/database.py` requires `HMS_DATABASE_URL`; `backend/src/auth.py` requires a nonblank `SECRET_KEY`, uses HS256 and checks the current database role on each authenticated request. Keyed chat requires `HMS_CHAT_HMAC_ACTIVE_VERSION` and `HMS_CHAT_HMAC_KEYS_JSON` with a distinct 32+ byte key. Scheduling needs `HMS_HOSPITAL_TIMEZONE=Asia/Kolkata`. Default CORS origins include `http://localhost:5173`; BE-007 permits `Idempotency-Key` and exposes `Idempotency-Replayed` and `Retry-After` without wildcard settings.

The approved target is PostgreSQL 18.6, `127.0.0.1:15432/medinexus_lab_disposable_test`, system ID `7713911594975124980`, data directory `D:/MediNexus-TestDB/db002/pgdata`, restricted role `medinexus_db002_test`, installed revision `d3e4f5a6b7c8`. Historical final evidence was 104 application tables, 1,081 columns, zero rows; verify independently again before fixtures. The restricted role has the required table/sequence grants in historical evidence, but actual API startup with this role has not been exercised. `scripts/db003_verify.py installed medinexus_db002_test` performs exact connected identity, schema, row, and guard checks using libpq/`PGPASSFILE`; run it before the API. The API's own startup schema check is read-only and must pass. Its SQLAlchemy pool defaults to 10 plus overflow 20; a single Uvicorn worker does **not** bound database connections to one. Keep only one browser client and observe connections. Changing pool behavior requires a separate code review.

No startup scheduler or background worker is registered in `src.api.app` lifespan. The legacy chatbot provider falls back to `OfflineClinicalProvider` without provider keys; the clinical-chat LLM falls back to deterministic templates without `GEMINI_API_KEY`/`OPENAI_API_KEY`. Set `LLM_PROVIDER=offline` and clear provider/SMTP credentials in the isolated process. Do not exercise email/SMS, uploads, CBC indexing, or external integrations. `HMS_UPLOAD_ROOT` can point to a dedicated empty OS-temp directory; the clinical vector store defaults to relative `chroma_db` and has no path configuration, so do not invoke upload/indexing routes or any path that calls it. If a required QA-010 path unexpectedly reaches external I/O or vector storage, stop rather than bypass it in production code. Use a fresh Chrome profile and synthetic accounts only; inspect storage without recording token values.

`frontend/package.json` runs Vite through `npm run dev`. `frontend/src/services/api.js` defaults to `http://127.0.0.1:8000`; set `VITE_API_BASE_URL` explicitly to that value. Serve Vite on `http://localhost:5173` with `--strictPort`, preserving the real cross-origin request. `AuthContext` uses `POST /token`, `GET /users/me`, and localStorage bearer token; the chat operation store uses a six-field metadata-only sessionStorage record. Use one fresh browser profile; do not use an existing signed-in profile or a proxy that hides CORS.

## Proposed future PowerShell gate sequence (not executed)

Use three **separate foreground PowerShell consoles** for database, backend, and frontend. Operators must use their already protected private passfile; never print its contents, paste passwords into a command, or source `.env`. The shell variables below are scoped to each console. Fixture commands use `backend/scripts/qa010b_browser_fixture.py`, prepared and unit-tested offline in QA-010A.1. Its actual database behavior is NOT_VERIFIED and all live steps still require QA-010B authorization.

1. **Offline preflight, console DB:**

   ```powershell
   $qaBin = 'C:\Program Files\PostgreSQL\18\bin'
   $qaData = 'D:\MediNexus-TestDB\db002\pgdata'
   (Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
   [System.IO.DriveInfo]::GetDrives() | Where-Object Name -eq 'D:\' | Select-Object Name,AvailableFreeSpace
   & (Join-Path $qaBin 'pg_ctl.exe') -D $qaData status
   & (Join-Path $qaBin 'pg_controldata.exe') -D $qaData | Select-String 'Database system identifier|Database cluster state'
   netstat -ano -p tcp | Select-String ':(15432|5432|55432|8000|5173|5174)\s'
   ```

   Require exact shut-down state/system ID, free 15432/8000/5173, unrelated 5432 process left untouched, and sufficient RAM. Do not infer safety from port availability alone; check process path/owner and `postmaster.pid` using the DB-002 runbook if anything differs. Do not remove a PID file.

2. **Start only the exact disposable cluster, console DB:**

   ```powershell
   & (Join-Path $qaBin 'pg_ctl.exe') -D $qaData -l 'D:\MediNexus-TestDB\db002\logs\qa010b.log' -o '-h 127.0.0.1 -p 15432' -w start
   ```

   Use the runbook's existing approved low-memory cluster settings. Do not change `postgresql.conf`, register a service, start Docker, or touch the 5432 service. Recheck RAM and port immediately.

3. **Independent connected target check:** In the DB console, set `$env:PGPASSFILE` to the existing protected operator passfile path (obtain interactively; path only, no contents). From `backend/`, set `PYTHON_DOTENV_DISABLED=1`, clear inherited `HMS_DATABASE_URL` and `DATABASE_URL`, then run:

   ```powershell
   .\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_admin
   .\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_test
   ```

   Both must report approved identity, revision, schema and **zero rows**. Check the test-role grants with the disposable harness's read-only guard before any write. Stop on mismatch. The verifier's zero-row gate is for **before fixtures and after cleanup**, not during the test.

4. **Fixture gate:** After both independent zero-row checks and explicit QA-010B approval, use the restricted role and the new guarded tool. The operator must first provide an **existing, protected** artifact directory outside the repository; the tool rejects unknown/broad Windows ACL principals, mismatched path, and symlinks. These process variables apply only to the DB console; the directory and passfile paths are operator inputs, not repository defaults. `PGPASSFILE` must remain private. The tool prompts for three synthetic passwords without echoing them and stores only the manifest allowlist below.

   ```powershell
   Set-Location D:\PROJECTS\MediNexus\backend
   $qaArtifacts = Read-Host 'Approved protected QA-010B artifact directory'
   $env:HMS_QA010B_APPROVED_ARTIFACT_DIR = $qaArtifacts
   $env:PGPASSFILE = Read-Host 'Protected QA passfile path'
   $env:PYTHON_DOTENV_DISABLED = '1'
   Remove-Item Env:HMS_DATABASE_URL,Env:DATABASE_URL -ErrorAction SilentlyContinue
   Remove-Item Env:PGPASSWORD,Env:PGSERVICE,Env:PGOPTIONS -ErrorAction SilentlyContinue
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
   .\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py provision --artifact-dir $qaArtifacts
   Remove-Item Env:HMS_QA010B_PROVISION
   $qaRunId = Read-Host 'Run ID printed by fixture tool'
   .\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --artifact-dir $qaArtifacts --run-id $qaRunId
   ```

   The tool requires the disposable harness's exact URL/role/path opt-ins and a protected passfile outside Git; it rejects inline/inherited PostgreSQL passwords and service/options overrides. It compares the fixed system ID, checks role privileges/membership, revision, full model table/column layout and critical guards, verifies all application rows are empty before insertion, and takes NOWAIT write-blocking table locks for an in-transaction recheck. It inserts only three credentialed synthetic users, one department, and one active doctor with all-day availability; future weekday and canonical `09:00 AM` are in the manifest. A `prepared` manifest is written **before** connection; after commit it becomes `committed`. If any guard or insert fails, the transaction rolls back and the prepared manifest remains for investigation. Do not substitute public registration or ad hoc SQL.

5. **Backend console:** Start a *new* PowerShell process, set private passfile path, then configure process-only variables without printing values:

   ```powershell
   Set-Location D:\PROJECTS\MediNexus\backend
   $env:PGPASSFILE = Read-Host 'Protected QA passfile path'
   $env:PYTHON_DOTENV_DISABLED = '1'
   Remove-Item Env:DATABASE_URL,Env:HMS_FRESH_DATABASE_URL,Env:HMS_DISPOSABLE_LAB_DATABASE_URL -ErrorAction SilentlyContinue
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
   $env:HMS_UPLOAD_ROOT = Join-Path $env:TEMP ('medinexus-qa010b-uploads-' + [guid]::NewGuid().ToString('N'))
   .\venv\Scripts\python.exe -m uvicorn src.api:app --host 127.0.0.1 --port 8000 --workers 1
   ```

   Require the temp upload path to be new/empty and outside repository/private clinical uploads. The ephemeral HMAC key must stay unchanged across any server restart while test operations exist; generate it once per run and retain only in the protected console, or abort/reconcile/clean before restart. The startup schema check must pass. Keep this console foreground; no `--reload`, `run_backend.ps1`, or `0.0.0.0`.

6. **Frontend console:**

   ```powershell
   Set-Location D:\PROJECTS\MediNexus
   $env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
   npm.cmd --prefix frontend run dev -- --host localhost --port 5173 --strictPort
   ```

   Recheck available RAM and listeners. Do not build in parallel with the live stack.

7. **Browser:** Open one Chrome/Edge private test profile at `http://localhost:5173/patient/login`. Use only fixture accounts, one tab for the shared page/drawer cases, DevTools Network (`Preserve log`) and Application storage. Avoid exporting HAR or screenshots containing token/clinical content. Check that the browser sees cross-origin `OPTIONS` and `POST`, not a same-origin proxy.
8. Run the matrix below in small batches; after each batch, use the tool's `verify` command in a separate process/read-only transaction to compare scoped counts, IDs and redacted appointment/message/operation facts, and check available RAM. It prints no clinical bodies, idempotency keys or stored response snapshots. Do not inspect clinical-upload files or real accounts.
9. Stop frontend and backend with `Ctrl+C` in their foreground consoles; verify 5173/8000 listeners gone. Keep the disposable DB running for scoped cleanup.
10. **Cleanup gate:** With backend and Vite stopped, first `verify` the recorded run. The tool locks all model tables NOWAIT, checks that every populated application table and row belongs to the synthetic marker/IDs, then deletes bound IDs in FK-safe order (operation, clinical descendants, conversation, appointment, notification, audit, doctor, department, users). It rejects unrelated or ambiguous rows, uses one transaction, independently verifies zero rows afterward, and only then marks the manifest `cleaned`. It never truncates or resets sequences.

   ```powershell
   .\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py verify --artifact-dir $qaArtifacts --run-id $qaRunId
   $env:HMS_QA010B_CLEANUP = '1'
   .\venv\Scripts\python.exe scripts/qa010b_browser_fixture.py cleanup --artifact-dir $qaArtifacts --run-id $qaRunId
   Remove-Item Env:HMS_QA010B_CLEANUP
   ```

11. Re-run both `db003_verify.py installed ...` roles only after cleanup; require revision `d3e4f5a6b7c8`, 104 tables, 1,081 columns, zero application rows and intact guards. Recheck no active test transactions. The fixture tool's final read-only snapshot also verifies exact identity, guards, and zero rows using the disposable harness.
12. Reconfirm offline/connected cluster identity before **fast-stopping only** `$qaData`:

   ```powershell
   & (Join-Path $qaBin 'pg_ctl.exe') -D $qaData -m fast stop
   & (Join-Path $qaBin 'pg_ctl.exe') -D $qaData status
   & (Join-Path $qaBin 'pg_controldata.exe') -D $qaData | Select-String 'Database system identifier|Database cluster state'
   netstat -ano -p tcp | Select-String ':(15432|8000|5173)\s'
   ```

   Require shut-down control state and no 15432/8000/5173 listener. Leave unrelated PostgreSQL service and files intact. Stop if cleanup failed; preserve the cluster for scoped investigation, and do not claim zero-row closure.

## Minimal synthetic fixture and independent evidence

Create only Patient A and Patient B as credentialed `users` with distinct `@example.test` emails, unique synthetic mobiles, `role='patient'`, and password hashes produced by `src.auth.get_password_hash`; one credentialed doctor `users` row with `role='doctor'`; one `departments` row; one active `doctors` row bound to the doctor user and department, with `availability={'days':'all'}`. Use a unique run marker and a future weekday at least 21 days ahead, with an available canonical `09:00 AM`–`04:30 PM` half-hour slot. No fabricated clinical measurements or report rows are needed for chat; FE-001/003/004/005 display checks should use explicitly empty/partial synthetic API state. If a route requires additional relationships, inspect and amend the reviewed fixture before execution. Never use the application's public `/register` as a fixture generator because it creates uncontrolled credentialed rows.

The QA-010A.1 manifest contains exactly `version`, `run_id`, `state`, `system_id`, `database`, `role`, `ids` (patient A, patient B, doctor user, department, doctor), `fixture_date`, and `slot`. The UUIDv4 run ID deterministically anchors the five high-range IDs; matching synthetic `@example.test` emails and department marker are checked against database rows before cleanup. It contains no password, token, HMAC secret, database credential, clinical text, or response snapshot. The path must be outside Git, match `HMS_QA010B_APPROVED_ARTIFACT_DIR`, have restricted Windows ACLs, and remain available through cleanup. The manifest alone never proves ownership.

The tool's read-only `verify` returns per-table counts and row IDs plus redacted appointment (patient, doctor, date, slot, status), message (ID, conversation, sender type) and completed operation (ID, actor, conversation, type) facts after checking **all** model tables and owned relationships. Compare before/after records in an independent process. Correlating a specific browser key to an operation row, or auditing notification/action details, requires a separately reviewed redacted query; this tool deliberately does not print keys, bodies, operation response JSON, or bearer tokens. A replay or GET must leave counts/IDs unchanged; an expected clinical rejection may commit a chat reply/operation but must not add an appointment. Sequence values may advance and must not be reset. The historical `test_qa009c_persisted.py` fixture/cleanup remains an implementation reference.

## Browser matrix for separately approved execution

For every case, record browser Network request/response status, visible UI state, synthetic fixture marker, and separate read-only database counts where indicated. Clear only the isolated browser profile and scoped fixture records at the end. `POST` cases use a canonical lowercase UUIDv4; do not log bearer values or message bodies.

| Case | Preconditions and browser action | Expected HTTP and UI | Independent DB / cleanup |
|---|---|---|---|
| A login/role | Fixture users present; sign in as A, then try doctor at patient portal. | `/token` then `/users/me` for A; patient page allowed. Doctor portal mismatch blocked; protected chat with no/invalid token denied. | No chat/appointment writes; keep actor IDs for scope checks. |
| B CORS | From `localhost:5173` submit a keyed chat POST and inspect Network/JS-consumed metadata. | `OPTIONS` allows Authorization/Content-Type/Idempotency-Key and origin; POST has readable `Idempotency-Replayed:false`, no-store. No wildcard access. | One operation for A and expected chat effects only. |
| C page creation | A opens `/patient/chat`, creates consultation. | Keyed `POST /clinical-chat/conversations` 200, one visible conversation/welcome or synthetic initial reply. | One conversation, one operation, expected messages/events; no appointment. |
| D drawer message | A opens the shared drawer on existing conversation and sends a synthetic message. | Keyed patient message POST 200; response rendered once. | One patient operation and one patient/assistant effect set. |
| E duplicate/shared state | Double-click submit, switch between page/drawer, navigate away/back. | One logical key/request; UI does not duplicate result or permit competing submission while pending. | Exactly one operation and one effect set for that logical action. |
| F booking/rejection | With doctor/day/slot available, follow chat booking confirmation; then attempt same occupied slot from B or an invalid slot. | Success reports actual requested appointment; expected conflict/rejection is shown as such, never fabricated success. | Exactly one active appointment for doctor/start; rejected path creates none. Chat reply/operation counts checked separately. |
| G same-key retry | Preserve original in-memory payload/key; retry from the UI only when offered. | Identical POST returns 200 with readable `Idempotency-Replayed:true`; changed payload/key reuse returns 409. | No added appointment/message/notification/audit/operation from replay. |
| H simulated lost response | Use reviewed response-stage interception after server response headers for one keyed POST; fail browser delivery. | Browser shows uncertain outcome; no replacement-key auto-submit. Record interception proof separately from server commit proof. | Independent read-only check confirms one committed operation/effects; this is **simulated response loss**, not a genuine transport interruption. |
| I GET reconcile | From H, choose `Check request status`. | Authenticated `GET /clinical-chat/operations/{type}/{key}` 200 with committed snapshot; UI resolves once. B cannot retrieve A's result. | No new clinical effects; actor scope retained. |
| J refresh recovery | Refresh after H while unresolved. | Same six-field operation identity restored; original payload absent and retry disabled; GET available. | No extra operation/effects. |
| K pending/cooldown | Use a reviewed response-stage test interception for `202` plus `Retry-After: 2`, or an actual held operation if safely reproduced. | At most five auto polls; respects Retry-After; manual checks remain after auto budget with 2s cooldown. Distinguish simulated 202 from actual backend lock. | No duplicate write; if actual held lock used, verify final operation state. |
| L same-account logout | With unresolved A metadata, log out then log in as A in same tab. | In-memory clinical state clears; allowed six-field metadata survives and authenticated GET can recover. | No extra effects. |
| M account isolation | With unresolved A metadata, log in as B; allow a delayed A response to arrive. | A metadata purged; B never sees A content or applies stale response; backend denies A operation to B. | B has no A-owned row access/effects. |
| N history races | Load history while POST/reconcile finishes, switch page/drawer, reopen conversation. | Conversation/message IDs appear once; late history cannot erase committed data or revert status. | Row IDs/counts match one committed result. |
| O browser storage | Inspect Application storage before/after pending, logout, account switch. | `sessionStorage` operation record has exactly `key`, `operationType`, `conversationId`, `accountScopeId`, `status`, `createdAt`; no clinical text/response/secret. Auth token stays in existing `localStorage` flow; do not export it. | No DB write. Clear isolated profile at end. |
| P display safety | Visit dashboard, analytics, profile, report details and doctor listing with empty/partial synthetic state. | No fabricated vitals, trends, probabilities, blood group/allergy, doctor assignment/credentials or summary counts. Missing fields show unavailable/empty/error states. | No clinical write; record only synthetic IDs and UI observations. |

## Fault simulation capability and remaining readiness work

QA-010A.2 prepared `frontend/test_tools/qa010a2_cli.js` and its CDP controller outside `src/`. For separately authorized QA-010B only, start a **dedicated visible Chrome/Edge** with `--remote-debugging-address=127.0.0.1 --remote-debugging-port=9223 --user-data-dir=<fresh OS-temp profile>`; verify the listener is loopback only and keep this synthetic profile free of other tabs and real accounts. Do not connect DevTools to an existing signed-in profile. Use the existing gated database/API/Vite startup steps above, including real CORS and exact local origins. Sign in as synthetic patient A and open exactly one `http://localhost:5173/patient/chat` tab for page creation or one `http://localhost:5173/dashboard` tab with the drawer open on an existing conversation for a patient message. The controller accepts exactly one matching tab; it cannot target a deployed origin.

From `frontend/` in a separate foreground console, run **one** command, wait for `Armed`, and submit **one** synthetic UI write within 120 seconds:

```powershell
node test_tools/qa010a2_cli.js --arm --surface page --operation conversation_create
node test_tools/qa010a2_cli.js --arm --surface drawer --operation patient_message
```

Run the two lines in **separate trials**, never together. The page trial targets `POST http://127.0.0.1:8000/clinical-chat/conversations`; the drawer trial targets `POST http://127.0.0.1:8000/clinical-chat/conversations/{numeric-id}/messages`. Only a 200 response with canonical lowercase UUIDv4 `Idempotency-Key`, `Idempotency-Replayed: false`, and `Cache-Control: no-store` is faulted. CDP pauses at response stage after the original POST body/key reached the backend, then `Fetch.failRequest(Failed)` gives the browser a transport-like failure instead of the successful response. The controller claims its one shot before the CDP command, continues any later paused request, and disables interception on success, timeout, `Ctrl+C`, or connection loss. It does not inspect or save bodies, bearer values, response snapshots, or secrets. `Fetch.failRequest` does not independently prove commit.

In each trial, capture the browser's **uncertain** UI state and preserved operation identity without exporting token/key/body values. Before any retry, run the existing independent `backend/scripts/qa010b_browser_fixture.py verify --artifact-dir $qaArtifacts --run-id $qaRunId` from the guarded DB console; compare redacted row IDs/counts with the pre-action snapshot for operation, conversation, patient/assistant messages, appointment, notification, and audit. Review the operation-status GET from the UI (`Check request status`) or a same-key **UI** retry using the preserved original payload; record whether GET resolves the committed result and whether retry returns `Idempotency-Replayed: true`. The replay and GET must add no new clinical effect rows. For refresh recovery, repeat with a fresh operation, refresh while uncertain, verify the six-field metadata and authenticated GET recovery; original payload is absent after refresh, so do not retry from a reconstructed draft. Run page and drawer cases separately, with fresh synthetic operations, and compare independent snapshots after each. The fixture verifier shows redacted effect facts; any need to correlate a specific key or inspect notification/action details requires the separately reviewed redacted query noted above.

Stop the tool with `Ctrl+C` if the wrong tab/request appears or no action will be submitted. Confirm the tool exited and `Fetch.disable` ran; close the dedicated browser profile and remove its OS-temp directory through the approved scoped cleanup procedure after QA-010B. Nothing is persisted by the controller. Its offline mocks show the intended CDP behavior, but actual browser delivery, backend commit, PostgreSQL effects, and genuine network interruption remain **NOT_VERIFIED**. DevTools Offline toggling is timing dependent and cannot prove postcommit loss. A mocked `202` tests polling only, not a held PostgreSQL lock.

**Interruption recovery:** If the tool exits after writing `prepared`, rerun `verify` with the same run ID. A zero-row result indicates no committed fixtures; `cleanup` can mark the manifest cleaned. If all owned fixture rows are present, treat commit acknowledgment as uncertain and inspect the returned IDs before cleanup or continuing. If the manifest is missing/corrupt, ownership mismatches, another row exists, or final zero-row verification fails, stop and preserve the cluster/manifest for independent review; do not invent IDs, delete broadly, or retry provisioning under a new run ID. A failed cleanup transaction leaves the manifest uncleaned; rerun only after diagnosing the cause.

**QA-010B readiness:** NOT_READY as of QA-010A.2. Fixture/cleanup and response-loss tooling are offline UNIT_VERIFIED but have never touched PostgreSQL or a live browser. Latest measured free RAM was about 811 MiB. Recheck target identity, protected artifact ACL, passfile access, restricted-role startup, browser CDP behavior, and resource margins under separate live authorization. No browser/API result is claimed.
