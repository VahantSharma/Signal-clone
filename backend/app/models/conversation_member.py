"""
ConversationMember model — junction table linking Users to Conversations.

This is the core of the many-to-many relationship between Users and Conversations,
extended with membership-specific attributes (role, read position, mute state).

Relationships:
  - ConversationMember -> Conversation: many-to-one
  - ConversationMember -> User: many-to-one
  - ConversationMember -> Message (last_read): many-to-one via last_read_message_id

Design notes:
  - last_read_message_id replaces a separate read-receipts table.
    Rationale: Instead of a read-receipts table with rows per (message, user),
    we store only the "high-water mark" — the most recent message ID the user
    has read. To compute "unread count", we count messages with ID > last_read_message_id.
    This is O(1) storage per user per conversation vs. O(messages) with a receipt table.
    Trade-off: we lose per-message read timestamps, but Signal's UI only shows
    "read" vs "delivered" (not "read at 3:42 PM"), so this is acceptable.

  - left_at enables soft-remove from groups without deleting the membership row.
    This preserves historical data (who was in the group when a message was sent)
    while allowing the user to be excluded from future messages.

  - is_muted is per-conversation, not global. Users can mute noisy groups
    while keeping DM notifications active.

  - The unique constraint on (conversation_id, user_id) prevents duplicate memberships.
"""
from datetime import datetime

from sqlalchemy import (
    String, Boolean, DateTime, ForeignKey, UniqueConstraint, Enum as SAEnum, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base
from .enums import MemberRole


class ConversationMember(Base):
    __tablename__ = "conversation_members"
    # Explicit unique constraint: one membership row per user per conversation
    __table_args__ = (
        UniqueConstraint(
            "conversation_id", "user_id",
            name="uq_conversation_member"
        ),
    )

    # ── Primary key ──────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(primary_key=True)

    # ── Foreign keys ─────────────────────────────────────────────────────
    # conversation_id: FK to conversations.id
    # ON DELETE CASCADE: if a conversation is deleted, all membership rows
    # are deleted. This is correct — memberships are dependent on the conversation.
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # user_id: FK to users.id
    # ON DELETE CASCADE: if a user is deleted, remove their memberships.
    # This prevents orphaned membership rows pointing to non-existent users.
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # ── Membership attributes ────────────────────────────────────────────
    # Role: "admin" can add/remove members, change group settings;
    # "member" can only send messages and read.
    role: Mapped[MemberRole] = mapped_column(
        SAEnum(MemberRole, name="member_role", length=10),
        nullable=False,
        default=MemberRole.MEMBER,
    )

    # ── Read position tracking ───────────────────────────────────────────
    # last_read_message_id: the most recent message ID this user has read.
    # Used to compute unread counts: count(messages where id > last_read_message_id).
    # ON DELETE SET NULL: if a message is deleted, we don't lose the read position —
    # it just becomes NULL, and the UI treats all messages as "unread" for safety.
    last_read_message_id: Mapped[int | None] = mapped_column(
        ForeignKey("messages.id", ondelete="SET NULL"), nullable=True
    )

    # ── Preferences ──────────────────────────────────────────────────────
    # is_muted: per-conversation mute. User still receives messages but
    # no push notification or badge increment.
    is_muted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # ── Soft-remove (groups only) ────────────────────────────────────────
    # left_at: timestamp when user was removed or left the group.
    # NULL = still active member. Non-NULL = historical membership only.
    # Preserves audit trail for "who was in the group when this message was sent."
    left_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # ── Timestamps ───────────────────────────────────────────────────────
    joined_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )

    # ── Relationships ────────────────────────────────────────────────────
    # The conversation this membership belongs to
    conversation: Mapped["Conversation"] = relationship(
        "Conversation",
        back_populates="members",
    )
    # The user who is a member of this conversation
    user: Mapped["User"] = relationship(
        "User",
        back_populates="conversation_memberships",
    )
    # The last message this user has read (for unread count computation)
    last_read_message: Mapped["Message | None"] = relationship(
        "Message",
        # foreign_keys=[ConversationMember.last_read_message_id] inferred from FK
        post_update=True,  # Prevents circular dependency with Message.conversation
    )

    def __repr__(self) -> str:
        return (
            f"<ConversationMember(id={self.id}, "
            f"conversation_id={self.conversation_id}, "
            f"user_id={self.user_id}, "
            f"role='{self.role.value}')>"
        )
