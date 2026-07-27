"""
FastAPI application entry point.

This module creates the FastAPI app instance, configures middleware,
and registers startup/shutdown hooks for database initialization.

Startup sequence:
  1. Create all database tables (idempotent via create_all)
  2. Check if users table is empty
  3. If empty, seed with demo data (8 users, 6 conversations, 123+ messages)
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.config import get_settings
from app.database import init_db, close_db, SessionLocal
from app.models import User


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.

    Handles startup and shutdown events:
      1. Create database tables
      2. Seed database if empty (always — app is useless with zero users)
      3. Dispose database connections on shutdown
    """
    # ── Startup ──────────────────────────────────────────────────────────
    settings = get_settings()
    print(f"[STARTUP] {settings.APP_NAME} v{settings.APP_VERSION}")
    print(f"[STARTUP] Debug mode: {settings.DEBUG}")

    # Create all tables (idempotent — only creates missing tables)
    await init_db()
    print("[STARTUP] Database tables created/verified")

    # Always seed if users table is empty — no env var guard.
    # A messaging app with zero users is useless on any deployment.
    async with SessionLocal() as session:
        result = await session.execute(select(User).limit(1))
        if result.scalar_one_or_none() is None:
            from app.seed import seed_if_empty
            await seed_if_empty()

    print("[STARTUP] Application ready")
    yield

    # ── Shutdown ─────────────────────────────────────────────────────────
    print("[SHUTDOWN] Disposing database connections")
    await close_db()
    print("[SHUTDOWN] Application stopped")


def create_app() -> FastAPI:
    """
    Create and configure the FastAPI application.

    Returns:
        Configured FastAPI instance ready to run
    """
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        debug=settings.DEBUG,
        lifespan=lifespan,
        # Disable default OpenAPI docs in production
        docs_url="/docs" if settings.DEBUG else None,
        redoc_url="/redoc" if settings.DEBUG else None,
    )

    # ── CORS Configuration ───────────────────────────────────────────────
    # Allow Next.js frontend to make API requests during development
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ── Include Routers ──────────────────────────────────────────────────
    from app.routers.auth import router as auth_router
    app.include_router(auth_router, prefix="/auth", tags=["auth"])

    from app.routers.conversations import router as conversations_router
    app.include_router(conversations_router, tags=["conversations"])

    from app.routers.users import router as users_router
    app.include_router(users_router, tags=["users"])

    from app.routers.contacts import router as contacts_router
    app.include_router(contacts_router, tags=["contacts"])

    from app.websocket.handler import router as websocket_router
    app.include_router(websocket_router)

    # ── Health Check Endpoint ────────────────────────────────────────────
    @app.get("/health")
    async def health_check():
        """Simple health check endpoint for monitoring."""
        return {"status": "ok"}

    return app


# Create the app instance (imported by uvicorn)
app = create_app()
