"""
Contact model — represents an "added contact" relationship between two users.

This models Signal's "add to contacts" feature as a distinct relationship,
not just "any user can message any user."

Relationships:
  - Contact -> User (owner): many-to-one via owner_id FK
  - Contact -> User (contact): many-to-one via contact_user_id FK

Design notes:
  - This is a directed relationship: Alice can add Bob without Bob adding Alice.
    Both directions exist as separate rows if both add each other.

  - nickname is an optional local alias. Alice might save Bob as "Bob (Work)"
    while Bob sees Alice by her display name. This is purely local to the owner.

  - The unique constraint on (owner_id, contact_user_id) prevents duplicate
    contact entries. You can't add the same person twice.

  - ON DELETE CASCADE for both FKs:
    - If the owner is deleted, their contact list is deleted (orphaned contacts
      serve no purpose)
    - If the contact user is deleted, the contact entry is deleted (the reference
      is invalid)

  - This table is used for:
    - Contact search/autocomplete (find users to message)
    - Contact list display
    - Permission checks (optional: only contacts can DM, if desired)
"""
from datetime import datetime

from sqlalchemy import (
    String, DateTime, ForeignKey, UniqueConstraint, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base


class Contact(Base):
    __tablename__ = "contacts"

    # ── Constraints ──────────────────────────────────────────────────────
    __table_args__ = (
        # One contact entry per (owner, contact) pair — no duplicates
        UniqueConstraint(
            "owner_id", "contact_user_id",
            name="uq_contact"
        ),
    )

    # ── Primary key ──────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(primary_key=True)

    # ── Foreign keys ─────────────────────────────────────────────────────
    # owner_id: the user who added this contact (the "owner" of the contact list)
    # ON DELETE CASCADE: if the owner is deleted, delete their contact entries.
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # contact_user_id: the user being added as a contact
    # ON DELETE CASCADE: if the referenced user is deleted, delete this entry.
    # The owner can re-add someone later if needed.
    contact_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )

    # ── Contact metadata ─────────────────────────────────────────────────
    # nickname: optional local alias (e.g., "Bob (Work)", "Mom").
    # NULL means use the contact's display_name.
    nickname: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # ── Timestamps ───────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.now()
    )

    # ── Relationships ────────────────────────────────────────────────────
    # The user who owns this contact entry (who added the contact)
    owner: Mapped["User"] = relationship(
        "User",
        foreign_keys=[owner_id],
        back_populates="owned_contacts",
    )
    # The user being referenced as a contact
    contact_user: Mapped["User"] = relationship(
        "User",
        foreign_keys=[contact_user_id],
        back_populates="added_by_contacts",
    )

    def __repr__(self) -> str:
        return (
            f"<Contact(id={self.id}, owner_id={self.owner_id}, "
            f"contact_user_id={self.contact_user_id})>"
        )
