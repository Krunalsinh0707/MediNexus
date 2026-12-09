"""Exact approved Linux identity for opt-in persisted tests; Windows stays unchanged."""

import os
from pathlib import Path

from integration_harness import IntegrationSafetyError
from linux_disposable_target import load_profile, connection_args
from scripts.linux_fresh_bootstrap import profile_digest, verify_forwarding


APPROVED_HASH = 'cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0'
APPROVED_SYSTEM_ID = '7716479205329244196'
WINDOWS_SYSTEM_ID = '7713911594975124980'


def persisted_target():
    """Resolve Linux only with the frozen approval and isolated test credentials."""
    values = os.environ
    profile = load_profile(values)
    if profile is None:
        return None
    if (values.get('HMS_LINUX_DISPOSABLE_PROFILE_SHA256') != APPROVED_HASH or
            profile_digest(Path(values['HMS_LINUX_DISPOSABLE_PROFILE_FILE'])) != APPROVED_HASH or
            (profile['container_name'], profile['database'], profile['host_port'],
             profile['server_version_num'], profile['system_id'], profile['test_role']) !=
            ('medinexus-disposable-cloud-db', 'medinexus_lab_disposable_test',
             25432, 180007, APPROVED_SYSTEM_ID, 'medinexus_db002_test')):
        raise IntegrationSafetyError('Persisted Linux target approval differs')
    connection_args(values)
    verify_forwarding(profile['host_port'])
    return profile


def persisted_system_id(profile):
    return profile['system_id'] if profile else WINDOWS_SYSTEM_ID


def persisted_connect_args(profile):
    return connection_args(os.environ) if profile else {'connect_timeout': 5}
