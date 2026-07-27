"""
Application entry point for development.

Run with: python run.py

This starts the FastAPI application with uvicorn in development mode.
For production, use: uvicorn app.main:app --host 0.0.0.0 --port 8000
"""
import uvicorn

from app.config import get_settings


def main():
    """Start the development server."""
    settings = get_settings()

    print(f"\n{'='*60}")
    print(f"Starting {settings.APP_NAME} v{settings.APP_VERSION}")
    print(f"Debug mode: {settings.DEBUG}")
    print(f"API docs: http://localhost:8000/docs")
    print(f"{'='*60}\n")

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.DEBUG,  # Auto-reload on code changes in dev
        log_level="info" if settings.DEBUG else "warning",
    )


if __name__ == "__main__":
    main()
