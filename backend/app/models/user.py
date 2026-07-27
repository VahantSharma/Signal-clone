"""
User model — represents a registered Signal user.

Relationships:
  - User -> Conversation (via ConversationMember): many-to-many through junction table
  - User -> Message (sent messages): one-to-many
  - User -> MessageStatus (received message statuses): one-to-many
  - User -> Contact (owner's contact list): one-to-many
  - User -> Contact (added by others): one-to-many (inverse)

Design notes:
  - phone_number is unique but mocked (format: +1XXXXXXXXXX). Real Signal uses
    phone numbers as primary identifiers; we keep this for authenticity.
  - is_online is denormalized (derived from WebSocket connection state). We accept
    the mild inconsistency risk because: (a) it's updated on every WS connect/disconnect,
    (b) the 10-second grace period absorbs brief disconnects, (c) the alternative
    (querying connection manager on every user lookup) adds latency to hot paths.
  - last_seen_at provides the "last seen" timestamp shown in chat headers when
    a user is offline.
"""
from datetime import datetime

from sqlalchemy import String, Text, Boolean, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base


class User(Base):
    __tablename__ = "users"

    # ── Primary key ──────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(primary_key=True)

    # ── Authentication (mocked) ─────────────────────────────────────────
    # Phone number: unique identifier in Signal's model. Format: +1XXXXXXXXXX
    phone_number: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False, index=True
    )
    # Username: unique handle for contact search/discovery
    username: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )

    # ── Profile ──────────────────────────────────────────────────────────
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    # Avatar URL: DiceBear or initials-based placeholder for demo users
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Status message: Signal's "About" text (e.g., "At the movies 🎬")
    status_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # ── Presence (denormalized from WebSocket state) ─────────────────────
    # last_seen_at: updated on disconnect; used for "last seen X ago" display
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # is_online: denormalized boolean, toggled on WS connect/disconnect.
    # Rationale: avoids N+1 queries to connection manager on user lookups.
    is_online: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # ── Timestamps ───────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )

    # ── Relationships ────────────────────────────────────────────────────
    # Conversations this user belongs to (via ConversationMember junction)
    conversation_memberships: Mapped[list["ConversationMember"]] = relationship(
        "ConversationMember",
        back_populates="user",
        # Cascade: deleting a user removes their membership rows, not the conversations
        cascade="all, delete-orphan",
    )
    # Conversations this user created (for created_by FK)
    created_conversations: Mapped[list["Conversation"]] = relationship(
        "Conversation",
        back_populates="creator",
        # Don't cascade delete conversations when creator is deleted —
        # conversations are community-owned, not creator-owned.
        # FK uses ON DELETE SET NULL (see conversation.py).
    )
    # Messages this user sent
    sent_messages: Mapped[list["Message"]] = relationship(
        "Message",
        back_populates="sender",
        # Don't cascade delete messages when sender is deleted —
        # preserve message history. FK uses ON DELETE SET NULL.
    )
    # MessageStatus rows where this user is the recipient
    received_statuses: Mapped[list["MessageStatus"]] = relationship(
        "MessageStatus",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    # Contacts owned by this user (my contact list)
    owned_contacts: Mapped[list["Contact"]] = relationship(
        "Contact",
        foreign_keys="Contact.owner_id",
        back_populates="owner",
        cascade="all, delete-orphan",
    )
    # Contacts where this user is the contact (added by others)
    added_by_contacts: Mapped[list["Contact"]] = relationship(
        "Contact",
        foreign_keys="Contact.contact_user_id",
        back_populates="contact_user",
        # Don't cascade delete contacts when the referenced user is deleted —
        # let the owner decide to clean up their contact list.
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, username='{self.username}')>"
