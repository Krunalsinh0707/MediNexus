# INT-001A.2 disposable appointment execution plan

INT-001A.3 reconciliation (2026-12-06): Operator completed the guarded disposable run: protected stdout directly shows 17 passed in 49.08s, stderr empty; reported independent both-role schema/zero-row/privilege/session checks and clean shutdown passed. Original wrapper's `.ExitCode` was blank and is not retrospectively reported as 0. Protected standalone sheet at `D:/MediNexus-TestDB/db002/logs/INT001A2M_manual_execution.md` now uses offline-validated direct .NET Process capture with the same 600-second test bound and protected separate logs. This plan's earlier preflight blockers below are historical. INT-001A is integration verified for the tested disposable scope; browser work and BE-008 remain separate.

INT-001A.2R read-only recovery (2026-12-04): ordinary Codex sandbox account could not access the cluster. Narrow read-only execution as `KRUNALSINH-PC\morik` confirmed the offline system ID `7713911594975124980` and `shut down` control state. Existing protected test passfile metadata was found at `D:/MediNexus-TestDB/db002-private/medinexus_db002_test.pgpass.conf` with operator-only ACL; no contents were opened. RAM remained below 1 GiB (711 MiB on final check). Future live execution still needs separate authorization, the unchanged RAM gate, operator-context access, process-scoped `PGPASSFILE`, and all connected preflight checks. No live retry was made.

Prepared 2026-12-04. INT-001A.2 was authorized, but preflight stopped before startup: 904 MiB available RAM was below the 1 GiB gate; this shell also received access denied for the disposable data directory and had no `PGPASSFILE` path set. No database connection, test, cleanup or shutdown command was executed. On a future authorized attempt, resolve the resource and access/credential gates and recheck all identity and empty-state requirements. Reuse DB-002/DB-003/QA-009 exact-target procedures; never use the unrelated 5432 service.

## Stop gates and commands

Run from PowerShell. First check `git status --short`, available memory, exact offline cluster identity and listeners:

```powershell
$intBin = 'C:\Program Files\PostgreSQL\18\bin'
$intData = 'D:\MediNexus-TestDB\db002\pgdata'
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
& (Join-Path $intBin 'pg_ctl.exe') -D $intData status
& (Join-Path $intBin 'pg_controldata.exe') -D $intData | Select-String 'Database system identifier|Database cluster state'
netstat -ano -p tcp | Select-String ':(15432|5432|55432)\s'
```

Require system ID `7713911594975124980`, clean shutdown, no 15432 listener, and a verified separate 5432 service. If PID or control state differs, stop and apply the DB-002 identity/recovery review; never remove `postmaster.pid`. Require at least **1 GiB available RAM before start and 512 MiB after start** for this one PostgreSQL process plus one bounded two-thread Python runner. These are conservative operating gates, not product requirements. Stop on pressure, unexpected processes, or a path/identity mismatch. Do not start FastAPI, Vite, Docker, or a browser for INT-001A.2.

After separate live authorization, start only this existing native cluster and recheck memory:

```powershell
& (Join-Path $intBin 'pg_ctl.exe') -D $intData -l 'D:\MediNexus-TestDB\db002\logs\int001a2.log' -o '-h 127.0.0.1 -p 15432' -w start
(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue
```

Set `PGPASSFILE` to the existing protected operator file using `Read-Host`; do not display the file or put a password in the URL. Run the independent installed-schema verifier as both approved roles before writes. It must report revision `d3e4f5a6b7c8`, exactly 104 application tables / 1,081 model columns, expected guards and **zero application rows**. The test fixture independently checks schema, role, grants, identity, and zero rows before every test. Do not migrate or provision.

```powershell
Set-Location D:\PROJECTS\MediNexus\backend
$env:PGPASSFILE = Read-Host 'Protected disposable passfile path'
$env:PYTHON_DOTENV_DISABLED = '1'
Remove-Item Env:HMS_DATABASE_URL,Env:DATABASE_URL,Env:PGPASSWORD,Env:PGSERVICE,Env:PGOPTIONS -ErrorAction SilentlyContinue
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_admin
.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_test
```

Only after both preflights pass, set exact test-only variables and run the dedicated module with one pytest worker. `PGPASSFILE` remains process-private. The URL contains no password. The generated signing key is synthetic; no production secret is imported.

```powershell
$env:SECRET_KEY = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$env:HMS_HOSPITAL_TIMEZONE = 'Asia/Kolkata'
$env:HMS_DISPOSABLE_LAB_TESTS = '1'
$env:HMS_DISPOSABLE_LAB_APPROVED_DATABASE = 'medinexus_lab_disposable_test'
$env:HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY = 'D:/MediNexus-TestDB/db002/pgdata'
$env:HMS_DISPOSABLE_LAB_APPROVED_ROLE = 'medinexus_db002_test'
$env:HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID = '7713911594975124980'
$env:HMS_DISPOSABLE_LAB_DATABASE_URL = 'postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test'
$env:HMS_DISPOSABLE_LAB_UPLOAD_ROOT = Join-Path $env:TEMP ('medinexus-db002-uploads-' + [guid]::NewGuid().ToString('N'))
$env:HMS_INT001A_PERSISTED = '1'
.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --maxfail=1 tests/test_int001a_persisted.py
```

Allow at most two concurrent test transactions (the module uses two worker threads and a five-connection pool), with 10-second synchronization waits and 15-second future waits. Observe the runner; stop if a case hangs or fails, preserve diagnostics, and do not blindly rerun. Fixture cleanup deletes only generated patient/doctor/department IDs and independently checks every application table is empty. PostgreSQL sequences may advance and are not reset.

After tests, rerun both independent `db003_verify.py installed` commands above. Require zero rows, unchanged revision/guards, no test connections, and no unrelated rows. If cleanup fails, preserve the cluster and diagnose scoped IDs; never truncate or broadly delete. Shut down **only** this cluster and verify shutdown and unchanged offline ID:

```powershell
& (Join-Path $intBin 'pg_ctl.exe') -D $intData -m fast -w stop
& (Join-Path $intBin 'pg_ctl.exe') -D $intData status
& (Join-Path $intBin 'pg_controldata.exe') -D $intData | Select-String 'Database system identifier|Database cluster state'
netstat -ano -p tcp | Select-String ':(15432|5432)\s'
```

Record actual command outputs and row counts in TEST_RESULTS. Do not mark INT-001 verified until persisted tests and separate browser scope complete. The post-commit exception case is controlled fault injection, not a network interruption or durable reconciliation proof; BE-008 remains outstanding.
