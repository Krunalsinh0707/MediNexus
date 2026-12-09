# CLOUD-004 Linux disposable fixture harness

Implemented 2026-12-07; offline unit verification only. No Linux disposable
database/container has been approved or provisioned by this task. Windows
DB-002 remains the default profile with its original endpoint, identity, ACL,
manifest and schema restrictions. Application API contracts are unchanged.

## Approval and protection contract

Linux requires `HMS_DISPOSABLE_LAB_PROFILE=linux_docker`,
`HMS_LINUX_DISPOSABLE_APPROVED=1`, and an absolute
`HMS_LINUX_DISPOSABLE_PROFILE_FILE` naming operator-supplied JSON evidence.
There is no default Linux system identifier, container or approved file.
Setting an opt-in does not authorize provisioning resources.

The approval file, PostgreSQL passfile and container password file must be
operator-owned regular files, mode `0600`, without symlinks or hard links,
outside the repository. Their immediate parent and artifact/upload directories
must be operator-owned mode `0700`. All ancestors must belong to root or the
operator and prohibit group/other writes. Only root-owned mode `1777` `/tmp`
is a possible shared-parent exception. POSIX access/default ACLs are rejected
on every component; unsupported/unreadable evidence fails closed. Same-UID
processes and root are trusted. This is not protection against a malicious
process running as the operator. Protected reads use `O_NOFOLLOW`, descriptor
type and inode checks. Manifest files are created exclusively with mode `0600`.

The current Codespace `/tmp` and workspace have inherited default ACLs and
are unsuitable protected parents. Use an approved private directory under a
trusted home parent, without changing shared permissions. The Linux upload
directory must be an existing private sibling of the approval file named
`medinexus-db002-uploads-*`; Windows keeps its existing temporary-root rule.

The JSON object has exactly these fields (see `linux_disposable_target.FIELDS`):

| Fields | Required evidence |
|---|---|
| `version` | Integer `1` |
| `system_id` | Independently observed PostgreSQL system identifier, 18–20 decimal digits |
| `server_version_num` | Exact PostgreSQL 18 numeric version, e.g. integer `180007` for 18.7; actual identity must match |
| `host_port`, `server_port`, `server_address` | Approved loopback-published host port, container port `5432`, exact private non-loopback IPv4 bridge address |
| `database` | `medinexus_lab_disposable_test` |
| `owner_role`, `test_role`, `admin_role` | `medinexus_db002_owner`, `medinexus_db002_test`, `medinexus_db002_admin` |
| `container_id`, `image_id` | Full immutable container ID and `sha256:` image ID |
| `container_name`, `volume_name`, `network_name`, `network_id` | Dedicated `medinexus-disposable-*` names and full network ID |
| `volume_destination`, `data_directory` | Canonical case-sensitive absolute container paths, data directory strictly inside volume |
| `secret_file` | Canonical protected host password-file path; contents never stored in this profile |

Do not populate this evidence with invented identifiers. CLOUD-005 must observe
and approve the actual resources. Duplicate/unknown JSON fields are rejected.

## Isolation checks

Host ports `5432` and `15432`, database `medinexus_cloud`, container
`medinexus-cloud-db`, and application storage are excluded. Docker inspection
uses only the local Unix socket, a minimal environment and a 10-second timeout.
The target must be running, unprivileged, on its exact dedicated bridge network,
with exactly one loopback port binding and no inherited volumes/PID namespace.
Mounts must be exactly the dedicated writable data volume and approved read-only
password-file bind at `/run/secrets/medinexus-postgres-password`. `PGDATA`,
`POSTGRES_USER` and `POSTGRES_PASSWORD_FILE` must match; inline password and
trust-auth environment options are rejected. Identity is compared against
read-only inspection of `medinexus-cloud-db`; inability to inspect either
container stops the run. The data volume must also inspect as a local-scope
`local` volume with no driver options and an exact matching mountpoint.
Bind-backed, external-driver and ambiguous volumes are rejected; source paths
equal to, above or below application mounts are excluded. No application
database connection is used.

Each restricted database connection verifies actual database/user, bridge
address/internal port, exact PostgreSQL version, system ID, database ownership,
and restricted owner/test roles with no elevated attributes or memberships.
The maintenance-owned `db002_identity.data_directory()` helper must have its
exact SQL body, SQL language, zero arguments, SECURITY DEFINER, fixed
`search_path=pg_catalog`, expected function ACL and protected schema ownership
before invocation. Owner/test schema CREATE is rejected. The returned data
directory must match exactly. Existing migration, table/column, appointment,
clinical revision, operation/grant and empty-baseline checks remain required.

## Separately authorized Linux fixture phases

After CLOUD-005 resource, credential, helper, schema and privilege approval,
use `backend/.venv/bin/python backend/scripts/linux_disposable_fixture.py`.
It accepts only one phase per invocation. These examples are instructions for
future approved execution; they were **not run** in CLOUD-004:

```bash
# Set these path variables to approved protected paths; do not put secrets here.
backend/.venv/bin/python backend/scripts/linux_disposable_fixture.py provision \
  --authorize provision --approval-file "$approval_file" --passfile "$test_passfile" \
  --artifact-dir "$artifact_dir" --upload-root "$upload_root"

# Record the returned run ID. Independently verify before any subsequent phase.
backend/.venv/bin/python backend/scripts/linux_disposable_fixture.py verify \
  --authorize verify --approval-file "$approval_file" --passfile "$test_passfile" \
  --artifact-dir "$artifact_dir" --upload-root "$upload_root" --run-id "$run_id"

# Run only under separate scoped-cleanup authorization after application testing.
backend/.venv/bin/python backend/scripts/linux_disposable_fixture.py cleanup \
  --authorize cleanup --approval-file "$approval_file" --passfile "$test_passfile" \
  --artifact-dir "$artifact_dir" --upload-root "$upload_root" --run-id "$run_id"

# Repeat the verify invocation to confirm cleaned manifest and zero rows.
```

Linux connection arguments pin the validated passfile and explicitly clear session
options; inherited libpq overrides are rejected even for library callers supplying
a separate environment map. The wrapper clears inherited environment/PG options,
disables dotenv, grants
only the requested action opt-in, supplies a process-only synthetic signing
key needed for password-hashing imports, and prompts for synthetic account
passwords without echo. RAM gates are 1024 MiB available before provision and
512 MiB before verification/cleanup, using the lower of host availability and
all visible cgroup-v2 ancestor headrooms. Unverifiable cgroups stop execution;
cgroup-v1 is unsupported. This command neither starts nor stops services.

Provision independently checks emptiness before insertion, verifies identity
before table locks, and preserves the existing transaction/clinical rules.
Linux manifests bind the full approved target alongside the existing ID-only
fixture data. A different container/profile cannot be used to clean a run.
Verification confirms read-only transaction mode. Cleanup retains existing
strict row ownership, FK ordering and independent empty-baseline verification.

Any failure stops the phase; errors are redacted and no phase is retried or
automatically followed by cleanup. A `prepared` manifest after uncertain
commit must be independently verified before the operator decides what to do.
Database sequence advances are not undone. Never reset sequences as cleanup.

CLOUD-005C extends `db003_verify.py` with independent Linux `empty`, `helper`
and `installed` checks for admin/owner/test. This verifier now requires the
profile hash and three explicit per-role passfiles under the separate
initialization authorization contract below. Clear fixture/persisted opt-ins
and inherited `PGPASSFILE`/PG options before using it. Fixture commands keep
their existing narrower test-role-only authorization and manifest rules.
Windows baseline/installed verification and its original role restrictions
remain unchanged; Linux does not use the Windows baseline upgrade mode.

## CLOUD-005 gates and limits

Authorize provisioning separately: immutable image review, unused dedicated
container/network/volume/loopback endpoint, independent credentials, least
privilege roles, maintenance-owned helper, reviewed schema/bootstrap and
current migration head, full grants/clinical guards and both-role independent
read-only verification. Review Linux bootstrap/migration execution separately;
this task does not port or execute the Windows DB-002 bootstrap procedures.

Then authorize one synthetic lifecycle and capture independent redacted evidence
before browser/API work. The older persisted suites remain Windows-targeted;
they are not claimed to run against Linux merely because the shared harness
supports an explicit Linux profile. Browser setup/authentication, INT-001B.2B/C,
actual Docker/PostgreSQL Linux behavior, native Windows execution, credential
rotation and SEC-001 remain unverified or unresolved. Pharmacy dispensing stays
disabled. No clinical or release-readiness claim follows from offline tests.

## CLOUD-005 Phase B assessment and initialization execution plan

Assessed 2026-12-07 at source HEAD
`bb51bbde91911a3a83cf6fce513d052bfe2dcffb`. The operator approved the complete
observed target subject to revalidation. Profile file remains named
`target-profile.pending-approval.json` to preserve its bytes/path; this filename
does not override the recorded approval. Its SHA-256 remains
`cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0`.
No helper, migration, application schema or fixtures were installed in Phase B.
The findings/Gate 0 below record the Phase B checkpoint. CLOUD-005C resolves
its implementation gaps below; live execution still needs fresh review and
explicit helper/schema authorization.

### Compatibility findings

| Component | Finding / execution consequence |
|---|---|
| `bootstrap_fresh_db.py` | Named disposable DB always enters Windows DB-002 proof: host/internal port 15432, old system ID, Windows directory and maintenance helper. Linux URL 25432 is rejected before connecting. A distinct explicit Linux guard branch is required; do not patch constants or bypass `_db002_evidence`. |
| Bootstrap primitives | Generic target and full empty-catalog guards pass live on PostgreSQL 18.7 for admin/owner in forced read-only transactions. Combined metadata, patient MRN/review guards and transactional head stamping are OS-independent building blocks. |
| Helper exception | Generic emptiness rejects the helper schema/routine. Windows has a narrowly proven exception; Linux bootstrap must validate exact schema/function owner, complete ACLs/grantors/grantability, SQL source/language, zero arguments, text result and fixed search path before allowing only those two objects. |
| Role-specific identity | Linux fixture `verify_database` deliberately requires test role and installed helper. Owner bootstrap must pair admin directory/helper proof with owner system ID/postmaster-start proof, and must not relax the fixture guard or grant owner helper execution merely to reuse it. |
| Migration workflow | `db003_migration_guard.py` is pinned to old Windows identity and baseline `c0d1e2f3a4b5`; Linux URL fails before any query. `alembic/env.py` can load application dotenv/engine when not isolated. No bare `alembic upgrade head`, `stamp`, or `create_all` invocation is approved. Fresh initialization must use reviewed current metadata + guard installers + same-transaction stamp, as existing fresh bootstrap does. Historical revision replay depends on legacy schema/column state and is a separate unverified route. |
| Verification | Linux `db003_verify.py` supports installed/test-role mode only. Admin/baseline modes reject; default Windows branch pins version 18.6. Add a Linux-aware independent admin/owner catalog-verification path or reviewed equivalent read-only operator verifier; do not route those roles through the Windows branch. |
| Fixture lifecycle | Existing Linux CLI supports isolated one-phase provision/verify/cleanup, exact profile binding and protected manifests. Full installed-state checks intentionally reject this currently uninitialized DB. Old persisted INT-001A tests still hard-code Windows system identity and do not become Linux-capable merely by opting in. |
| Paths / authentication | Keep Linux canonical case-sensitive paths, 0600 passfiles/0700 leaves and extended-ACL rejection; shared workspace and `/tmp` are unsuitable parents here. Use `.venv/bin/python`, not `venv/Scripts/python.exe`, PowerShell, icacls or .NET process wrappers. Three separate passfiles exist; pin each engine to its own file, not a shared inherited PGPASSFILE or inline password. Owner/test cannot directly read privileged `data_directory`; narrow built-in system-ID EXECUTE is already granted without pg_monitor membership. |
| Version / resources | Actual PostgreSQL numeric version is 180007. SQLAlchemy 2.1.10, psycopg 3.3.9, Alembic 1.20.1 and python-dotenv 1.2.4 passed selected offline checks. All 104 tables/1,081 columns and indexes compile for PostgreSQL, and 301 frozen module statements validate. Native cgroup-aware RAM preflight passed (8759 MiB available). These checks do not prove server execution of the schema DDL. |

The endpoint, image, volume, container/network IDs and physical/connected system
identifier were revalidated against the approved profile. All three roles
independently confirmed the same postmaster start time and empty uninitialized
baseline. Application infrastructure matches its saved baseline; health passes.
Port 25432 remains unforwarded in Codespaces and its machine-local ignore rule
is retained. No permission or forwarding setting changed during this assessment.

### Gate 0 — implementation and authorization before live initialization

**NOT READY for direct schema execution.** The next explicitly authorized work
must first implement/review the Linux bootstrap guard and independent verifier
above, with offline tests for wrong profile/hash/role/cluster/container/version,
helper catalog/ACL drift, extra existing objects, rollback and ambiguous commit.
Keep every Windows default/guard unchanged. Do not enable migration or fixture
opt-ins during that implementation. Then obtain explicit authorization for the
reviewed initialization execution below; target approval alone is not execution
authorization for this assessment.

Required Linux adapter behavior: protected profile loading and exact Docker
verification before any connection; explicit maintenance/owner URLs at
127.0.0.1:25432 only, paired role-specific identity proof and identical
postmaster/system ID; independent protected per-engine passfile arguments;
dotenv/application URL isolation; exact helper exception; application database,
port/container/storage rejection; one transaction owner; redacted failures.
The fixture test-role guard must retain its narrower role allowlist.

The intended schema command remains
`backend/.venv/bin/python backend/scripts/bootstrap_fresh_db.py --confirm-empty`,
**only after that Linux adapter is implemented and reviewed**. The current
command is incompatible and must not be executed now. Its isolated process must
have `PYTHON_DOTENV_DISABLED=1`, explicit approved Linux profile selection,
`HMS_FRESH_DATABASE_URL` naming only the approved owner/database/25432 endpoint,
and protected owner/admin passfile paths pinned independently. Remove inherited
application URLs, PG options/services/passwords, DB-002/DB-003 mutation flags,
fixture/persisted mutation flags and default seeding. Do not load `src.api` or
start the application to initialize the schema.

### Gate 1 — immediately before each separately authorized transaction

1. Verify protected profile hash/path/ownership, exact container/image/network,
   plain local volume/mountpoint, read-only secret mount, host/internal endpoint,
   PostgreSQL 180007, system ID 7716479205329244196 and data directory. Verify
   Codespaces forwarding absence and the 25432 ignore rule; abort if either drifts.
2. Independently connect admin/owner/test with explicit read-only transactions,
   compare database/user and physical/connected IDs and postmaster start time,
   and recheck roles, grants, durability and application isolation/health.
3. Require no unrelated disposable DB sessions; do not terminate other sessions.
   Run the full existing empty-catalog inventory, including types, extensions,
   large objects, publications/subscriptions, event triggers, FDWs and statistics.
   Before helper creation allow no user objects; afterward allow only the exact
   verified helper schema/function. Require no Alembic marker or application rows.
4. Record redacted preflight evidence and bounded execution identity. Any failure
   stops before DDL. Never change guards, roles or profile evidence to force a pass.

### Transaction H — maintenance-owned identity helper (future execution only)

Run as `medinexus_db002_admin` on the approved disposable database using its
existing private passfile. After fresh identity checks in the same caller-owned
transaction, execute exactly this DDL; do not use IF NOT EXISTS or replace an
unexpected existing object:

```sql
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
-- A reviewed runner must complete Gate 1 identity/empty-state checks here.
CREATE SCHEMA db002_identity AUTHORIZATION medinexus_db002_admin;
REVOKE ALL ON SCHEMA db002_identity FROM PUBLIC;
GRANT USAGE ON SCHEMA db002_identity TO medinexus_db002_test;
CREATE FUNCTION db002_identity.data_directory() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS 'SELECT pg_catalog.current_setting(''data_directory'')';
REVOKE ALL ON FUNCTION db002_identity.data_directory() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION db002_identity.data_directory()
TO medinexus_db002_test;
-- Verify exact helper definition and ACLs before the transaction owner commits.
COMMIT;
```

Independent admin/test read-only verification must then confirm the exact body,
text return type, SQL language, SECURITY DEFINER, search_path, sole routine,
maintenance ownership, exact schema/function ACLs, no PUBLIC access and no owner
or test CREATE in the helper schema. Test must read the exact data directory;
owner must not gain helper execution. Confirm no public application objects.
Only then proceed to the separately authorized owner bootstrap transaction.

### Transaction S — owner schema, privileges, guards and stamp

Use `medinexus_db002_owner`, not maintenance credentials for application DDL.
The reviewed Linux adapter must run this sequence in one `connection.begin()`
owned by the bootstrap caller, preserving the current bootstrap structure:

1. Repeat Gate 1 and exact helper catalog/ACL validation. Require the verified
   helper-only emptiness exception; no other user object is allowed.
2. Validate frozen module DDL and the single source head `d3e4f5a6b7c8` before
   mutation; apply bounded statement/lock timeouts and an exclusive execution
   gate so no fixture/browser/application process uses this disposable DB.
3. Configure owner defaults in the same transaction:

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner IN SCHEMA public
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO medinexus_db002_test;
ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner IN SCHEMA public
GRANT USAGE, SELECT ON SEQUENCES TO medinexus_db002_test;
ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
```

The function revocation is global to that owner's defaults: a schema-local
REVOKE would not revoke the global default PUBLIC execution grant.

4. Call the existing `current_metadata().create_all(connection)`,
   `install_patient_identity_database_objects(connection)`, and
   `install_medical_review_revision_guards(connection)` in that order. Do not
   replay historical revisions, seed records or add a separate commit.
5. Use `ScriptDirectory` to require exactly the expected head and
   `MigrationContext.configure(connection).stamp(scripts, 'd3e4f5a6b7c8')` on
   this same connection/transaction. Never stamp before objects/guards exist.
6. Defaults grant the test role DML on all owner-created tables; remove marker
   write privileges before committing:

```sql
REVOKE INSERT, UPDATE, DELETE ON TABLE public.alembic_version
FROM medinexus_db002_test;
```

7. Check table/column ownership/layout, role grants, zero rows, clinical/operation
   guards and version marker before committing. An exception must roll back the
   whole owner transaction, including default ACLs, objects and version stamp.

### Gate 2 — independent post-commit verification and safe stop

Using new connections/processes for admin, owner and test, verify exact identity
and postmaster continuity, version marker `d3e4f5a6b7c8`, 104 application tables
(105 public tables including the marker), 1,081 application columns, correct
ownership/FKs/enums/indexes/checks and zero application rows. Independently check
MRN sequence/function/trigger, all immutable review guards, canonical appointment
check/unique active-slot index, clinical-chat-operation identity/checks/indexes,
and required table/sequence privileges. Public functions/triggers should be the
three/four current application guards; the helper is in its protected schema.
Verify exact helper/default/schema ACLs, PUBLIC revocations, no elevated roles
or memberships, no test DDL/TEMP and no test write privilege on Alembic state.
Do not use historical Windows counts as new Linux proof.

The existing Linux installed/test-role verifier may run only after helper/schema
initialization; use the newly reviewed independent admin/owner verifier for the
other roles. Recheck forwarding absence, application isolation/health and
durability. Capture commands, exits and redacted inventories outside Git; no
credential contents or patient data. End schema execution here. Synthetic
fixture provision/verify/scoped cleanup still requires its own explicit phase.

If H fails before commit, roll it back. If S fails, roll back S and preserve the
already independently verified helper from H. On disconnect, timeout or uncertain
commit, never automatically retry or drop/reset/restore: inspect from independent
read-only connections and classify absent/helper-only/complete/partial schema and
version state first. Preserve all resources and original credentials; obtain a
reviewed recovery decision for mixed or unexplained state. Never reset sequences,
touch application resources or weaken guards. No mutation in this plan is
authorized merely by writing or approving this compatibility assessment.

## CLOUD-005C implemented operator interface (offline verification only)

`scripts/linux_fresh_bootstrap.py` implements the reviewed Linux branch without
changing any Windows identity constants. `bootstrap_fresh_db.bootstrap` dispatches
only an explicitly selected nondefault profile to it; unknown/unsupported
profiles fail closed. Existing fixture identity validation is unchanged and
still rejects maintenance/owner roles. No live initialization occurred in C.

Common requirements for every new operation:

- `PYTHON_DOTENV_DISABLED=1`, `HMS_DISPOSABLE_LAB_PROFILE=linux_docker`,
  `HMS_LINUX_DISPOSABLE_APPROVED=1`.
- `HMS_LINUX_DISPOSABLE_PROFILE_FILE` points to the approved protected profile;
  `HMS_LINUX_DISPOSABLE_PROFILE_SHA256` pins its exact **file bytes**, including
  newline representation. Current approved hash is
  `cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0`.
- `HMS_LINUX_ADMIN_PASSFILE`, `HMS_LINUX_OWNER_PASSFILE`,
  `HMS_LINUX_TEST_PASSFILE` point to three distinct protected files outside Git.
  Existing names under the private root are respectively
  `medinexus_db002_admin.pgpass`, `medinexus_db002_owner.pgpass`,
  `medinexus_db002_test.pgpass`. No credential contents are command arguments.
- Clear inherited application URLs, **all PG variables including PGPASSFILE**,
  old DB-002/DB-003 flags, fixture/persisted flags and seeding flags. The adapter
  pins each physical connection to the correct passfile and bounded options.
  Preserve the normal non-database Codespaces authentication environment for
  the read-only forwarding check; never print tokens.
- Keep exactly one operation flag enabled: `HMS_LINUX_HELPER_INSTALL=1`,
  `HMS_LINUX_FRESH_BOOTSTRAP=1`, or `HMS_LINUX_SCHEMA_VERIFY=1`.
- Protected-file, exact container/image/volume/network and port checks repeat
  at mutation boundaries and before commit. In Codespaces, the target port's
  ignore setting and actual forwarding absence must pass; code does not change
  settings/tunnels to force success.

Dedicated connection proof checks exact DB, current/session user, host/container
ports/address, version/system identifier, postmaster start, database ownership,
existing maintenance privileges, restricted owner/test attributes and privileges,
PUBLIC revocations and durability. Paired maintenance/actor physical connections
must have different backend PIDs but the same system ID/postmaster. Exclusive
mutation proof checks other client sessions from the maintenance connection,
which has complete visibility, and takes a nonblocking transaction advisory lock.
It never terminates sessions or changes role memberships.

The helper installer requires a wholly empty baseline. It executes only the
six reviewed helper DDL statements in one owned transaction, verifies the exact
existing catalog-only helper validator, and checks fresh admin/test read-only
connections after commit. It never replaces or retries existing helpers.

Schema bootstrap requires the precisely verified helper-only baseline. Owner
defaults, metadata, MRN/review guards, exact head stamp and Alembic DML revocation
share one owner transaction. Precommit and fresh postcommit verification check
model columns/types/enum labels, PK/FK/unique/check/index inventories, required
clinical/operation predicates, exact public guard bodies/trigger semantics,
relation/sequence ownership, default/object ACLs, no unexpected schemas/types,
marker permissions and zero application rows. Independent admin/owner/test checks
use unpooled fresh physical connections; no response-only success assertion.

Future commands, **not authorized or executed by CLOUD-005C**. First prepare the
common environment above from protected operator evidence. These are separate
invocations; no command chains helper installation into schema or fixtures:

```bash
# Read-only verification: clear both mutation flags first.
HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py empty medinexus_db002_admin
HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py empty medinexus_db002_owner

# Requires a NEW explicit authorization for transaction H.
HMS_LINUX_HELPER_INSTALL=1 backend/.venv/bin/python \
  backend/scripts/linux_fresh_bootstrap.py helper --authorize helper

HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py helper medinexus_db002_admin
HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py helper medinexus_db002_test

# Requires a NEW explicit authorization for transaction S, after H proof.
HMS_LINUX_FRESH_BOOTSTRAP=1 \
HMS_FRESH_DATABASE_URL='postgresql+psycopg://medinexus_db002_owner@127.0.0.1:25432/medinexus_lab_disposable_test' \
  backend/.venv/bin/python backend/scripts/bootstrap_fresh_db.py --confirm-empty

HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py installed medinexus_db002_admin
HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py installed medinexus_db002_owner
HMS_LINUX_SCHEMA_VERIFY=1 backend/.venv/bin/python \
  backend/scripts/db003_verify.py installed medinexus_db002_test
```

Each verifier is read-only and independent of earlier success output. After an
uncertain outcome, use the strict empty/helper/installed verifiers to classify
state; if none succeeds, preserve the partial/unknown state for operator review.
No API supports automatic retry, cleanup, reset, drop, restore or migration
replay. CLI errors are redacted; a failed commit or postcommit proof returns a
stop requiring independent state inspection. Helper H remains committed if S
fails; no caller-owned transaction is committed by a nested service.

Offline tests exercise these controls with synthetic private files, mocked
Docker/DB/forwarding and transient SQLite transaction/stamp proof. PostgreSQL
18.7 native DDL/privilege reflection and native Windows execution remain
unverified until separately authorized execution. Source compilation is not
live PostgreSQL integration proof. The two historical Windows upgrade/persisted
paths remain intentionally pinned rather than becoming generic Linux bypasses.

## CLOUD-005D review gate (2026-12-08): BLOCKED

The approved profile hash and protected-path checks passed up to the Docker
running-state gate. The exact disposable container ID/name/image match, but
that container and the application PostgreSQL container are both **exited**.
No database connection or mutation was attempted. Physical/connected IDs,
role permissions, empty baseline, absence of conflicting sessions, forwarding
absence and current application health are not freshly verified. Stored
loopback bindings remain 25432/15432; those are configuration, not reachability.
Do not start services under the D authorization. Obtain separate controlled
service-recovery authorization, then repeat the full read-only preflight.

P1 source finding: installed verification compares general CHECK constraint
names and explicit index names/uniqueness, without complete CHECK expressions,
index keys/predicates/options. An isolated offline mock probe accepted drift
with those names preserved. Installed-mode object inventory also lacks a full
database-wide rejection of unexpected objects (including extras inside the
existing helper schema). Fix/review these gaps before S; do not rely on the
present verifier as complete frozen-schema proof. No source was changed by D.
The existing 203 targeted regressions pass; this does not invalidate the gap.
H transaction ownership/helper ACL controls and S atomic transaction/no-retry
controls passed source inspection. Native PostgreSQL execution remains untested.

Existing evidence identifies the exposed credential as an application
administrator credential. CLOUD-005 records independent disposable credentials;
there is no existing evidence of exposure/reuse of disposable or cloud-account
credentials. This does not establish rotation or prove absence of compromise.
SEC-001 historical blobs and application credential rotation remain open.
If new evidence links that exposure to the target or operator infrastructure,
stop H/S until separately authorized rotation and revalidation are complete.

### Exact conditional execution commands (not authorized or run by D)

The following function isolates each future invocation and carries protected
paths only, never credential values. It preserves Codespaces transport auth
without logging it. Define it in an operator shell only after review; defining
it grants no mutation authorization. Do not use shell tracing or environment
dumps. Its action argument selects exactly one implemented operation flag.

```bash
cloud005_run() {
  python3 - "$@" <<'CLOUD005_OPERATION'
import os, subprocess, sys
from pathlib import Path
workspace = Path('/workspaces/MediNexus-latest')
private = Path('/home/codespace/.medinexus-cloud005-private-8a19bnx4')
action, *arguments = sys.argv[1:]
flags = {'helper':'HMS_LINUX_HELPER_INSTALL',
         'schema':'HMS_LINUX_FRESH_BOOTSTRAP',
         'verify':'HMS_LINUX_SCHEMA_VERIFY'}
if action not in flags:
    raise SystemExit('Unsupported operation')
values = {k:v for k,v in os.environ.items()
          if not k.startswith(('HMS_', 'PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',
    HMS_DISPOSABLE_LAB_PROFILE='linux_docker',
    HMS_LINUX_DISPOSABLE_APPROVED='1',
    HMS_LINUX_DISPOSABLE_PROFILE_FILE=str(private/'target-profile.pending-approval.json'),
    HMS_LINUX_DISPOSABLE_PROFILE_SHA256='cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0')
for kind in ('admin','owner','test'):
    values['HMS_LINUX_'+kind.upper()+'_PASSFILE'] = str(private/('medinexus_db002_'+kind+'.pgpass'))
values[flags[action]] = '1'
if action == 'schema':
    values['HMS_FRESH_DATABASE_URL'] = 'postgresql+psycopg://medinexus_db002_owner@127.0.0.1:25432/medinexus_lab_disposable_test'
raise SystemExit(subprocess.run([str(workspace/'backend/.venv/bin/python'), '-B', *arguments],
                               cwd=workspace, env=values).returncode)
CLOUD005_OPERATION
}
```

After authorized service recovery and full fresh live preflight, verify the
empty baseline independently for each role (each is read-only):

```bash
cloud005_run verify backend/scripts/db003_verify.py empty medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py empty medinexus_db002_owner
cloud005_run verify backend/scripts/db003_verify.py empty medinexus_db002_test
```

**A — H requires its own explicit authorization after all preflight gates pass.**
Do not execute while D is BLOCKED:

```bash
cloud005_run helper backend/scripts/linux_fresh_bootstrap.py helper --authorize helper
```

**B — Independent H verification**, required before requesting S authorization:

```bash
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_test
```

**C — S is NOT authorized.** First correct/review verifier findings, rerun
regressions and freshly prove the approved target, helper-only baseline,
permissions, no conflicting sessions, resource capacity, no forwarding and
application isolation/health. Then request explicit S authorization:

```bash
cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty
```

**D — Independent installed-state verification** after separately authorized S,
using the corrected/reviewed verifier (current completeness limits noted above):

```bash
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_owner
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_test
```

**E — Failure/ambiguous commit investigation.** Stop; do not rerun H or S. Do not
terminate sessions, reset/drop/restore, replay migrations or reset sequences.
The Python transaction owner rolls back exceptions before commit; connection
loss/commit acknowledgment failure or failed postcommit proof gives no reliable
commit conclusion. Preserve state. Revalidate physical/infrastructure/connected
identity read-only; then run the relevant independent `empty`, `helper` or
`installed` verification commands above, one at a time, to classify observed
state. A failed strict verifier does not alone prove rollback. If no state
verifies completely, retain the unknown/partial state for operator review and
separately authorized recovery. S rollback leaves previously committed H intact.
No fixture or integration execution is authorized by these commands.

## CLOUD-005D.1 — Catalog hardening (2026-12-08)

**UNIT_VERIFIED offline; live initialization remains BLOCKED.** This supersedes
D's two source findings only. D's stopped-container/preflight blocker remains;
no current infrastructure observation or database connection occurred in D.1.

P1-A root cause: the installed verifier compared CHECK names and index
names/uniqueness instead of complete relevant semantics. P1-B root cause:
installed-state object checks focused on public relations/types/functions and
schema names, allowing extra helper-schema objects and other catalog classes.

`scripts/linux_schema_catalog.py` now supplies a mandatory read-only catalog
proof from `linux_fresh_bootstrap.verify_installed`. Empty/helper baseline proof
also requires its explicit state-specific inventory, including at mutation
boundaries. There is no optional inventory bypass in the baseline interface.
The former model/clinical/ACL checks remain as additional layers. Independent
installed verification freshly checks frozen module metadata and source head.

Expected constraints/indexes derive from the same combined current metadata
used by bootstrap, with an explicit Alembic version-table PK. The module subset
must still match the existing hash-pinned frozen migration snapshot; this is
not a claim that all core ORM models have a separate frozen snapshot. The full
reviewed source model yields 629 PK/unique/FK/CHECK constraints including the
marker PK, and 309 explicit indexes; constraint backing indexes are required
and verified in addition. Unnamed constraints are matched uniquely by complete
supported semantics; named constraints also require their reviewed name.
Ambiguous/missing/duplicate matches stop verification.

Constraint proof reads PostgreSQL 18 pg_constraint fields and pg_get_expr:
exact schema/relation/type, ordered PK/unique/FK columns, FK target schema/table/
columns, update/delete and MATCH actions, deferrability/initial state, enforcement,
validation and inheritance/local status. CHECK expressions and column-dependency
sets must match. PostgreSQL 18 NOT NULL catalog records are excluded from this
constraint query because reflected column nullability is already checked for
every model column; their arbitrary generated catalog names are not compared.

Expression comparison uses a small, non-executing parser yielding structured
tuples. It preserves identifier case when quoted, string contents, operand and
list order, operators, nesting, function identity and boolean precedence. It
normalizes whitespace, redundant grouping, !=/<> and boolean associativity;
IN/NOT IN correspond only to =ANY/<>ALL with literal array elements, and BETWEEN
to matching inclusive bounds. Reviewed lossless unbounded varchar/text coercions
and small nonnegative integer-literal integer/numeric casts are supported.
There is no arbitrary cast, punctuation or parenthesis removal. Numeric scaling,
commutative reordering, schema qualification, arbitrary functions/operators,
collations, arithmetic, escape strings and unsupported casts are not guessed:
comparison stops closed. This intentionally permits false rejections of valid
but unsupported PostgreSQL deparsing; native compatibility must be established
under separate authorization without broadening normalization to force a pass.

Index proof reads pg_index/class/am/opclass/collation and per-key definitions:
exact schema/table, btree, uniqueness/primary/exclusion identity, ordered keys
and expressions, no extra included columns, supported partial predicate,
per-key ordering/null flags, reviewed default pg_catalog opclasses/collations,
valid/ready/live/immediate/null-distinctness flags, no unexpected storage options,
tablespace, checkxmin or partitioned-index kind. Current models use ascending
btree indexes without INCLUDE, explicit opclasses/collations or custom storage.
Unsupported expected options stop rather than silently adopting an actual value.
The active appointment doctor/start unique partial index now receives this full
semantic comparison in addition to existing clinical guard checks.

The exact state inventories cover schema names; ordinary/partitioned/foreign
relations, views/materialized views, sequences and indexes; functions/procedures/
aggregates; custom standalone/enum types; non-internal triggers, rules and RLS
policies; operators/opclasses/families, collations, conversions and text-search
objects; extensions and their membership; large-object metadata (never contents),
publications, subscriptions, event triggers, languages, FDWs/servers, custom
access methods, casts and transforms. Empty state permits public only; helper
state adds only db002_identity and its exact catalog/ACL-verified routine;
installed state adds the precise application/marker/sequence/type/index/guard
inventory. Extras in any namespace fail. Missing or duplicate rows also fail.

System exceptions are bounded to initdb objects (OID below 16384 in exact
pg_catalog/information_schema/pg_toast namespaces), automatic row/array types
for permitted tables/enums, toast relations/indexes belonging to permitted
tables, and internal triggers tied to verified table PK/unique/FK constraints.
Arbitrary pg_* prefixes or arbitrary extension membership are not exemptions.
Only the standard maintenance-owned plpgsql 1.0 extension in pg_catalog and its
three handler functions/one language membership are allowed. These SQL filters
and catalog shapes have unit coverage, not native PostgreSQL execution proof.

Limits: this is not an integrity audit against a malicious superuser modifying
existing initdb catalogs. Existing built-in definitions, internal FK trigger
implementation bodies, dependency-record tampering and runtime semantics are
not fully re-derived. Cluster-wide roles/tablespaces/settings remain separate
identity/preflight checks. CLOUD-005D.3 supersedes the former exclusions for
column defaults/generated/identity expressions, structural sequences, internal
RI trigger configuration, column ACLs, RLS flags and relation persistence: all
now receive mandatory proof. Runtime sequence position, comments/security labels
and large-object contents remain outside comparison. RLS policies/rules and
extended statistics are rejected as unexpected. Unknown classes beyond the
enumerated checks require independent review.
Protected helper ownership/SECURITY DEFINER/search_path/ACL proof and public
object/default grants remain mandatory in the existing adapter. These limits
must not be interpreted as general application-schema or release certification.

Regressions: **485 passed, 17 persisted skipped, six existing warnings (9.87s)**
using the expanded C selection plus the new catalog tests, with all live URLs/
HMS/PG opt-ins cleared. Includes all source metadata, same-name drift, ordering/
predicate/uniqueness/status failures, wrong FK actions/targets/deferred state,
missing/extra objects across all three states, extension drift, query failure,
unsupported definitions and bounded equivalent formatting. Seven Python modules
parse; 104 tables/1081 columns compile to 413 PostgreSQL table/index statements;
301 frozen statements and sole head d3e4f5a6b7c8 validate. Exact commands and
qualification are in TEST_RESULTS. No database, Docker or service operation,
credential access, fixture lifecycle, staging, commit or push occurred.

Next: independent source review of expected derivation, expression rules and
catalog filters with deliberate adversarial synthetic fixtures. Then separately
authorize service recovery and complete fresh read-only target/role/physical-ID/
forwarding/application-health checks. H and S each still require separate
explicit authorization using the D commands; fixtures require their own phase.
Native PostgreSQL 18.7 deparsing/catalog behavior and native Windows execution
remain NOT_VERIFIED. SEC-001 and exposed application credential rotation remain
open. Do not automatically resume H/S or recovery after these offline tests.


## CLOUD-005D.3 — behavior and enforcement correction (2026-12-08)

CLOUD-005D.3 (2026-12-08): **UNIT_VERIFIED offline; live initialization remains BLOCKED**. Closed the D.2 behavior/enforcement gaps with mandatory source-derived column default/generated/identity, structural sequence/attachment, internal RI-trigger, column ACL, RLS and persistence proof. Added bounded enum-cast support with exact public enum identity/ordered labels; parser limits 16,384 characters / 4,096 tokens / depth 64. Extended statistics are rejected. Full permitted isolated selection: 579 passed, zero failures/errors, 17 persisted skipped, seven SQLite cases deselected, six existing warnings; exit 0. Seven additional SQLite cases were not selected. Focused final selection: 312 passed / seven deselected; exit 0. UID-65534 failures traced to unmapped ancestors in the outer user namespace; a private bubblewrap tmpfs root/temporary namespace provides real operator-owned ancestors without changing production validation or host permissions. Connection tripwires block SQLite/psycopg/SQLAlchemy connections. Nine AST modules, 104 tables/1081 columns, 413 PostgreSQL DDL compilations, 301 frozen statements and sole head d3e4f5a6b7c8 pass. No DB connection, Docker/service action, credential-content access, migration/fixture execution, staging/commit/push or forwarding change. Independent correction review, separate service recovery, fresh exact preflight and separate H/S authorization remain mandatory; native PostgreSQL 18.7 execution/reflection/deparsing and native Windows behavior NOT_VERIFIED. SEC-001 and exposed administrator credential rotation remain open.

The mandatory `scripts/linux_schema_behavior.py` layer runs after the original
constraint/index/inventory checks, in both precommit installed verification and
independent installed verification. Expectations come from current metadata,
the validated frozen module subset, an explicit Alembic marker definition and
the approved MRN sequence DDL. No observed expression becomes an expectation.

- Columns: compare server defaults, not Python defaults; reject unexpected
  generation/identity flags and expressions. Current literal/now()/JSONB defaults
  and known public enum literals are supported; JSON destination assignment
  coercion is allowed only around the exact source JSONB literal. Serial nextval
  defaults must reference the independently expected public sequence. Generated
  columns need an explicit stored/virtual property and supported expression;
  no generated columns exist in the current metadata. Unknown forms stop closed.
- Sequences: all 105 expected sequences are checked for namespace/type, start,
  increment/min/max/cache/cycle and exact OWNED BY dependency/column with serial
  (`a`) versus identity (`i`) distinction. MRN sequence remains deliberately
  unowned by a column. Runtime last_value/is_called are neither read nor reset.
- RI triggers: four required triggers per FK (1,136 currently) derive from
  authoritative FK actions/deferral. Compare constraint/relation/opposite-table/
  backing-index association, pg_catalog function, events, enabled O state,
  deferral, clone/argument/column/WHEN/transition properties and generated name
  family. Numeric trigger-name suffixes are not fixed expected OIDs. Trusted
  builtin implementation bodies are not re-audited. PostgreSQL behavior was
  checked against [pg_trigger documentation](https://www.postgresql.org/docs/18/catalog-pg-trigger.html)
  and [PostgreSQL 18 tablecmds.c](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/commands/tablecmds.c)
  (CreateFKCheckTrigger/createForeignKeyActionTriggers).
- Privileges/durability: reject every nonempty user-column attacl, including
  marker UPDATE and PUBLIC/unknown/grant-option entries. Require permanent
  relations, exact approved owner/kind, RLS false and force-RLS false. Require
  origin-mode trigger execution and standard SQL strings per verification session.
- Enum parsing: allow only metadata-known public enum identity, exact labels and
  compatible literal casts/arrays; explicit public qualification is supported,
  other namespaces/types and enum-to-text semantic changes are rejected. Preserve
  literal/array order and boolean grouping. This is structural comparison for
  selected syntax, not general SQL semantic equivalence. Actual native catalog
  forms still require PostgreSQL 18.7 execution under separate authorization.
- Parser bounds: 16,384 input characters, 4,096 non-whitespace tokens and depth
  64 for recursive parsing/result trees. Current largest source CHECK is 427
  characters / 85 tokens. No truncation or partial-parse fallback is permitted.
- Inventory: pg_statistic_ext now participates in all three exact state inventories.

D.2's 389-pass/13-failure/69-error run is historical, not current proof. Read-only
UID-map/stat and synthetic path diagnostics show outer / and /tmp owned by
unmapped UID 65534, while new private leaves are UID 1000. Escalation did not
correct that mapping. Do not accept UID 65534 or weaken the validator. For
isolated tests only, bubblewrap creates a private tmpfs root and temporary tree
owned by the executing UID; existing safety assertions run unchanged. No real
credential directory permissions/owners are changed. This proves the isolated
test environment, not host credential-path acceptability. Exact reproducible
commands, tripwire plugin and exclusions are in docs/shared/TEST_RESULTS.md.

Review the correction independently before separately authorized service recovery.
Do not run the H/S commands based solely on this unit evidence.


## CLOUD-005-FASTTRACK — next gate is H (2026-12-08)

FASTTRACK explicitly authorized recovery of the existing approved disposable
container, which was started once after exact native prestart checks passed.
The disposable is now running; the application database remains stopped.
Independent native empty-state checks passed for admin/owner/test, with matching
physical/connected ID 7716479205329244196 and common postmaster start
2026-12-08 17:21:48.101532+00:00. Forwarding is absent and loopback binding retained.
Status: **READY_FOR_H_AUTHORIZATION**. H and S have not been executed.

Use the existing cloud005_run definition above. Next separate authorization:
`cloud005_run helper backend/scripts/linux_fresh_bootstrap.py helper --authorize helper`.
Then independently verify helper state for admin/test and immediately request S.
The existing schema/installed verification/failure commands remain unchanged.
See [FASTTRACK evidence and deadline plan](../../docs/shared/TEST_RESULTS.md#cloud-005-fasttrack--review-recovery-and-native-empty-preflight-2026-12-08).
Native installed catalog/deparser behavior remains unverified until authorized S;
no fixture provisioning, migrations, application startup or public forwarding is
implied. SEC-001 and exposed application administrator rotation remain open.


## CLOUD-005E — H verified; await S (2026-12-08)

Authorized H executed once through cloud005_run, exit 0. Separate admin/test
verifiers and final three-role helper-only ownership/body/ACL/inventory checks
passed. No public relations/marker/application schema; application DB remains
stopped/unchanged, 25432 unforwarded. Status **H_VERIFIED_READY_FOR_S_AUTHORIZATION**.
Next separate authorization: `cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty`.
S has not run. Keep immediate target/helper-only/isolation gates; on failure stop
without automatic retry. See [H evidence](../../docs/shared/TEST_RESULTS.md#cloud-005e--helper-h-execution-2026-12-08).


## CLOUD-005F/G — S rolled back; stop before retry (2026-12-08)

The authorized S attempt ran exactly once and exited 1. Independent read-only
checks confirm zero public relations/marker and intact helper-only state for
admin/owner/test. Native SEQUENCES attachment SQL fails with SQLSTATE 42725
(text || internal char); the source expression needs explicit d.deptype::text.
A read-only candidate SELECT passed; no source repair or S retry was executed.
Status **BLOCKED**. Preserve H and the database. Apply the narrow compatibility
correction with focused validation, then obtain explicit new S authorization.
Application DB remains unchanged/stopped; 25432 remains unforwarded.
See [native failure evidence](../../docs/shared/TEST_RESULTS.md#cloud-005fg--schema-attempt-and-read-only-investigation-2026-12-08).


## CLOUD-005F.1 — compatibility corrected; reauthorize S (2026-12-08)

Status **READY_FOR_S_REAUTHORIZATION**. The sequence attachment SELECT now uses
explicit d.deptype::text, preserving exact dependency checks. Focused selection
313 passed/seven SQLite cases deselected; native read-only corrected SELECT and
serial/identity tag serialization pass. All-role helper-only checks pass with
zero public relations; application DB remains unchanged/stopped, 25432 unforwarded.
No S retry or database mutation occurred. Next separate authorization:
`cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty`.
Native installed-state proof remains required; stop without automatic retry on
any failure. [Exact correction evidence](../../docs/shared/TEST_RESULTS.md#cloud-005f1--narrow-catalog-char-correction-2026-12-08).


## CLOUD-005F.2/G — S installed and verified (2026-12-08)

CLOUD-005F.2/G (2026-12-08): **S_VERIFIED_READY_FOR_INTEGRATION**. Newly authorized S attempt executed once, exit 0. Independent admin/owner/test installed verifiers each exited 0: PostgreSQL 18.7/system ID 7716479205329244196, revision d3e4f5a6b7c8, 104 application tables, 1,081 columns, zero application rows. Native source-derived catalog/constraint/index/enum/default/sequence/RI-trigger/ACL/RLS/persistence and clinical-guard checks passed. Final read-only postflight: 105 sequences, three clinical functions, four clinical triggers; exact physical ID, exclusive sessions, no prepared transactions/waiting locks, unchanged stopped application DB and absent 25432 forwarding. No fixtures or persisted tests. Next CLOUD-006: adapt three Windows-pinned persisted harnesses to exact approved Linux profile without weakening Windows guards; focused isolated tests; separately authorized synthetic fixture provision/verify/cleanup; restricted-role persisted appointment/chat batch; independent all-role/zero-row closure and browser prerequisites. SEC-001 and application administrator credential rotation remain open. See TEST_RESULTS CLOUD-005F.2/G.

Independent commands: `cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_admin`, then the same command for `medinexus_db002_owner` and `medinexus_db002_test`; all exit 0. Final read-only isolation proof: `cloud005_run verify /tmp/cloud005f2_postflight.py`, exit 0. See [full evidence](../../docs/shared/TEST_RESULTS.md#cloud-005f2g--successful-s-and-independent-installed-proof-2026-12-08). Stop before CLOUD-006 fixture or persisted mutation authorization.


## CLOUD-006 — persisted Linux appointment/chat verification (2026-12-08)

CLOUD-006 (2026-12-08): **INTEGRATION_VERIFIED for the defined Linux disposable persisted scope**. Exact protected Linux target adapter preserves Windows defaults and test-role-only access. Focused offline: 64 passed, 37 intentionally skipped, 0 failed/deselected (9 existing Pydantic warnings). Initial persisted batch: 22 passed, 1 QA-009C teardown error from a local date/profile variable collision; read-only all-role proof showed zero rows and intact schema. After focused correction validation and fresh all-role zero-row preflight, the corrected case passed once (1 passed), and only its 15 unrun QA-009C peers passed (15 passed, 1 deliberate deselection). Unique coverage: 17 INT-001A appointment, 4 QA-009 chat, 16 QA-009C keyed chat cases; 37 distinct cases passed after correction. Synthetic appointment fixture a8b9eb35-7f36-4c72-a3bc-f8c85071cbc5 provision/verify/scoped cleanup and cleaned-state verify passed. Final independent admin/owner/test installed verification: head d3e4f5a6b7c8, 104 tables/1081 columns, zero rows; helper/physical ID/isolation/forwarding and no-conflict proof passed. Browser services/tests were not started; Chrome/CDP executable is not on PATH, and live frontend/API/browser work requires its own authorization. BE-008 direct appointment durable idempotency and SEC-001/application administrator rotation remain open. Details: TEST_RESULTS CLOUD-006.

The exact per-phase fixture runner and restricted persisted selection, teardown correction, 37 unique cases and final all-role zero-row results are recorded in [CLOUD-006 evidence](../../docs/shared/TEST_RESULTS.md#cloud-006--linux-persisted-appointment-and-patient-chat-integration-2026-12-08). Browser services/fixtures remain unstarted; use a fresh authorization and target preflight.
