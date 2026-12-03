"""Reject runtime upload paths in Git's tracked-file set.

Run from any directory: python backend/scripts/check_tracked_uploads.py
This inspects path metadata only; it never opens uploaded files.
"""

from pathlib import Path
import os
import subprocess
import sys


REPO_ROOT = Path(__file__).resolve().parents[2]
RUNTIME_UPLOAD_ROOTS = ("uploads/", "backend/uploads/")


def is_runtime_upload(path: str) -> bool:
    normalized = path.replace("\\", "/").removeprefix("./").lower()
    return any(
        normalized == root.removesuffix("/") or normalized.startswith(root)
        for root in RUNTIME_UPLOAD_ROOTS
    )


def tracked_paths(repo_root: Path) -> list[str]:
    result = subprocess.run(
        ["git", "-C", str(repo_root), "ls-files", "--cached", "-z"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode:
        raise RuntimeError("Unable to inspect the Git tracked-file set")
    return [os.fsdecode(raw) for raw in result.stdout.split(b"\0") if raw]


def main(repo_root: Path = REPO_ROOT) -> int:
    try:
        paths = tracked_paths(repo_root)
    except RuntimeError as exc:
        print(f"Upload tracking check: {exc}", file=sys.stderr)
        return 2
    count = sum(is_runtime_upload(path) for path in paths)
    if count:
        print(
            f"Upload tracking check failed: {count} runtime upload file(s) tracked. "
            "Remove them from the index with git rm --cached using exact paths.",
            file=sys.stderr,
        )
        return 1
    print("Upload tracking check passed: no runtime upload files tracked.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
