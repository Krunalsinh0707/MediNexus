"""Exercise auth's import-time key guard without importing application modules."""

import ast
import hashlib
from pathlib import Path
from types import SimpleNamespace

import pytest


AUTH_SOURCE = Path(__file__).resolve().parents[1] / "src" / "auth.py"


def _evaluate_key_guard(settings):
    tree = ast.parse(AUTH_SOURCE.read_text(encoding="utf-8"), filename=str(AUTH_SOURCE))

    def assignment_name(node):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            return getattr(node.targets[0], "id", None)
        return None

    start = next(i for i, node in enumerate(tree.body) if assignment_name(node) == "LEGACY_DEVELOPMENT_KEY_SHA256")
    end = next(i for i, node in enumerate(tree.body) if assignment_name(node) == "ALGORITHM")
    guard = ast.Module(body=tree.body[start:end], type_ignores=[])
    namespace = {
        "os": SimpleNamespace(getenv=lambda name, default=None: settings.get(name, default)),
        "hashlib": hashlib,
    }
    exec(compile(guard, str(AUTH_SOURCE), "exec"), namespace)
    return namespace


@pytest.mark.parametrize("key", [None, "", " \t "])
def test_missing_or_blank_signing_key_fails_closed(key):
    settings = {} if key is None else {"SECRET_KEY": key}
    with pytest.raises(RuntimeError, match="Set SECRET_KEY to a non-blank signing key"):
        _evaluate_key_guard(settings)


def test_explicit_development_key_is_used_without_fallback():
    key = "x" * 40
    assert _evaluate_key_guard({"SECRET_KEY": key})["SECRET_KEY"] == key


def test_short_production_key_is_rejected():
    with pytest.raises(RuntimeError, match="Production requires a unique SECRET_KEY"):
        _evaluate_key_guard({"ENVIRONMENT": "production", "SECRET_KEY": "x" * 20})


def test_production_key_of_required_length_is_accepted():
    key = "x" * 40
    assert _evaluate_key_guard({"ENVIRONMENT": "production", "SECRET_KEY": key})["SECRET_KEY"] == key
