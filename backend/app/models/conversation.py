"""
Conversation model — represents a 1:1 direct or group chat.

Relationships:
  - Conversation -> User (creator): many-to-one via created_by FK
  - Conversation -> ConversationMember: one-to-many
  - Conversation -> Message: one-to-many

Design notes:
  - updated_at is bumped on every new message (application-level update).
    This drives conversation-list sort order without scanning the messages table.
  - For direct conversations, name/avatar_url are NULL; the UI derives them
    from the other member's profile.
  - type field enables a single conversations table (no polymorphic inheritance),
    simplifying queries and avoiding table-per-type JOIN overhead.
"""
from datetime import datetime

from sqlalchemy import String, Text, DateTime, ForeignKey, Enum as SAEnum, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base
from .enums import ConversationType


class Conversation(Base):
    __tablename__ = "conversations"

    # ── Primary key ──────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(primary_key=True)

    # ── Type discriminator ───────────────────────────────────────────────
    # "direct" = 1:1 chat, "group" = group chat
    type: Mapped[ConversationType] = mapped_column(
        SAEnum(ConversationType, name="conversation_type", length=10),
        nullable=False,
        default=ConversationType.DIRECT,
    )

    # ── Group-only fields (NULL for direct conversations) ────────────────
    # Group display name (e.g., "Project Alpha Team")
    name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Group avatar URL (DiceBear or custom upload)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # ── Ownership ────────────────────────────────────────────────────────
    # created_by: the user who initiated this conversation.
    # FK ON DELETE SET NULL: if the creator deletes their account, the
    # conversation persists (SET NULL) — messages and members are preserved.
    # This is intentional: conversations are community-owned, not creator-owned.
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # ── Timestamps ───────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )
    # updated_at: bumped on every new message for conversation-list sorting.
    # This avoids a JOIN to messages table on every conversation list query.
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now(), onupdate=func.now()
    )

    # ── Relationships ────────────────────────────────────────────────────
    # The user who created this conversation
    creator: Mapped["User | None"] = relationship(
        "User",
        back_populates="created_conversations",
        # foreign_keys=[Conversation.created_by] is inferred from the FK column
    )
    # All members of this conversation (via junction table)
    members: Mapped[list["ConversationMember"]] = relationship(
        "ConversationMember",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )
    # All messages in this conversation
    messages: Mapped[list["Message"]] = relationship(
        "Message",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return (
            f"<Conversation(id={self.id}, type='{self.type.value}', "
            f"name='{self.name}')>"
        )
