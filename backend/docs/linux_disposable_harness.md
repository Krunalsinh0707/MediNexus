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

`db003_verify.py installed medinexus_db002_test` also supports an explicitly
configured Linux process using the same guarded read-only snapshot and zero-row
check. Its Linux path requires the common opt-ins, protected passfile, approval,
upload and target environment variables; the wrapper constructs these for its
own fixture phases. Linux admin/baseline verification modes intentionally fail
closed. Windows verifier modes remain unchanged.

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
