"""
User search REST API routes.

Routes:
  GET /users/search?q= — Partial-match search on username, display_name, and phone_number

Design notes:
  - Search is case-insensitive (ILIKE for SQLite).
  - Current user is excluded from results.
  - Limited to 20 results to prevent excessive data transfer.
"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User

router = APIRouter()


@router.get("/users/search")
async def search_users(
    q: str = Query(..., min_length=1, max_length=50, description="Search query"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Search users by username, display_name, or phone number (partial match).

    Returns up to 20 matching users, excluding the current user.
    Case-insensitive matching on username, display_name, and phone_number.
    """
    search_pattern = f"%{q}%"

    result = await db.execute(
        select(User).where(
            or_(
                User.username.ilike(search_pattern),
                User.display_name.ilike(search_pattern),
                User.phone_number.ilike(search_pattern),
            ),
            User.id != current_user.id,
        ).limit(20)
    )
    users = result.scalars().all()

    return [
        {
            "id": user.id,
            "username": user.username,
            "display_name": user.display_name,
            "avatar_url": user.avatar_url,
            "is_online": user.is_online,
            "last_seen_at": user.last_seen_at,
        }
        for user in users
    ]
