"""One opt-in PostgreSQL identity proof contained by the Phase 4A harness."""

import asyncio
import os
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import IntegrityError

import integration_harness as harness
from src import auth
from src.models import User


pytestmark = pytest.mark.skipif(
    os.environ.get("HMS_MEDINEXUS_INTEGRATION_TESTS") != "1",
    reason="real PostgreSQL identity proof requires explicit opt-in",
)


def _unused_negative_id():
    return -(1_000_000_000 + uuid4().int % 1_000_000_000)


def _read_only_user_state(engine, url, user_id, email):
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            harness.verify_identity(connection, url)
            count = connection.execute(select(func.count()).select_from(User)).scalar_one()
            matches = connection.execute(
                select(func.count()).select_from(User).where(
                    (User.id == user_id) | (func.lower(func.btrim(User.email)) == email)
                )
            ).scalar_one()
            return count, matches


def test_real_postgresql_identity_lookup_authentication_and_rollback():
    url = harness.require_target()
    marker, email = harness.synthetic_identity()
    email = email.lower()
    user_id = _unused_negative_id()
    duplicate_id = _unused_negative_id()
    mobile_no = "8" + str(uuid4().int % 1_000_000_000).zfill(9)
    password = "Synthetic-Password-4C!"
    password_hash = auth.get_password_hash(password)
    verifier = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 5})
    runner = asyncio.Runner()
    event_loop = runner.get_loop()

    try:
        before_count, before_matches = _read_only_user_state(
            verifier, url, user_id, email
        )
        assert before_matches == 0, "synthetic user identifier unexpectedly exists"

        with harness.orm_rollback_scope() as session:
            session.add(User(
                id=user_id,
                email=email,
                mobile_no=mobile_no,
                blood_group="O+",
                password_hash=password_hash,
                full_name="Synthetic Phase 4C Identity",
                role="admin",
                mrn=None,
                email_verified=1,
                mobile_verified=1,
                profile_data={"test": "phase-4c-identity"},
            ))
            session.flush()
            session.commit()

            stored = session.scalar(select(User).where(
                func.lower(func.btrim(User.email)) == email
            ))
            assert stored is not None and stored.id == user_id and stored.mrn is None
            assert auth.verify_password(password, stored.password_hash)
            assert not auth.verify_password("Wrong-Password-4C!", stored.password_hash)

            token = auth.create_access_token({
                "sub": email,
                "user_id": user_id,
                "role": "patient",
            })
            identity = runner.run(auth.get_current_user(token=token, db=session))
            assert identity.user_id == user_id
            assert identity.email == email
            assert identity.role == "admin"
            assert runner.run(auth.get_current_admin(identity)).user_id == user_id

            session.add(User(
                id=duplicate_id,
                email=email.upper(),
                mobile_no="9" + mobile_no[1:],
                blood_group="O+",
                password_hash=password_hash,
                full_name="Synthetic Duplicate Identity",
                role="admin",
            ))
            with pytest.raises(IntegrityError):
                session.flush()
            session.rollback()

            assert session.scalar(select(func.count()).select_from(User).where(
                User.id == user_id
            )) == 1

        after_count, after_matches = _read_only_user_state(
            verifier, url, user_id, email
        )
        assert after_count == before_count
        assert after_matches == 0
        print(
            f"phase4c identity rollback verified: table=users id={user_id} "
            f"marker={marker} baseline_rows={before_count}"
        )
    finally:
        runner.close()
        verifier.dispose()

    assert event_loop.is_closed()
