"""Linux protection checks for operator-owned disposable-test artifacts.

No environment loading, credential output, or database access on import.
"""

import os
from pathlib import Path
import stat
import sys

from integration_harness import IntegrationSafetyError


def verify_linux_path(path):
    """Require a canonical private leaf, trusted ancestors, and no POSIX ACLs.

    Root-owned sticky /tmp is the sole shared writable ancestor exception.
    The owner UID is the executing operator; root-owned ancestors are trusted.
    Same-UID processes remain part of the operator trust boundary.
    """
    if sys.platform != "linux" or not hasattr(os, "geteuid"):
        raise IntegrationSafetyError("Unsupported protected-artifact platform")
    path = Path(path)
    uid = os.geteuid()
    try:
        if not path.is_absolute() or str(path) != str(path.resolve(strict=True)):
            raise IntegrationSafetyError("Protected path must be canonical and absolute")
        for component in (*reversed(path.parents), path):
            info = component.lstat()
            if stat.S_ISLNK(info.st_mode) or info.st_uid not in {0, uid}:
                raise IntegrationSafetyError("Untrusted protected-path ownership or symlink")
            if os.listxattr(component) and any(
                name in {"system.posix_acl_access", "system.posix_acl_default"}
                for name in os.listxattr(component)
            ):
                raise IntegrationSafetyError("Extended protected-path ACLs are unsupported")
            mode = stat.S_IMODE(info.st_mode)
            shared_tmp = component == Path("/tmp") and info.st_uid == 0 and mode == 0o1777
            if component != path:
                if not stat.S_ISDIR(info.st_mode) or (mode & 0o022 and not shared_tmp):
                    raise IntegrationSafetyError("Unsafe protected parent directory")
            else:
                expected = 0o700 if stat.S_ISDIR(info.st_mode) else 0o600
                if info.st_uid != uid or mode != expected or not (
                    stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)
                ) or (stat.S_ISREG(info.st_mode) and info.st_nlink != 1):
                    raise IntegrationSafetyError("Protected leaf requires private ownership and mode")
        if path.is_file():
            parent = path.parent.stat()
            if parent.st_uid != uid or stat.S_IMODE(parent.st_mode) != 0o700:
                raise IntegrationSafetyError("Protected file requires an operator-private parent")
    except (OSError, ValueError, RuntimeError):
        raise IntegrationSafetyError("Could not verify protected path") from None
    return path


def read_protected_text(path):
    path = verify_linux_path(path)
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, "r", encoding="utf-8") as handle:
            opened = os.fstat(handle.fileno())
            current = path.lstat()
            if not stat.S_ISREG(opened.st_mode) or (opened.st_dev, opened.st_ino) != (
                current.st_dev, current.st_ino
            ):
                raise IntegrationSafetyError("Protected file changed while opening")
            return handle.read(65537)
    except (OSError, UnicodeError):
        raise IntegrationSafetyError("Could not read protected file") from None
