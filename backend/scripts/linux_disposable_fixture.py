"""One explicitly authorized Linux fixture phase; never creates or starts a DB.

Each phase is a separate invocation. Failure/ambiguous commit stops execution;
never retries provision or initiates automatic cleanup. Passwords use getpass.
"""

import argparse
import json
import os
from pathlib import Path
import sys
import secrets
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

import qa010b_browser_fixture as fixture  # noqa: E402
from linux_disposable_target import load_profile  # noqa: E402
from protected_artifacts import verify_linux_path  # noqa: E402
from integration_harness import IntegrationSafetyError  # noqa: E402


def available_memory_mib():
    """Use the lower of host availability and enforced cgroup-v2 headroom."""
    try:
        fields = dict(line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines())
        available = int(fields["MemAvailable"].split()[0]) * 1024
        membership = Path("/proc/self/cgroup").read_text().splitlines()
        unified = [line[3:] for line in membership if line.startswith("0::")]
        if len(unified) != 1 or ".." in Path(unified[0]).parts:
            raise ValueError("Unverifiable memory boundary")
        group = Path("/sys/fs/cgroup") / unified[0].lstrip("/")
        if not group.is_dir():
            raise ValueError("Missing memory boundary")
        while True:
            limit = (group / "memory.max").read_text().strip()
            if limit != "max":
                available = min(available, int(limit) - int((group / "memory.current").read_text()))
            if group == Path("/sys/fs/cgroup"):
                break
            group = group.parent
        return max(0, available // (1024 * 1024))
    except (OSError, ValueError, KeyError):
        raise IntegrationSafetyError("Cannot verify Linux memory headroom") from None


def run_phase(action, *, authorize, approval_file, passfile, artifact_dir, upload_root, run_id=None):
    if sys.platform != "linux" or action not in {"provision", "verify", "cleanup"} or authorize != action:
        raise IntegrationSafetyError("Explicit authorization for this Linux fixture phase is required")
    if action != "provision" and not run_id:
        raise IntegrationSafetyError("Verification/cleanup requires an existing run ID")
    if available_memory_mib() < (1024 if action == "provision" else 512):
        raise IntegrationSafetyError("Disposable fixture memory gate failed")
    for path in (approval_file, passfile, artifact_dir, upload_root):
        verify_linux_path(path)
    values = {
        "PATH": os.defpath,
        "PYTHON_DOTENV_DISABLED": "1",
        "HMS_DISPOSABLE_LAB_PROFILE": "linux_docker",
        "HMS_LINUX_DISPOSABLE_APPROVED": "1",
        "HMS_LINUX_DISPOSABLE_PROFILE_FILE": str(approval_file),
        "HMS_DISPOSABLE_LAB_TESTS": "1",
        "HMS_DISPOSABLE_LAB_UPLOAD_ROOT": str(upload_root),
        "HMS_QA010B_OPT_IN": "1",
        "HMS_QA010B_APPROVED_ARTIFACT_DIR": str(artifact_dir),
        "PGPASSFILE": str(passfile),
        # Auth's import guard requires a key even for password hashing. This
        # disposable-process-only key is never used by the running application.
        "SECRET_KEY": secrets.token_urlsafe(48),
    }
    p = load_profile(values)
    values.update({
        "HMS_DISPOSABLE_LAB_APPROVED_DATABASE": p["database"],
        "HMS_DISPOSABLE_LAB_APPROVED_ROLE": p["test_role"],
        "HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": p["system_id"],
        "HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY": p["data_directory"],
        "HMS_DISPOSABLE_LAB_DATABASE_URL": (
            f"postgresql+psycopg://{p['test_role']}@127.0.0.1:{p['host_port']}/{p['database']}"
        ),
    })
    if action != "verify":
        values["HMS_QA010B_" + action.upper()] = "1"
    # Includes imports during password hashing: no inherited app URL/dotenv or PG options.
    with patch.dict(os.environ, values, clear=True):
        return fixture.execute(action, artifact_dir, run_id, profile="appointments")


def main(argv=None):
    class RedactedParser(argparse.ArgumentParser):
        def error(self, _message):
            self.exit(2, "Invalid fixture command\n")
    parser = RedactedParser(description=__doc__)
    parser.add_argument("action", choices=("provision", "verify", "cleanup"))
    parser.add_argument("--authorize", required=True, choices=("provision", "verify", "cleanup"))
    parser.add_argument("--approval-file", type=Path, required=True)
    parser.add_argument("--passfile", type=Path, required=True)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--upload-root", type=Path, required=True)
    parser.add_argument("--run-id")
    args = parser.parse_args(argv)
    try:
        result = run_phase(args.action, authorize=args.authorize, approval_file=args.approval_file,
                           passfile=args.passfile, artifact_dir=args.artifact_dir,
                           upload_root=args.upload_root, run_id=args.run_id)
    except Exception:
        # SQLAlchemy/libpq exceptions may embed URLs or submitted parameters.
        print(json.dumps({"status": "STOPPED", "reason": "FIXTURE_PHASE_FAILED",
                          "retry_safe": False}), file=sys.stderr)
        return 1
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
