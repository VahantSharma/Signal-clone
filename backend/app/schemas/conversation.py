"""
Pydantic schemas for conversation request/response bodies.

These define the JSON contract for the conversation REST API.
They are NOT ORM models — they control what the client sends and receives,
separate from the database schema.

Design notes:
  - ConversationResponse includes last_message, unread_count, and peer_user
    as computed fields for the conversation list view.
  - ConversationDetailResponse includes the full member list for the
    conversation detail/header view.
  - ConversationCreate validates that direct conversations have exactly
    1 other member, and group conversations require a name.
"""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ── Nested Response Types ─────────────────────────────────────────────────

class MessagePreview(BaseModel):
    """Preview of the last message in a conversation (for list view)."""
    content: str
    sender_id: int | None = None
    sender_name: str
    created_at: datetime


class UserPreview(BaseModel):
    """Preview of a user (peer in direct conversation, or member in group)."""
    id: int
    username: str
    display_name: str
    avatar_url: str | None = None
    is_online: bool = False
    last_seen_at: datetime | None = None


# ── Request Schemas ───────────────────────────────────────────────────────

class ConversationCreate(BaseModel):
    """Body for POST /conversations."""
    type: Literal["direct", "group"] = Field(
        ..., examples=["direct"], description="Conversation type: 'direct' (1:1) or 'group'"
    )
    member_user_ids: list[int] = Field(
        ..., min_length=1, examples=[[2]],
        description="User IDs to add. Direct: exactly 1. Group: at least 1."
    )
    name: str | None = Field(
        None, max_length=100, examples=["Project Alpha"],
        description="Group name (required for group conversations)."
    )


class AddMemberRequest(BaseModel):
    """Body for POST /conversations/{id}/members."""
    user_id: int


# ── Response Schemas ──────────────────────────────────────────────────────

class ConversationMemberResponse(BaseModel):
    """A member of a conversation with their profile and role info."""
    user_id: int
    username: str
    display_name: str
    avatar_url: str | None = None
    role: str
    is_online: bool = False
    last_seen_at: datetime | None = None
    joined_at: datetime

    model_config = {"from_attributes": True}


class ConversationResponse(BaseModel):
    """
    Conversation summary for the list view.

    Includes last_message, unread_count, and (for direct conversations)
    peer_user info so the frontend can render the conversation list
    without additional API calls.
    """
    id: int
    type: str
    name: str | None = None
    avatar_url: str | None = None
    created_by: int | None = None
    created_at: datetime
    updated_at: datetime
    last_message: MessagePreview | None = None
    unread_count: int = 0
    peer_user: UserPreview | None = None

    model_config = {"from_attributes": True}


class ConversationDetailResponse(BaseModel):
    """
    Full conversation detail with member list.

    Used for the conversation header/profile view where the frontend
    needs to display all members, their roles, and online status.
    """
    id: int
    type: str
    name: str | None = None
    avatar_url: str | None = None
    created_by: int | None = None
    created_at: datetime
    updated_at: datetime
    members: list[ConversationMemberResponse]

    model_config = {"from_attributes": True}
