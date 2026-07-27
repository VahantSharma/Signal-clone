"""
Async SQLAlchemy engine and session factory for SQLite.

This module provides:
  - An async SQLAlchemy engine using aiosqlite driver
  - A session factory for creating database sessions
  - A FastAPI dependency for route injection (get_db)

Design notes:
  - We use aiosqlite for async SQLite support. SQLite is single-writer by
    default, so we configure check_same_thread=False for async usage.
  - The session factory uses expire_on_commit=False to avoid lazy-load issues
    after commit in async context (async doesn't support implicit IO).
  - We use NullPool for SQLite to avoid connection pooling overhead (SQLite
    is file-based, not a client-server DB).
  - DATABASE_URL is read from config.py to avoid hardcoding and ensure the
    .env file is the single source of truth.
"""
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.config import get_settings
from app.models import Base

# ── Engine ───────────────────────────────────────────────────────────────
# create_async_engine creates an AsyncEngine that manages async connections.
#
# Configuration:
#   - echo=False: don't log SQL statements (set True for debugging)
#   - poolclass=NullPool: disable connection pooling for SQLite (file-based DB,
#     pooling adds overhead without benefit)
#   - connect_args={"check_same_thread": False}: required for async SQLite,
#     allows the connection to be used across threads (aiosqlite handles this)
#
# DATABASE_URL is read from config at module import time. This is safe because
# Settings is cached via lru_cache and the URL doesn't change at runtime.
settings = get_settings()
engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    poolclass=NullPool,
    connect_args={"check_same_thread": False},
)

# ── Session Factory ──────────────────────────────────────────────────────
# async_sessionmaker creates AsyncSession instances bound to the engine.
#
# Configuration:
#   - class_=AsyncSession: use async session class
#   - expire_on_commit=False: after commit(), objects don't expire.
#     This is critical for async: expired objects trigger lazy-load IO,
#     which fails in async context. With expire_on_commit=False, objects
#     remain usable after commit without re-querying.
#   - autoflush=False: don't auto-flush before queries. We explicitly
#     flush when needed (e.g., to get generated IDs).
SessionLocal = async_sessionmaker(
    class_=AsyncSession,
    bind=engine,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    FastAPI dependency that yields a database session.

    Usage in routes:
        @router.get("/users")
        async def get_users(db: AsyncSession = Depends(get_db)):
            result = await db.execute(select(User))
            return result.scalars().all()

    The session is automatically closed after the request completes.
    If the request raises an exception, the session is rolled back.
    """
    async with SessionLocal() as session:
        try:
            yield session
            # Commit is explicit in route handlers, not auto-committed here.
            # This gives handlers control over transaction boundaries.
        except Exception:
            # Rollback on any exception to prevent partial writes
            await session.rollback()
            raise
        finally:
            # Ensure session is always closed, even if yield raises
            await session.close()


async def init_db() -> None:
    """
    Create all tables defined in Base.metadata.

    Called once on application startup. Uses create_all() which is idempotent
    — it only creates tables that don't already exist.

    This is a deliberate scope decision: we use create_all() instead of
    Alembic migrations because:
      1. The assignment doesn't require migration management
      2. SQLite is a demo database, not production
      3. We can re-seed by deleting the DB file and restarting

    If this were production, we'd use Alembic for schema versioning.
    """
    async with engine.begin() as conn:
        # run_sync is required because create_all is synchronous.
        # SQLAlchemy's async API wraps sync operations via run_sync.
        await conn.run_sync(Base.metadata.create_all)


async def close_db() -> None:
    """Dispose of the engine and close all connections. Called on app shutdown."""
    await engine.dispose()
