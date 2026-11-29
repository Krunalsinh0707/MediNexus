# DB-002B disposable PostgreSQL: proposed execution runbook

Status: **PREPARATION ONLY** (2026-11-29). No command below has been executed. Each lettered gate requires separate operator authorization. DB-001 and QA-009 remain unverified.

## Preferred native PostgreSQL 18.6 cluster (DB-002B native revision)

The operator selected a separate native cluster because Docker Desktop competes for limited RAM. Docker remains a deferred option below, not a deployment change. Use installed binaries at `C:\Program Files\PostgreSQL\18\bin`; data `D:\MediNexus-TestDB\db002\pgdata`; logs `D:\MediNexus-TestDB\db002\logs`; private credentials in an operator-owned directory outside Git; database `medinexus_lab_disposable_test`; roles `medinexus_db002_admin`, `medinexus_db002_owner`, `medinexus_db002_test`; `127.0.0.1:55432` both as host endpoint and server port. Never register a Windows service or touch an existing cluster. At preparation time, the proposed data/log directories did not exist and no listener was reported on port 55432. Recheck at every gate.

Commands below are **proposals requiring approval at each gate**, not instructions to run as part of this preparation. Execute from a private PowerShell session. Keep generated passwords and `PGPASSFILE` outside Git with ACLs limited to the operator account. Do not echo, log or pass passwords as arguments. Stop if any preflight differs.

**Gate A — directory and port preflight; no cluster mutation.** Resolve and inspect each path before proceeding; require the exact new paths to be absent, no `postmaster.pid`, and no listener on 55432. Inspect local PostgreSQL service/process command lines and data directories to establish no overlap. Record the Windows account that will own the new cluster.

```powershell
$db002Bin = 'C:\Program Files\PostgreSQL\18\bin'
$db002Root = 'D:\MediNexus-TestDB\db002'
$db002Data = Join-Path $db002Root 'pgdata'
$db002Logs = Join-Path $db002Root 'logs'
@($db002Data, $db002Logs) | ForEach-Object { [pscustomobject]@{Path=$_; Exists=Test-Path -LiteralPath $_} }
Get-NetTCPConnection -LocalPort 55432 -State Listen -ErrorAction SilentlyContinue
Get-CimInstance Win32_Service | Where-Object { $_.Name -like '*postgres*' } | Select-Object Name,PathName,StartName
Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'postgres.exe' } | Select-Object ProcessId,CommandLine
```

**Gate B — private credentials and cluster initialization.** Create `pgdata`, `logs`, and private credential files only after verifying their resolved targets. Use a cryptographically random maintenance password written to a restricted file without printing it. Use the same restricted password file with `initdb --pwfile`; require SCRAM for both host and local auth. Do not select trust. Confirm `pg_hba.conf` rules before startup. Proposed low-memory settings retain fsync and durability: `shared_buffers=32MB`, `work_mem=2MB`, `maintenance_work_mem=32MB`, `max_connections=15`, `max_parallel_workers=0`, `max_parallel_workers_per_gather=0`, `jit=off`, `listen_addresses='127.0.0.1'`, `port=55432`. Check that `max_connections=15` suffices for each approved concurrency test; run those tests serially at suite level.

```powershell
# After verifying all resolved paths, use a private directory outside Git.
$db002Private = 'D:\MediNexus-TestDB\db002-private'
$db002Operator = [Security.Principal.WindowsIdentity]::GetCurrent().Name
New-Item -ItemType Directory -Path $db002Private -ErrorAction Stop
icacls $db002Private /inheritance:r /grant:r "$($db002Operator):(OI)(CI)F"
New-Item -ItemType Directory -Path $db002Data,$db002Logs -ErrorAction Stop
$db002PasswordFile = Join-Path $db002Private 'admin-password.txt'
$db002Password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
[IO.File]::WriteAllText($db002PasswordFile, $db002Password)
Remove-Variable db002Password
& (Join-Path $db002Bin 'initdb.exe') -D $db002Data -U medinexus_db002_admin --encoding=UTF8 --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=$db002PasswordFile
$db002Settings = @'
shared_buffers = 32MB
work_mem = 2MB
maintenance_work_mem = 32MB
max_connections = 15
max_parallel_workers = 0
max_parallel_workers_per_gather = 0
jit = off
listen_addresses = '127.0.0.1'
port = 55432
'@
Add-Content -LiteralPath (Join-Path $db002Data 'postgresql.conf') -Value $db002Settings
```

**Gate C — start this cluster only.** Verify the data-directory ACL and owner, `pg_hba.conf` SCRAM rules, and exact config first. Start using the data path, no Windows service registration. The log file must be under the approved `logs` directory. Stop immediately on unexpected port, process owner, or data directory.

```powershell
& (Join-Path $db002Bin 'pg_ctl.exe') -D $db002Data -l (Join-Path $db002Logs 'postgres.log') -o '-h 127.0.0.1 -p 55432' start
Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'postgres.exe' -and $_.CommandLine -like "*$db002Data*" } | Select-Object ProcessId,CommandLine
$db002Processes = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'postgres.exe' -and $_.CommandLine -like "*$db002Data*" }
$db002Processes | ForEach-Object { [pscustomobject]@{ProcessId=$_.ProcessId;Owner=(Invoke-CimMethod -InputObject $_ -MethodName GetOwner).User} }
```

**Gate D — identity, database, and roles.** Independently inspect `pg_controldata.exe -D $db002Data` for the system identifier and compare the running process owner, command line, `postmaster.pid`, and exact port. Use a private `PGPASSFILE` (Windows `pgpass.conf` format, restricted ACL) for `psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55432 -U medinexus_db002_admin -d postgres`; never paste passwords. First transaction must be read-only and confirm `current_database()`, `current_user`, `inet_server_addr()`, `inet_server_port()`, `current_setting('data_directory')`, and `pg_control_system().system_identifier`. Record the approved system ID outside Git. Only then separately authorize `CREATE ROLE medinexus_db002_owner LOGIN ...`, `CREATE ROLE medinexus_db002_test LOGIN ...`, and `CREATE DATABASE medinexus_lab_disposable_test OWNER medinexus_db002_owner` through reviewed SQL. Use interactive `\password` for role passwords so secrets are not in SQL files or shell history. Grant the test role only required DML/sequence rights after schema creation and `EXECUTE` on `pg_catalog.pg_control_system()` for identity checks; no superuser, CREATEDB, CREATEROLE, or replication rights. Do not connect to or modify an existing application database.

```powershell
& (Join-Path $db002Bin 'pg_controldata.exe') -D $db002Data
$env:PGPASSFILE = Join-Path $db002Private 'pgpass.conf'
& (Join-Path $db002Bin 'psql.exe') -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55432 -U medinexus_db002_admin -d postgres
# In that approved psql session, first use BEGIN READ ONLY and identity SELECTs.
# After a separate role/database approval: CREATE ROLE for owner and test,
# use interactive \password for each, then CREATE DATABASE with owner.
```

**Gate E — guarded fresh bootstrap.** Approve only after an exact-target, read-only emptiness preflight for the new database and owner role. In an isolated process set `PYTHON_DOTENV_DISABLED=1`, remove inherited `HMS_DATABASE_URL` and `DATABASE_URL`, and set `HMS_FRESH_DATABASE_URL` to the exact `127.0.0.1:55432/medinexus_lab_disposable_test` owner-role URL using private credential handling. From `backend/`, run `.\venv\Scripts\python.exe scripts/bootstrap_fresh_db.py --confirm-empty`. The bootstrap stamps sole source head `c0d1e2f3a4b5` directly; it does not replay the slot-guard migration preflight. Before any test write, use a separate read-only connection to verify the head, table/column layout, canonical appointment constraint, partial unique doctor/start index, identity/review triggers and functions, and zero application rows. Refuse any mismatch.

```powershell
# In an approved, isolated backend PowerShell process only:
$env:PYTHON_DOTENV_DISABLED = '1'
Remove-Item Env:HMS_DATABASE_URL,Env:DATABASE_URL -ErrorAction SilentlyContinue
# Set HMS_FRESH_DATABASE_URL from the private credential source without echoing it.
.\venv\Scripts\python.exe scripts/bootstrap_fresh_db.py --confirm-empty
# Then use psql -X -v ON_ERROR_STOP=1 with the exact host, port, database,
# and owner role for a separate BEGIN READ ONLY schema verification transaction.
```

**Gate F — synthetic test writes.** Approve QA-009 cases separately. Require `HMS_DISPOSABLE_LAB_TESTS=1`, approved database/test role/system ID/data directory, `PYTHON_DOTENV_DISABLED=1`, and a unique `medinexus-db002-uploads-*` temp root. Clear application database URL variables. Use only synthetic records. The outer-rollback harness checks row fingerprints but does not establish committed state; reviewed committed tests must compare results with an independent read-only connection after transaction completion. External AI/email/SMS and secondary connections remain blocked. Check sequence movement independently.

**Gate G — stop and later teardown.** After tests, independently recheck the data directory, `postmaster.pid`, process command line/owner, port and approved system ID. Stop only this cluster: `& (Join-Path $db002Bin 'pg_ctl.exe') -D $db002Data -m fast stop`. Removal of `D:\MediNexus-TestDB\db002` and private credentials requires a **separate destructive approval**, a fresh resolved-path/identity check, and an explicit retention decision. Never use a broad recursive delete or affect an existing service. No command in this gate is authorized by the current task.

```powershell
# Only after the separately approved stop and destructive teardown gates:
& (Join-Path $db002Bin 'pg_ctl.exe') -D $db002Data -m fast stop
$db002Resolved = (Resolve-Path -LiteralPath $db002Root).Path
if ($db002Resolved -ne 'D:\MediNexus-TestDB\db002') { throw 'Wrong teardown directory' }
if (Test-Path -LiteralPath (Join-Path $db002Data 'postmaster.pid')) { throw 'Cluster may still be running' }
if (Get-NetTCPConnection -LocalPort 55432 -State Listen -ErrorAction SilentlyContinue) { throw 'Port still active' }
# Reconfirm process ownership and approved system identifier before this final line.
Remove-Item -LiteralPath $db002Resolved -Recurse -Force
```

## Deferred Docker option

## Exact target and prerequisites

Preferred image: official `postgres:18.6`, pinned to a reviewed immutable digest before use (`postgres:18.6@sha256:<approved-digest>`). Image presence and digest are unknown because the local Docker daemon was unavailable. Inspect the local image's PostgreSQL 18 entrypoint and `PGDATA` before approving the mount. PostgreSQL 18's parent persistent mount is `/var/lib/postgresql`, with versioned data underneath; **do not mount only `/var/lib/postgresql/data`**.

Container `medinexus-db002-postgres`; volume `medinexus-db002-pgdata`; database `medinexus_lab_disposable_test`; published `127.0.0.1:55432:5432`; maintenance role `medinexus_db002_admin`; schema owner `medinexus_db002_owner`; test role `medinexus_db002_test`; Alembic head `c0d1e2f3a4b5`. Label both Docker resources `org.medinexus.task=DB-002` and `org.medinexus.disposable=true`. Never reuse a resource with a conflicting name or label. Confirm Docker context is `default` with endpoint `npipe:////./pipe/docker_engine`, Linux engine OS, free port, and absence of named container/volume before creation. Do not query a remote context.

Keep private files outside Git under an operator-approved ACL-restricted directory, for example `D:\MediNexus-DB002-private`. Generate independent random passwords locally; never place them in a command argument, shell history, Git, logs, or a Docker environment value. Store the maintenance password in a private file and pass `POSTGRES_PASSWORD_FILE` with a **read-only bind mount**. Docker inspect will show the secret file path, not its content. PostgreSQL client authentication should use a separate private `PGPASSFILE`. Limit file permissions to the operator and container runtime identity. Confirm Windows-to-Linux bind-mount access and image support for `POSTGRES_PASSWORD_FILE` before gate B. Use a unique temporary upload root under the OS temp directory named `medinexus-db002-uploads-<run-id>`; never use application upload roots.

## Approval gates and proposed commands

Commands are templates for a reviewed PowerShell session. Fill the digest and private paths in an operator-held run sheet. Do not paste passwords or print environment values. Stop on any failed identity or emptiness check.

**A — image download (only if required).** Approve the image digest and `docker pull postgres:18.6@sha256:<approved-digest>`. First use read-only `docker image inspect postgres:18.6` and check its digest and PostgreSQL 18 data directory behavior. Pulling is separately authorized.

**B — container and volume.** Recheck local context, daemon OS, exact name conflicts, port 55432, and free disk. Approve `docker volume create --label org.medinexus.task=DB-002 --label org.medinexus.disposable=true medinexus-db002-pgdata`. Approve `docker run --name medinexus-db002-postgres --label org.medinexus.task=DB-002 --label org.medinexus.disposable=true --publish 127.0.0.1:55432:5432 --mount type=volume,source=medinexus-db002-pgdata,target=/var/lib/postgresql --mount type=bind,source=<private-maintenance-password-file>,target=/run/secrets/db002-admin-password,readonly --env POSTGRES_USER=medinexus_db002_admin --env POSTGRES_DB=medinexus_lab_disposable_test --env POSTGRES_PASSWORD_FILE=/run/secrets/db002-admin-password --detach postgres:18.6@sha256:<approved-digest>`. Verify `docker inspect` labels, mount source, immutable image ID, loopback port and container ID. Independently record the PostgreSQL system identifier from a read-only query after gate C; do not infer ownership from a database name alone.

**C — database and roles.** Separately approve connection to this container only. Use `psql` with `PGPASSFILE`, `-X`, `ON_ERROR_STOP=1` and an explicit host `127.0.0.1`, port `55432`, database and role. In a read-only transaction confirm current database, server/internal port `5432`, role, and system identifier (`pg_control_system()`); compare with Docker container identity and private approval record. Confirm the database is new/empty. Create `medinexus_db002_owner` and `medinexus_db002_test` with separate passwords from private files using a reviewed SQL script that avoids command-line secret values. Grant the owner only the needed schema creation rights; grant the test role only required table/sequence DML and `EXECUTE` on `pg_control_system()` for the identity guard. No superuser, CREATEDB, CREATEROLE, or replication privileges for the test role. Keep maintenance credentials outside test processes. If the image entrypoint has already created the named database, do not issue a second `CREATE DATABASE`.

**D — fresh schema bootstrap.** Approve a dedicated exact-target preflight before using the broad `scripts/bootstrap_fresh_db.py` guard. Require an empty database, exact host/port/database/owner role and approved system identifier, no application URL variables, and `PYTHON_DOTENV_DISABLED=1`. Set `HMS_FRESH_DATABASE_URL` for this process only; run `.\venv\Scripts\python.exe scripts/bootstrap_fresh_db.py --confirm-empty` from `backend/`. This creates current model schema and stamps the sole source head directly; it does not replay the slot-guard migration's legacy-row preflight. The empty target makes that preflight inapplicable. In a separate read-only connection verify the sole `c0d1e2f3a4b5` revision, all model tables/columns, canonical appointment check definition, partial unique doctor/start index, identity/review functions and triggers, and no starting application rows. Stop if any differ.

**E — synthetic persisted tests.** Approve QA-009 separately after mock guards and a reviewed test design. Use only the exact disposable test URL and role, set `HMS_DISPOSABLE_LAB_TESTS=1`, `PYTHON_DOTENV_DISABLED=1`, approved database/role/system ID and temp upload root, and remove `HMS_DATABASE_URL` and `DATABASE_URL`. Explicitly block external AI, email, SMS, secondary DB targets and clinical upload paths. For committed-state tests, compare a baseline with an independent read-only connection after each request transaction, including failure cases. The outer-rollback harness is suitable only for rollback-scoped tests; it cannot prove durable commit or concurrent transactions. Verify sequence changes separately. Never use real patient data.

**F — teardown.** Approve only after evidence review. Recheck Docker context, exact container ID, labels, mount, image and port against the private approval record; verify the database identity. Then approve resource-specific `docker stop medinexus-db002-postgres`, `docker rm medinexus-db002-postgres`, and `docker volume rm medinexus-db002-pgdata` in that order. Refuse removal if identifiers or labels differ. Separately remove only the identified temporary upload directory and private credentials according to the approved retention decision. No `docker system prune`, broad path deletion, or unverified name-based cleanup.

## Fallback if Docker remains unavailable

PostgreSQL 18.6 server tools are installed locally. With separate authorization, initialize a **new** cluster in an operator-approved dedicated directory outside existing PostgreSQL data roots, configure port `55432` and loopback-only listening, and start it with explicit `pg_ctl -D <approved-new-directory> -o "-p 55432 -h 127.0.0.1" start`. Use a private password file for `initdb --pwfile`, distinct roles as above, and the same identity, emptiness, schema and teardown gates. Before `initdb`, verify the resolved directory is new, empty, and not inside any existing cluster path. Do not touch Windows services or existing clusters. The current run authorizes none of these commands.
