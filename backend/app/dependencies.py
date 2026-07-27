"""
FastAPI dependency injection for authenticated routes.

This module provides:
  - get_current_user: extracts and validates the JWT, returns the User row.
  - get_conversation_member: verifies the current user is an active member
    of a specific conversation (used on all conversation-scoped routes).

Usage in routes:
    from app.dependencies import get_current_user, get_conversation_member
    from app.models import User, ConversationMember

    @router.get("/me")
    async def get_me(user: User = Depends(get_current_user)):
        return user

    @router.get("/conversations/{id}/messages")
    async def get_messages(
        member: ConversationMember = Depends(get_conversation_member),
    ):
        # member is guaranteed to be an active (left_at IS NULL) member
        ...
"""
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import User, ConversationMember
from app.services.auth_service import decode_access_token

# OAuth2PasswordBearer extracts the Bearer token from the Authorization header.
#
# tokenUrl points to the endpoint that returns the JWT. This is used by
# FastAPI's OpenAPI docs ("Authorize" button) for documentation purposes.
# Known limitation: Swagger's form-encoded "Authorize" popup won't work
# against our JSON-body otp/verify endpoint. To test auth via /docs,
# manually paste the Bearer token obtained from POST /auth/otp/verify.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/otp/verify")


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    FastAPI dependency: extract and validate the current user from the JWT.

    Flow:
      1. Extract Bearer token from Authorization header (handled by oauth2_scheme)
      2. Decode JWT → get user_id (returns None on any failure)
      3. Query User row from DB
      4. Return User ORM object or raise 401

    This dependency is used on all protected REST routes.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )

    user_id = decode_access_token(token)
    if user_id is None:
        raise credentials_exception

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        raise credentials_exception

    return user


async def get_conversation_member(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationMember:
    """
    Reusable dependency: verify current_user is an active member of the conversation.

    Raises 403 if not a member or if left_at IS NOT NULL (soft-removed).
    Returns the ConversationMember row so routes can inspect role, last_read, etc.
    """
    result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == current_user.id,
            ConversationMember.left_at.is_(None),
        )
    )
    member = result.scalar_one_or_none()
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not a member of this conversation",
        )
    return member
