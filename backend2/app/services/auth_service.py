"""
Authentication service — JWT token management and mock OTP verification.

This module provides the core auth primitives used by both the REST routes
and the WebSocket handler:

  - OTP: Mock verification against a fixed code from config.
  - JWT: HS256 signing/verification using python-jose.

Design notes:
  - decode_access_token NEVER raises. It returns None on any failure
    (expired, malformed, bad signature, missing claims). This is critical
    because it's used in both REST dependency injection and the WebSocket
    auth gate — a raised exception in the WS handler would close the
    connection with a generic error instead of sending auth:failed.
  - create_access_token uses "sub" claim (string) for user_id, matching
    the JWT spec's subject claim convention.
"""
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt

from app.config import get_settings


def generate_otp_challenge(phone_number: str) -> dict:
    """
    Validate phone number format and acknowledge OTP send.

    In a real app this would:
      1. Validate phone format (E.164 or local convention)
      2. Generate a random 6-digit code
      3. Store it with a TTL (e.g., 5 minutes) in Redis/DB
      4. Send it via SMS provider (Twilio, etc.)

    Here: no storage needed. The OTP is always settings.OTP_FIXED_CODE.
    We only validate the phone number format as a basic sanity check.
    """
    if not phone_number or len(phone_number.strip()) < 2:
        raise ValueError("Phone number is required")

    return {"message": "OTP sent successfully"}



def verify_otp(phone_number: str, otp_code: str) -> bool:
    """
    Verify the OTP code against the fixed mock code.

    In production, this would compare against a stored code with expiry.
    Here: simple string comparison against settings.OTP_FIXED_CODE.
    """
    settings = get_settings()
    return otp_code == settings.OTP_FIXED_CODE


def create_access_token(user_id: int) -> str:
    """
    Create a signed JWT access token for the given user.

    Payload claims:
      - sub: user_id (as string, per JWT spec)
      - iat: issued-at (now)
      - exp: expiration (now + JWT_EXPIRE_MINUTES)
    """
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)

    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": expire,
    }

    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> int | None:
    """
    Decode and verify a JWT access token. Returns user_id or None.

    This function NEVER raises. Any failure (expired, malformed, bad
    signature, missing "sub" claim) returns None. This is intentional:
    callers (REST dependency, WS auth gate) need a clean True/False
    signal, not exception handling.
    """
    settings = get_settings()

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        user_id_str = payload.get("sub")
        if user_id_str is None:
            return None
        return int(user_id_str)
    except (JWTError, ValueError, KeyError):
        return None
