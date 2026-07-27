"""
Pydantic schemas for message request/response bodies.

These define the JSON contract for the message REST API.
They are NOT ORM models — they control what the client sends and receives,
separate from the database schema.

Design notes:
  - MessageCursorResponse uses cursor-based pagination with has_more
    and oldest_message_id for the next-page cursor.
  - status_summary is only included for messages sent by the current user,
    showing the worst-case delivery status across all recipients.
"""
from datetime import datetime

from pydantic import BaseModel


class MessageResponse(BaseModel):
    """
    A single message in a conversation.

    For messages sent by the current user, status_summary shows the
    worst-case delivery status (sent/delivered/read) across all recipients.
    For messages sent by others, status_summary is None.

    sender_name is populated from the sender's display_name at query time so
    the frontend can render group-message author labels without an extra lookup.
    """
    id: int
    conversation_id: int
    sender_id: int | None = None
    sender_name: str | None = None
    content: str
    created_at: datetime
    client_temp_id: str | None = None
    status_summary: str | None = None

    model_config = {"from_attributes": True}


class MessageCursorResponse(BaseModel):
    """
    Paginated message list using cursor-based pagination.

    Messages are returned in DESC order (newest-first), matching the
    before_message_id cursor direction. The frontend is responsible
    for reversing the array for oldest-at-top display.

    has_more indicates whether more pages exist.
    oldest_message_id is the cursor for the next page (pass as before_message_id).
    """
    messages: list[MessageResponse]
    has_more: bool
    oldest_message_id: int | None = None
