"""
WebSocket handler — single /ws endpoint with auth gate and event dispatch.

This is the entry point for all WebSocket connections. It implements:

1. Auth gate: Connection is accepted in unauthenticated state. The first
   message MUST be a valid AuthEvent. Any other event type is rejected.

2. Event dispatch: After authentication, incoming events are parsed via
   the discriminated union and routed to handler functions. Unknown types
   return an ErrorEvent without closing the connection.

3. Handler implementations:
   - message:send: Persist message, create status rows, broadcast to members
   - typing:start/stop: Broadcast ephemeral typing indicators
   - message:read: Bulk mark messages as read, broadcast read receipts
   - message:status_update:batch: Update statuses with monotonic guard

Security notes:
  - Token is never in the URL (prevents log leakage)
  - Auth state is per-WebSocket (multi-tab safe)
  - Unknown events are gracefully rejected (no crash, no disconnect)
  - All handlers verify membership before processing
"""
from datetime import datetime, timezone
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import SessionLocal
from app.models import (
    User, Conversation, ConversationMember, Message, MessageStatus,
)
from app.models.enums import MessageStatusType, STATUS_RANKS
from app.services.auth_service import decode_access_token
from app.websocket.connection_manager import manager
from app.websocket.events import (
    AuthEvent,
    ErrorEvent,
    MessageNewEvent,
    MessageReadEvent,
    MessageSendEvent,
    StatusUpdateBatchEvent,
    TypingStartEvent,
    TypingStopEvent,
    parse_client_event,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ═══════════════════════════════════════════════════════════════════════════
# Helper Functions
# ═══════════════════════════════════════════════════════════════════════════

async def _get_conversation_member_ids(
    conversation_id: int, db: AsyncSession
) -> set[int]:
    """Get active member user IDs for a conversation (left_at IS NULL)."""
    result = await db.execute(
        select(ConversationMember.user_id).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.left_at.is_(None),
        )
    )
    return set(result.scalars().all())


async def _get_online_conversation_members(
    conversation_id: int, db: AsyncSession
) -> set[int]:
    """Get online user IDs for a conversation (intersection of members and connected)."""
    member_ids = await _get_conversation_member_ids(conversation_id, db)
    return member_ids & set(manager._connections.keys())


# ═══════════════════════════════════════════════════════════════════════════
# WebSocket Endpoint
# ═══════════════════════════════════════════════════════════════════════════

@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    """
    Single WebSocket endpoint for all real-time communication.

    Flow:
      1. Accept connection → unauthenticated state
      2. Wait for first message → must be AuthEvent
      3. Verify JWT → authenticate connection
      4. Enter dispatch loop → route events to handlers
      5. On disconnect → grace period → mark offline
    """
    await ws.accept()
    manager.connect(ws)

    try:
        # ── Auth Gate ────────────────────────────────────────────────
        raw = await ws.receive_json()
        event = parse_client_event(raw)

        if not isinstance(event, AuthEvent):
            await ws.send_json({
                "type": "error",
                "message": "First message must be an auth event"
            })
            await ws.close()
            return

        user_id = decode_access_token(event.token)
        if user_id is None:
            await ws.send_json({
                "type": "auth:failed",
                "reason": "Invalid or missing token"
            })
            await ws.close()
            return

        manager.authenticate(ws, user_id)
        await ws.send_json({
            "type": "auth:success",
            "user_id": user_id,
        })

        # Broadcast presence: user is now online
        try:
            await manager._broadcast_presence(user_id, is_online=True)
        except Exception:
            logger.exception("Failed to broadcast presence for user_id=%s", user_id)

        # ── Event Dispatch Loop ──────────────────────────────────────
        while True:
            raw = await ws.receive_json()
            event = parse_client_event(raw)

            if event is None:
                await ws.send_json({
                    "type": "error",
                    "message": "Unknown or malformed event type"
                })
                continue

            response = await _dispatch_event(event, user_id)
            if response is not None:
                await ws.send_json(response)

    except WebSocketDisconnect:
        manager.disconnect(ws)
    except Exception:
        logger.exception("WebSocket error for user_id=%s", manager._ws_to_user.get(ws, '?'))
        manager.disconnect(ws)
        try:
            await ws.close()
        except Exception:
            pass


# ═══════════════════════════════════════════════════════════════════════════
# Event Dispatch
# ═══════════════════════════════════════════════════════════════════════════

async def _dispatch_event(event, user_id: int) -> dict | None:
    """
    Route a parsed event to the appropriate handler function.

    Returns a response dict to send back to the client, or None if no
    response is needed (e.g., typing events are broadcast-only).
    """
    if isinstance(event, MessageSendEvent):
        return await handle_message_send(event, user_id)
    elif isinstance(event, TypingStartEvent):
        return await handle_typing_start(event, user_id)
    elif isinstance(event, TypingStopEvent):
        return await handle_typing_stop(event, user_id)
    elif isinstance(event, MessageReadEvent):
        return await handle_message_read(event, user_id)
    elif isinstance(event, StatusUpdateBatchEvent):
        return await handle_status_update_batch(event, user_id)
    else:
        return {"type": "error", "message": "Unexpected event type"}


# ═══════════════════════════════════════════════════════════════════════════
# Handler: message:send
# ═══════════════════════════════════════════════════════════════════════════

async def handle_message_send(event: MessageSendEvent, user_id: int) -> dict | None:
    """
    Handle message:send event.

    1. Verify sender is an active member of the conversation
    2. Persist the Message row
    3. Create MessageStatus rows for each recipient (status=SENT)
    4. Broadcast message:new to all online conversation members
    5. Broadcast conversation:updated for list reordering
    """
    async with SessionLocal() as db:
        # Verify membership
        member_ids = await _get_conversation_member_ids(event.conversation_id, db)
        if user_id not in member_ids:
            return {"type": "error", "message": "Not a member of this conversation"}

        # Persist message
        msg = Message(
            conversation_id=event.conversation_id,
            sender_id=user_id,
            content=event.content,
            client_temp_id=event.client_temp_id,
        )
        db.add(msg)
        await db.flush()

        # Create MessageStatus rows for recipients (all members except sender)
        recipient_ids = member_ids - {user_id}
        for rid in recipient_ids:
            status_row = MessageStatus(
                message_id=msg.id,
                user_id=rid,
                status=MessageStatusType.SENT,
            )
            db.add(status_row)

        await db.commit()
        await db.refresh(msg)

        # Get sender name for broadcast
        sender_result = await db.execute(
            select(User.display_name).where(User.id == user_id)
        )
        sender_name = sender_result.scalar_one() or "Unknown"

    # Build message payload
    message_dict = {
        "id": msg.id,
        "conversation_id": msg.conversation_id,
        "sender_id": msg.sender_id,
        "sender_name": sender_name,
        "content": msg.content,
        "created_at": msg.created_at.isoformat(),
        "client_temp_id": msg.client_temp_id,
    }

    # Broadcast message:new to all online conversation members
    async with SessionLocal() as db:
        online_members = await _get_online_conversation_members(event.conversation_id, db)

    for uid in online_members:
        await manager.send_to_user(uid, {
            "type": "message:new",
            "message": message_dict,
            "client_temp_id": msg.client_temp_id,
        })

    # Broadcast conversation:updated for list reordering
    for uid in online_members:
        await manager.send_to_user(uid, {
            "type": "conversation:updated",
            "conversation_id": msg.conversation_id,
            "last_message": message_dict,
            "updated_at": msg.created_at.isoformat(),
        })

    return None


# ═══════════════════════════════════════════════════════════════════════════
# Handler: typing:start / typing:stop
# ═══════════════════════════════════════════════════════════════════════════

async def handle_typing_start(event: TypingStartEvent, user_id: int) -> dict | None:
    """
    Handle typing:start event.

    Broadcasts TypingUpdateEvent{is_typing: true} to OTHER online
    conversation members. Ephemeral — no DB persistence.
    """
    async with SessionLocal() as db:
        member_ids = await _get_conversation_member_ids(event.conversation_id, db)
        if user_id not in member_ids:
            return {"type": "error", "message": "Not a member of this conversation"}

        online_members = await _get_online_conversation_members(event.conversation_id, db)

    other_members = online_members - {user_id}
    for uid in other_members:
        await manager.send_to_user(uid, {
            "type": "typing:update",
            "conversation_id": event.conversation_id,
            "user_id": user_id,
            "is_typing": True,
        })

    return None


async def handle_typing_stop(event: TypingStopEvent, user_id: int) -> dict | None:
    """
    Handle typing:stop event.

    Broadcasts TypingUpdateEvent{is_typing: false} to OTHER online
    conversation members. Ephemeral — no DB persistence.
    """
    async with SessionLocal() as db:
        member_ids = await _get_conversation_member_ids(event.conversation_id, db)
        if user_id not in member_ids:
            return {"type": "error", "message": "Not a member of this conversation"}

        online_members = await _get_online_conversation_members(event.conversation_id, db)

    other_members = online_members - {user_id}
    for uid in other_members:
        await manager.send_to_user(uid, {
            "type": "typing:update",
            "conversation_id": event.conversation_id,
            "user_id": user_id,
            "is_typing": False,
        })

    return None


# ═══════════════════════════════════════════════════════════════════════════
# Handler: message:read
# ═══════════════════════════════════════════════════════════════════════════

async def handle_message_read(event: MessageReadEvent, user_id: int) -> dict | None:
    """
    Handle message:read event.

    Bulk marks messages as read for this user in the conversation.
    1. Update ConversationMember.last_read_message_id
    2. Update MessageStatus rows to READ (only where status != READ)
    3. Send ONE message:status_update:batch per affected sender

    IMPORTANT: MessageStatus query is scoped by conversation_id via
    Message.conversation_id == event.conversation_id. Message.id is
    globally auto-incrementing, so an unscoped query would incorrectly
    mark messages in OTHER conversations as read.
    """
    async with SessionLocal() as db:
        # Verify membership
        member_ids = await _get_conversation_member_ids(event.conversation_id, db)
        if user_id not in member_ids:
            return {"type": "error", "message": "Not a member of this conversation"}

        # Update last_read_message_id (high-water mark)
        member_result = await db.execute(
            select(ConversationMember).where(
                ConversationMember.conversation_id == event.conversation_id,
                ConversationMember.user_id == user_id,
            )
        )
        member = member_result.scalar_one()

        if member.last_read_message_id is None or event.up_to_message_id > member.last_read_message_id:
            member.last_read_message_id = event.up_to_message_id

        # Find MessageStatus rows to update:
        # - message_id <= up_to_message_id
        # - conversation is event.conversation_id (via Message join)
        # - user_id = reader
        # - status != READ (only upgrade, never regress)
        status_result = await db.execute(
            select(MessageStatus, Message.sender_id)
            .join(Message, MessageStatus.message_id == Message.id)
            .where(
                Message.conversation_id == event.conversation_id,
                MessageStatus.message_id <= event.up_to_message_id,
                MessageStatus.user_id == user_id,
                MessageStatus.status != MessageStatusType.READ,
            )
        )
        rows = status_result.all()

        if not rows:
            await db.commit()
            return None

        # Update all matching rows to READ
        affected_by_sender: dict[int, list[int]] = {}  # sender_id → [message_ids]
        for status_row, sender_id in rows:
            status_row.status = MessageStatusType.READ
            if sender_id is not None:
                affected_by_sender.setdefault(sender_id, []).append(status_row.message_id)

        await db.commit()

    # Send ONE message:status_update:batch per affected sender
    for sender_id, message_ids in affected_by_sender.items():
        await manager.send_to_user(sender_id, {
            "type": "message:status_update:batch",
            "message_ids": message_ids,
            "status": "read",
            "user_id": user_id,
        })

    return None


# ═══════════════════════════════════════════════════════════════════════════
# Handler: message:status_update:batch
# ═══════════════════════════════════════════════════════════════════════════

async def handle_status_update_batch(
    event: StatusUpdateBatchEvent, user_id: int
) -> dict | None:
    """
    Handle message:status_update:batch event.

    Batch update delivery/read status for multiple messages.
    Used during reconnect resync to mark missed messages as delivered.
    Monotonic guard: status can only upgrade (sent→delivered→read), never regress.

    Sends ONE message:status_update:batch per affected sender.
    """
    if not event.message_ids:
        return None

    new_status = MessageStatusType(event.status)
    new_rank = STATUS_RANKS[new_status]

    async with SessionLocal() as db:
        # Verify membership (check first message's conversation)
        first_msg_result = await db.execute(
            select(Message.conversation_id).where(Message.id == event.message_ids[0])
        )
        conv_id = first_msg_result.scalar_one()
        if conv_id is None:
            return {"type": "error", "message": "Message not found"}

        member_ids = await _get_conversation_member_ids(conv_id, db)
        if user_id not in member_ids:
            return {"type": "error", "message": "Not a member of this conversation"}

        # Query MessageStatus rows for these messages where user_id = reader
        # and current status rank < new rank (monotonic guard)
        status_result = await db.execute(
            select(MessageStatus, Message.sender_id)
            .join(Message, MessageStatus.message_id == Message.id)
            .where(
                MessageStatus.message_id.in_(event.message_ids),
                MessageStatus.user_id == user_id,
            )
        )
        rows = status_result.all()

        affected_by_sender: dict[int, list[int]] = {}
        for status_row, sender_id in rows:
            current_rank = STATUS_RANKS[status_row.status]
            if current_rank < new_rank:
                status_row.status = new_status
                if sender_id is not None:
                    affected_by_sender.setdefault(sender_id, []).append(status_row.message_id)

        await db.commit()

    # Send ONE message:status_update:batch per affected sender
    for sender_id, message_ids in affected_by_sender.items():
        await manager.send_to_user(sender_id, {
            "type": "message:status_update:batch",
            "message_ids": message_ids,
            "status": event.status,
            "user_id": user_id,
        })

    return None
