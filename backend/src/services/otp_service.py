import secrets
import hashlib
import logging
from datetime import datetime, timedelta, timezone
from typing import Tuple, Optional
from sqlalchemy.orm import Session
from sqlalchemy import delete, func

from src.models import PasswordResetOTP, User

logger = logging.getLogger("health_analyzer.otp_service")

def _hash_otp(otp_str: str) -> str:
    return hashlib.sha256(otp_str.strip().encode("utf-8")).hexdigest()

class OTPService:
    """
    Service layer for 6-digit numeric OTP generation, rate limiting,
    database persistence, verification, and attempt checking.
    """

    @staticmethod
    def generate_6digit_otp() -> str:
        """Generate cryptographically secure 6-digit numeric OTP string."""
        digits = [str(secrets.randbelow(10)) for _ in range(6)]
        return "".join(digits)

    @staticmethod
    def matches_otp(stored_hash: str, submitted_code: str) -> bool:
        return secrets.compare_digest(stored_hash, _hash_otp(submitted_code))

    @staticmethod
    def _lock_account(db: Session, email: str) -> bool:
        return db.query(User.id).filter(
            func.lower(func.btrim(User.email)) == email,
            User.password_hash.is_not(None),
        ).with_for_update().first() is not None

    @classmethod
    def create_otp_for_email(
        cls,
        db: Session,
        email: str,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None
    ) -> Tuple[bool, str, Optional[str]]:
        """
        Generate and persist a new 6-digit OTP for email.
        The account lock serializes resend, verification and final consumption.
        Retain bounded history for the per-account 10-minute request limit.
        """
        email = email.strip().lower()
        now = datetime.now(timezone.utc)
        ten_mins_ago = now - timedelta(minutes=10)
        try:
            if not cls._lock_account(db, email):
                db.rollback()
                return False, "Reset request unavailable", None
            db.execute(delete(PasswordResetOTP).where(
                PasswordResetOTP.email == email, PasswordResetOTP.created_at < ten_mins_ago
            ))
            recent_count = db.query(func.count(PasswordResetOTP.id)).filter(
                PasswordResetOTP.email == email,
                PasswordResetOTP.created_at >= ten_mins_ago
            ).scalar()
            if recent_count >= 3:
                db.rollback()
                return False, "Reset request limit reached", None
            otp_code = cls.generate_6digit_otp()
            otp_record = PasswordResetOTP(
                email=email, otp=_hash_otp(otp_code), attempts=0, verified=False,
                created_at=now, expires_at=now + timedelta(minutes=5),
                ip_address=ip_address, user_agent=user_agent
            )
            db.add(otp_record)
            db.commit()
            logger.info("Generated password reset OTP")
            return True, "OTP Generated Successfully", otp_code
        except Exception:
            db.rollback()
            logger.error("Failed to save OTP to database")
            return False, "Database error generating OTP", None

    @classmethod
    def verify_otp_for_email(cls, db: Session, email: str, input_otp: str) -> Tuple[bool, str]:
        """
        Validate input OTP for email against database record.
        Enforces:
        - Check record exists
        - Expiry check (5 mins)
        - Attempts check (max 5 attempts)
        - Single-use validation
        """
        email = email.strip().lower()
        now = datetime.now(timezone.utc)
        if not cls._lock_account(db, email):
            db.rollback()
            return False, "Invalid or Expired OTP"
        record = db.query(PasswordResetOTP).filter(
            PasswordResetOTP.email == email
        ).order_by(PasswordResetOTP.id.desc()).with_for_update().first()

        if not record:
            db.rollback()
            return False, "Invalid or Expired OTP"

        # Check expiration time
        record_expires = record.expires_at
        if record_expires.tzinfo is None:
            record_expires = record_expires.replace(tzinfo=timezone.utc)

        if now >= record_expires:
            db.rollback()
            return False, "OTP Expired"

        # Check maximum verification attempts limit (max 5)
        if record.attempts >= 5:
            db.rollback()
            return False, "Maximum OTP verification attempts exceeded. Please request a new OTP."

        # Verify only the stored hash, using a timing-safe comparison.
        is_valid = cls.matches_otp(record.otp, input_otp.strip())

        if not is_valid:
            record.attempts += 1
            db.commit()
            remaining = 5 - record.attempts
            if remaining > 0:
                return False, f"Invalid OTP. {remaining} attempt(s) remaining."
            return False, "Invalid OTP. Limit exceeded."

        # Success! Mark verified
        record.verified = True
        db.commit()
        logger.info("Password reset OTP verified")
        return True, "OTP Verified"

otp_service = OTPService()
