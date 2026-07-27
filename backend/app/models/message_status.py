"""
MessageStatus model — per-recipient delivery/read status for a message.

This is the core of the delivery receipt system. Each row represents:
  - A message (message_id)
  - A recipient (user_id) — NOT the sender
  - The current status (sent → delivered → read)

Relationships:
  - MessageStatus -> Message: many-to-one
  - MessageStatus -> User (recipient): many-to-one

Design notes:
  - One row per (message, recipient) pair. The unique constraint prevents duplicates.
    For a group of 5 people, a single message produces 4 MessageStatus rows
    (excluding the sender).

  - Status transitions are monotonic (sent → delivered → read), enforced by
    rank checks in the application layer. The database stores the current
    state; the application prevents regressions.

  - We do NOT create a MessageStatus row for the sender. "I read my own message"
    is not a receipt that needs tracking. The sender's UI derives status by
    finding the "worst" status across all recipients:
    - 1:1: worst status determines the tick icon (✓, ✓✓ gray, ✓✓ blue)
    - Groups: aggregate like "Read by 3/4"

  - Index (user_id, status): supports queries like "show me all unread messages"
    (WHERE user_id = X AND status IN ('sent', 'delivered')).

  - ON DELETE CASCADE for both FKs:
    - If a message is deleted, its status rows are deleted (no orphan receipts)
    - If a user is deleted, their status rows are deleted (no orphan recipients)
"""
from datetime import datetime

from sqlalchemy import (
    String, DateTime, ForeignKey, UniqueConstraint, Index, Enum as SAEnum, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base
from .enums import MessageStatusType


class MessageStatus(Base):
    __tablename__ = "message_statuses"

    # ── Constraints ──────────────────────────────────────────────────────
    __table_args__ = (
        # One status row per message per recipient — no duplicates possible
        UniqueConstraint(
            "message_id", "user_id",
            name="uq_message_status"
        ),
        # Index for "unread messages for this user" queries:
        # WHERE user_id = X AND status IN ('sent', 'delivered')
        Index(
            "ix_message_status_user_id_status",
            "user_id", "status"
        ),
    )

    # ── Primary key ──────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(primary_key=True)

    # ── Foreign keys ─────────────────────────────────────────────────────
    # message_id: the message this status row tracks
    # ON DELETE CASCADE: if a message is deleted, delete its status rows.
    # There's no meaning to a receipt for a non-existent message.
    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), nullable=False
    )

    # user_id: the recipient this status row belongs to (NOT the sender)
    # ON DELETE CASCADE: if a user is deleted, delete their status rows.
    # This prevents orphaned rows referencing non-existent users.
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )

    # ── Status ───────────────────────────────────────────────────────────
    # Current delivery/read status. Transitions are monotonic (enforced by app):
    #   sent(0) → delivered(1) → read(2)
    # Regression (e.g., read → sent) is blocked by rank checks.
    status: Mapped[MessageStatusType] = mapped_column(
        SAEnum(MessageStatusType, name="message_status_type", length=10),
        nullable=False,
        default=MessageStatusType.SENT,
    )

    # ── Timestamps ───────────────────────────────────────────────────────
    # updated_at: tracks when the status last changed. Useful for debugging
    # and "last seen" calculations.
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now(), onupdate=func.now()
    )

    # ── Relationships ────────────────────────────────────────────────────
    # The message this status row tracks
    message: Mapped["Message"] = relationship(
        "Message",
        back_populates="statuses",
    )
    # The recipient user (NOT the sender)
    user: Mapped["User"] = relationship(
        "User",
        back_populates="received_statuses",
    )

    def __repr__(self) -> str:
        return (
            f"<MessageStatus(id={self.id}, message_id={self.message_id}, "
            f"user_id={self.user_id}, status='{self.status.value}')>"
        )
