"""
Application configuration via environment variables.

Design notes:
- Uses pydantic-settings for type-safe env var loading
- JWT_SECRET must be explicitly set in non-dev environments
- Database URL uses aiosqlite for async SQLite support
- All dev-mode defaults are explicitly marked as unsafe for production
"""
from functools import lru_cache

from pydantic import model_validator, field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables.

    For local development, create a .env file in the backend/ directory.
    In production, set these via your deployment platform's secret management.
    """

    # ── Application ──────────────────────────────────────────────────────
    # Neutral branding: "Signal Clone" / "Private Messenger".
    # Note: verification and encryption are mocked in this demo.
    APP_NAME: str = "Private Messenger"


    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True

    # ── Database ─────────────────────────────────────────────────────────
    # SQLite with aiosqlite driver for async support
    DATABASE_URL: str = "sqlite+aiosqlite:///./signal_clone.db"

    # ── JWT Configuration ────────────────────────────────────────────────
    # HMAC-SHA256 symmetric signing. In production, use a long random secret.
    # This default is ONLY valid when DEBUG=True. The validator below
    # enforces that production deployments must set an explicit secret.
    JWT_SECRET: str = "signal-clone-dev-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 4320  # 3 days in minutes

    # ── Mock OTP ─────────────────────────────────────────────────────────
    # Fixed OTP for demo. In production, this would be sent via SMS provider.
    OTP_FIXED_CODE: str = "123456"

    # ── WebSocket ────────────────────────────────────────────────────────
    # Grace period before marking a user offline after WS disconnect.
    # Absorbs brief network drops and tab refreshes.
    WS_GRACE_PERIOD_SECONDS: int = 10

    # ── CORS ─────────────────────────────────────────────────────────────
    # Allowed origins for the Next.js frontend during development.
    CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, v):
        if isinstance(v, str) and v.strip() == "":
            return ["http://localhost:3000", "http://localhost:3001"]
        return v

    # ── Seed ─────────────────────────────────────────────────────────────
    # Auto-seed database on startup if empty. Disable in production.
    SEED_ON_STARTUP: bool = True

    @model_validator(mode="after")
    def _validate_jwt_secret(self) -> "Settings":
        """
        Fail loudly if JWT_SECRET is unset in a non-dev environment.

        In production (DEBUG=False), the secret must be explicitly configured.
        We never silently fall back to a default — that's how token forgery
        vulnerabilities ship to production.
        """
        DEV_SECRET_PREFIX = "signal-clone-dev-secret"
        if not self.DEBUG and self.JWT_SECRET.startswith(DEV_SECRET_PREFIX):
            raise ValueError(
                "JWT_SECRET must be explicitly set in production. "
                "The default dev secret is not safe for non-debug environments. "
                "Set JWT_SECRET in your .env or environment variables."
            )
        return self

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


@lru_cache
def get_settings() -> Settings:
    """
    Get cached settings instance.

    Using lru_cache to avoid re-reading .env file on every request.
    This is safe for single-process development; in production with
    multiple workers, you'd use a different configuration approach.
    """
    return Settings()
