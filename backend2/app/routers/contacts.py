"""
Contact management REST API routes.

Routes:
  GET    /contacts       — List the current user's contacts
  POST   /contacts       — Add a contact
  DELETE /contacts/{id}  — Remove a contact

Design notes:
  - Contacts are a directed relationship: Alice can add Bob without Bob adding Alice.
  - The unique constraint on (owner_id, contact_user_id) prevents duplicates.
  - Nickname is an optional local alias for the contact.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User, Contact

router = APIRouter()


# ── Request Schemas ───────────────────────────────────────────────────────

class ContactCreate(BaseModel):
    """Body for POST /contacts."""
    contact_user_id: int
    nickname: str | None = Field(None, max_length=100)


# ── GET /contacts ─────────────────────────────────────────────────────────

@router.get("/contacts")
async def list_contacts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    List the current user's contacts with their profile info.

    Returns contacts sorted by creation time (oldest first).
    Each contact includes the referenced user's profile data.
    """
    result = await db.execute(
        select(Contact, User)
        .join(User, Contact.contact_user_id == User.id)
        .where(Contact.owner_id == current_user.id)
        .order_by(Contact.created_at.asc())
    )
    rows = result.all()

    return [
        {
            "id": contact.id,
            "contact_user_id": contact.contact_user_id,
            "username": user.username,
            "display_name": user.display_name,
            "avatar_url": user.avatar_url,
            "nickname": contact.nickname,
            "created_at": contact.created_at,
        }
        for contact, user in rows
    ]


# ── POST /contacts ────────────────────────────────────────────────────────

@router.post("/contacts", status_code=201)
async def add_contact(
    body: ContactCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Add a user to your contacts.

    Validates that the target user exists and you're not adding yourself.
    Returns 409 if the contact already exists (unique constraint).
    """
    # Can't add yourself
    if body.contact_user_id == current_user.id:
        raise HTTPException(400, "Cannot add yourself as a contact")

    # Check target user exists
    user_result = await db.execute(
        select(User).where(User.id == body.contact_user_id)
    )
    if user_result.scalar_one_or_none() is None:
        raise HTTPException(404, f"User {body.contact_user_id} not found")

    # Check for duplicate
    existing_result = await db.execute(
        select(Contact).where(
            Contact.owner_id == current_user.id,
            Contact.contact_user_id == body.contact_user_id,
        )
    )
    if existing_result.scalar_one_or_none() is not None:
        raise HTTPException(409, "Contact already exists")

    contact = Contact(
        owner_id=current_user.id,
        contact_user_id=body.contact_user_id,
        nickname=body.nickname,
    )
    db.add(contact)
    await db.commit()
    await db.refresh(contact)

    return {
        "id": contact.id,
        "contact_user_id": contact.contact_user_id,
        "nickname": contact.nickname,
        "created_at": contact.created_at,
    }


# ── DELETE /contacts/{id} ────────────────────────────────────────────────

@router.delete("/contacts/{contact_id}", status_code=204)
async def remove_contact(
    contact_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Remove a contact from your contact list.

    Returns 204 on success. Verifies the contact belongs to the current user.
    """
    result = await db.execute(
        select(Contact).where(
            Contact.id == contact_id,
            Contact.owner_id == current_user.id,
        )
    )
    contact = result.scalar_one_or_none()
    if contact is None:
        raise HTTPException(404, "Contact not found")

    await db.delete(contact)
    await db.commit()

    return None
