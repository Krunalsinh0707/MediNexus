"""Startup checks without importing the API or opening a database."""
import ast
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
import os

import pytest


def load_lifespan(check, seed, admin, password_check=None):
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'src/api.py').read_text(encoding='utf-8'))
    function = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == 'lifespan')
    namespace = {'FastAPI': object, 'asynccontextmanager': asynccontextmanager, 'os': os,
                 'require_current_schema': check, 'init_db': seed, 'create_default_admin': admin,
                 'configured_default_admin_password': password_check or Mock()}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<lifespan-only>', 'exec'), namespace)
    return namespace['lifespan']


@pytest.mark.parametrize('enabled', [False, True])
def test_initialization_is_explicit_and_backward_compatible(monkeypatch, enabled):
    monkeypatch.setenv('HMS_SEED_DEFAULTS', 'true' if enabled else 'false')
    check, seed, admin, password_check = Mock(), Mock(), Mock(), Mock()
    lifespan = load_lifespan(check, seed, admin, password_check)

    async def run():
        async with lifespan(None):
            pass

    asyncio.run(run())
    check.assert_called_once()
    assert seed.call_count == admin.call_count == int(enabled)
    assert password_check.call_count == int(enabled)


def test_missing_admin_password_stops_before_schema_access_or_seeding(monkeypatch):
    monkeypatch.setenv('HMS_SEED_DEFAULTS', 'true')
    check, seed, admin = Mock(), Mock(), Mock()
    password_check = Mock(side_effect=RuntimeError('Set DEFAULT_ADMIN_PASSWORD'))
    lifespan = load_lifespan(check, seed, admin, password_check)

    async def run():
        async with lifespan(None):
            pytest.fail('Startup must not succeed')

    with pytest.raises(RuntimeError, match='Set DEFAULT_ADMIN_PASSWORD'):
        asyncio.run(run())
    check.assert_not_called()
    seed.assert_not_called()
    admin.assert_not_called()


def load_admin_password_guard(value, *, production=False):
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'src/api.py').read_text(encoding='utf-8'))
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'configured_default_admin_password')
    settings = {} if value is None else {'DEFAULT_ADMIN_PASSWORD': value}
    namespace = {'os': SimpleNamespace(getenv=lambda name: settings.get(name)), 'IS_PRODUCTION': production}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<admin-password-only>', 'exec'), namespace)
    return namespace['configured_default_admin_password']()


@pytest.mark.parametrize('value', [None, '', ' \t '])
def test_admin_password_guard_rejects_missing_or_blank_value(value):
    with pytest.raises(RuntimeError, match='Set DEFAULT_ADMIN_PASSWORD'):
        load_admin_password_guard(value)


def test_admin_password_guard_preserves_valid_configuration():
    assert load_admin_password_guard('x' * 20) == 'x' * 20
    with pytest.raises(RuntimeError, match='at least 16 characters'):
        load_admin_password_guard('x' * 15, production=True)


def test_failed_schema_readiness_prevents_all_seeding(monkeypatch):
    monkeypatch.setenv('HMS_SEED_DEFAULTS', 'true')
    seed, admin = Mock(), Mock()
    lifespan = load_lifespan(Mock(side_effect=RuntimeError('schema is not current')), seed, admin)

    async def run():
        async with lifespan(None):
            pytest.fail('Startup must not succeed')

    with pytest.raises(RuntimeError, match='schema is not current'):
        asyncio.run(run())
    seed.assert_not_called()
    admin.assert_not_called()


def test_explicit_admin_seed_failure_rolls_back_and_fails_startup():
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'src/api.py').read_text(encoding='utf-8'))
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'create_default_admin')
    db = Mock()
    db.query.side_effect = RuntimeError('synthetic seed failure')
    namespace = {'SessionLocal': lambda: db, 'os': os, 'func': Mock(),
                 'DBUser': Mock(), 'get_password_hash': Mock(),
                 'configured_default_admin_password': lambda: 'x' * 20}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<admin-seed-only>', 'exec'), namespace)
    with pytest.raises(RuntimeError, match='synthetic seed failure'):
        namespace['create_default_admin']()
    db.rollback.assert_called_once()
    db.close.assert_called_once()


def test_direct_admin_creation_requires_password_before_session():
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'src/api.py').read_text(encoding='utf-8'))
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'create_default_admin')
    session_factory = Mock()
    namespace = {'SessionLocal': session_factory,
                 'configured_default_admin_password': Mock(side_effect=RuntimeError('Set DEFAULT_ADMIN_PASSWORD'))}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<admin-seed-only>', 'exec'), namespace)

    with pytest.raises(RuntimeError, match='Set DEFAULT_ADMIN_PASSWORD'):
        namespace['create_default_admin']()
    session_factory.assert_not_called()


def test_default_admin_uses_operator_password_with_fake_session():
    tree = ast.parse((Path(__file__).resolve().parents[1] / 'src/api.py').read_text(encoding='utf-8'))
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'create_default_admin')
    db = Mock()
    db.query.return_value.filter.return_value.first.return_value = None
    password_check = Mock(return_value='x' * 20)
    hash_password = Mock(return_value='synthetic-hash')
    namespace = {'SessionLocal': lambda: db, 'os': os, 'func': Mock(),
                 'DBUser': Mock(), 'get_password_hash': hash_password,
                 'configured_default_admin_password': password_check}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<admin-seed-only>', 'exec'), namespace)

    namespace['create_default_admin']()

    password_check.assert_called_once()
    hash_password.assert_called_once_with('x' * 20)
    db.add.assert_called_once()
    db.commit.assert_called_once()
    db.close.assert_called_once()
