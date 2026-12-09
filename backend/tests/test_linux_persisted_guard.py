"""Offline checks for opt-in persisted Linux identity selection."""

import pytest

from integration_harness import IntegrationSafetyError
import linux_persisted_guard as guard


def profile():
    return dict(container_name='medinexus-disposable-cloud-db',
                database='medinexus_lab_disposable_test', host_port=25432,
                server_version_num=180007, system_id=guard.APPROVED_SYSTEM_ID,
                test_role='medinexus_db002_test')


def test_windows_path_retains_original_system_id(monkeypatch):
    monkeypatch.setattr(guard, 'load_profile', lambda _: None)
    assert guard.persisted_target() is None
    assert guard.persisted_system_id(None) == guard.WINDOWS_SYSTEM_ID
    assert guard.persisted_connect_args(None) == {'connect_timeout': 5}


def test_linux_exact_profile_requires_hash_passfile_and_forwarding_check(monkeypatch):
    p = profile()
    monkeypatch.setattr(guard, 'load_profile', lambda _: p)
    monkeypatch.setattr(guard, 'profile_digest', lambda _: guard.APPROVED_HASH)
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_SHA256', guard.APPROVED_HASH)
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_FILE', '/protected/profile')
    calls = []
    monkeypatch.setattr(guard, 'connection_args', lambda _: calls.append('passfile') or {'connect_timeout': 5, 'passfile': '/protected/passfile'})
    monkeypatch.setattr(guard, 'verify_forwarding', lambda port: calls.append(port))
    assert guard.persisted_target() is p
    assert guard.persisted_system_id(p) == guard.APPROVED_SYSTEM_ID
    assert guard.persisted_connect_args(p)['passfile'] == '/protected/passfile'
    assert calls == ['passfile', 25432, 'passfile']


@pytest.mark.parametrize('changed', ('system_id', 'host_port', 'test_role'))
def test_linux_target_drift_fails_closed(monkeypatch, changed):
    p = profile()
    p[changed] = 'wrong' if changed != 'host_port' else 5432
    monkeypatch.setattr(guard, 'load_profile', lambda _: p)
    monkeypatch.setattr(guard, 'profile_digest', lambda _: guard.APPROVED_HASH)
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_SHA256', guard.APPROVED_HASH)
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_FILE', '/protected/profile')
    with pytest.raises(IntegrationSafetyError, match='approval differs'):
        guard.persisted_target()


def test_linux_profile_hash_drift_fails_closed(monkeypatch):
    monkeypatch.setattr(guard, 'load_profile', lambda _: profile())
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_SHA256', guard.APPROVED_HASH)
    monkeypatch.setenv('HMS_LINUX_DISPOSABLE_PROFILE_FILE', '/protected/profile')
    monkeypatch.setattr(guard, 'profile_digest', lambda _: '0' * 64)
    with pytest.raises(IntegrationSafetyError, match='approval differs'):
        guard.persisted_target()
