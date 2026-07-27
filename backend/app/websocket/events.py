"""
WebSocket event type definitions — the protocol contract.

Every event exchanged between client and server is a Pydantic model with a
`type` literal field. This enables:

1. Type-safe dispatch: incoming JSON is parsed into a typed model via
   discriminated union, not a raw dict with stringly-typed keys.
2. Validation: malformed events fail at the Pydantic layer before reaching
   handler code. No manual field checking needed.
3. Documentation: the event schema is self-documenting via the model fields.

Design notes:
  - ClientEvent is a discriminated union over the `type` field.
    Pydantic v2 routes to the correct model automatically.
  - Unknown event types fail validation → caller returns ErrorEvent.
  - Server events are plain dicts (not validated on send) because the server
    is the single source of truth for outbound formatting.
"""
from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, TypeAdapter, ValidationError


# ═══════════════════════════════════════════════════════════════════════════
# Client → Server Events
# ═══════════════════════════════════════════════════════════════════════════

class AuthEvent(BaseModel):
    """
    First message after WebSocket connection. Authenticates the connection.
    Must be the very first event sent by the client. Any other event type
    before auth is rejected.
    """
    type: Literal["auth"] = "auth"
    token: str


class MessageSendEvent(BaseModel):
    """
    Send a message to a conversation. The server persists the message,
    creates MessageStatus rows for recipients, and broadcasts to online members.
    """
    type: Literal["message:send"] = "message:send"
    conversation_id: int
    content: str
    client_temp_id: str  # Client-generated UUID for optimistic UI reconciliation


class TypingStartEvent(BaseModel):
    """
    Notify conversation members that this user started typing.
    Server broadcasts TypingUpdateEvent{is_typing: true} to other members.
    """
    type: Literal["typing:start"] = "typing:start"
    conversation_id: int


class TypingStopEvent(BaseModel):
    """
    Notify conversation members that this user stopped typing.
    Server broadcasts TypingUpdateEvent{is_typing: false} to other members.
    """
    type: Literal["typing:stop"] = "typing:stop"
    conversation_id: int


class MessageReadEvent(BaseModel):
    """
    Bulk mark messages as read in a conversation.
    Marks all messages with id <= up_to_message_id as read for this user.
    """
    type: Literal["message:read"] = "message:read"
    conversation_id: int
    up_to_message_id: int


class StatusUpdateBatchEvent(BaseModel):
    """
    Batch update delivery/read status for multiple messages.
    Used during reconnect resync to mark missed messages as delivered.
    """
    type: Literal["message:status_update:batch"] = "message:status_update:batch"
    message_ids: list[int]
    status: Literal["delivered", "read"]


# ── Client Event Union ───────────────────────────────────────────────────
# Discriminated union: Pydantic routes to the correct model via `type` field.
# Unknown types fail validation → caller returns ErrorEvent.
ClientEvent = Annotated[
    Union[
        AuthEvent,
        MessageSendEvent,
        TypingStartEvent,
        TypingStopEvent,
        MessageReadEvent,
        StatusUpdateBatchEvent,
    ],
    Field(discriminator="type"),
]

# TypeAdapter wraps the Annotated[Union[...]] type alias so we can call
# validate_python() on it. The bare type alias has no model_validate method.
_client_event_adapter = TypeAdapter(ClientEvent)


# ═══════════════════════════════════════════════════════════════════════════
# Server → Client Events
# ═══════════════════════════════════════════════════════════════════════════
# These are plain dicts sent by the server. The models below document the
# shape but are not used for validation on the send path — the server is
# the single source of truth for outbound formatting.

class AuthSuccessEvent(BaseModel):
    """Response to a successful AuthEvent. Confirms the authenticated user."""
    type: Literal["auth:success"] = "auth:success"
    user_id: int


class AuthFailedEvent(BaseModel):
    """Response to a failed AuthEvent. Includes reason for debugging."""
    type: Literal["auth:failed"] = "auth:failed"
    reason: str


class MessageNewEvent(BaseModel):
    """
    Broadcast when a new message is sent to a conversation.
    Includes the full message object and the client_temp_id for reconciliation.
    """
    type: Literal["message:new"] = "message:new"
    message: dict  # Full message object (id, sender_id, content, created_at, etc.)
    client_temp_id: str | None = None


class StatusUpdateBatchBroadcast(BaseModel):
    """
    Broadcast when message statuses change (delivered or read).
    Sent to the original sender(s) so they can update status ticks.
    """
    type: Literal["message:status_update:batch"] = "message:status_update:batch"
    message_ids: list[int]
    status: str  # "delivered" or "read"
    user_id: int  # The user whose status changed


class TypingUpdateEvent(BaseModel):
    """Broadcast when a user starts/stops typing in a conversation."""
    type: Literal["typing:update"] = "typing:update"
    conversation_id: int
    user_id: int
    is_typing: bool


class PresenceUpdateEvent(BaseModel):
    """Broadcast when a user comes online or goes offline."""
    type: Literal["presence:update"] = "presence:update"
    user_id: int
    is_online: bool
    last_seen_at: str | None = None  # ISO timestamp, null if currently online


class ConversationUpdatedEvent(BaseModel):
    """
    Broadcast to reorder the conversation list in real-time.
    Sent when a new message arrives in any of the user's conversations.
    """
    type: Literal["conversation:updated"] = "conversation:updated"
    conversation_id: int
    last_message: dict  # The latest message in the conversation
    updated_at: str  # ISO timestamp


class ErrorEvent(BaseModel):
    """
    Sent when an error occurs. Does not close the connection (unless the
    error is fatal, like auth failure, which is handled separately).
    """
    type: Literal["error"] = "error"
    message: str


# ═══════════════════════════════════════════════════════════════════════════
# Helper Functions
# ═══════════════════════════════════════════════════════════════════════════

def parse_client_event(data: dict) -> ClientEvent | None:
    """
    Parse incoming JSON into a typed ClientEvent.

    Returns the typed event on success, None on unknown/malformed type.
    The caller (handler) decides what to do with None — typically returns
    an ErrorEvent to the client.

    This is the single entry point for all incoming event parsing.
    Pydantic's discriminated union handles the routing automatically.
    """
    try:
        return _client_event_adapter.validate_python(data)
    except ValidationError:
        return None
