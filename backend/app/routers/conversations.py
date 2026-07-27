"""
Conversation and message REST API routes.

Routes:
  GET    /conversations                    — List user's conversations
  POST   /conversations                    — Create a new conversation
  GET    /conversations/{id}               — Get conversation detail + members
  GET    /conversations/{id}/messages      — Cursor-paginated message history
  POST   /conversations/{id}/members       — Add a member (admin only, group only)
  DELETE /conversations/{id}/members/{uid} — Remove a member (admin gate + self-removal)

Design notes:
  - All conversation-scoped routes use get_conversation_member to verify
    the current user is an active member (left_at IS NULL).
  - Direct conversation dedup: creating a DM with the same user returns
    the existing conversation instead of creating a duplicate.
  - Last admin protection: a lone admin cannot leave or be removed until
    a future phase adds a promote-member endpoint.
  - N+1 pattern: per-conversation queries for last_message, unread_count,
    and peer presence are separate queries. Acceptable at demo scale;
    production would batch with window functions.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user, get_conversation_member
from app.models import (
    User, Conversation, ConversationMember, Message, MessageStatus,
)
from app.models.enums import ConversationType, MemberRole, STATUS_RANKS
from app.schemas.conversation import (
    ConversationCreate,
    ConversationResponse,
    ConversationDetailResponse,
    ConversationMemberResponse,
    AddMemberRequest,
    MessagePreview,
    UserPreview,
)
from app.schemas.message import MessageResponse, MessageCursorResponse

router = APIRouter()


# ── GET /conversations ────────────────────────────────────────────────────

@router.get("/conversations", response_model=list[ConversationResponse])
async def list_conversations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    List conversations the current user is a member of.

    Returns conversations sorted by updated_at DESC (most recently active first).
    Each conversation includes last_message, unread_count, and (for direct
    conversations) peer_user info so the frontend can render the list without
    additional API calls.

    NOTE: Per-conversation queries for last_message, unread_count, and peer
    presence are executed as separate queries (N+1 pattern). This is acceptable
    at this project's demo data scale (tens of conversations). In production,
    these would be batched into a single query using window functions or
    subqueries. See README Assumptions section.
    """
    # Get user's active memberships
    members_result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.user_id == current_user.id,
            ConversationMember.left_at.is_(None),
        )
    )
    memberships = list(members_result.scalars().all())

    conversations = []
    for member in memberships:
        conv_id = member.conversation_id

        # Fetch conversation row
        conv_result = await db.execute(
            select(Conversation).where(Conversation.id == conv_id)
        )
        conv = conv_result.scalar_one()

        # ── Last message ──────────────────────────────────────────────
        last_msg_result = await db.execute(
            select(Message, User.display_name)
            .join(User, Message.sender_id == User.id, isouter=True)
            .where(
                Message.conversation_id == conv_id,
                Message.deleted_at.is_(None),
            )
            .order_by(Message.id.desc())
            .limit(1)
        )
        last_msg_row = last_msg_result.first()

        last_message = None
        if last_msg_row:
            msg, sender_name = last_msg_row
            last_message = MessagePreview(
                content=msg.content,
                sender_id=msg.sender_id,
                sender_name=sender_name or "Deleted User",
                created_at=msg.created_at,
            )

        # ── Unread count ──────────────────────────────────────────────
        # Messages where: id > last_read_message_id (or all if NULL),
        # sender is NOT the current user, and not soft-deleted.
        unread_conditions = [
            Message.conversation_id == conv_id,
            Message.sender_id != current_user.id,
            Message.deleted_at.is_(None),
        ]
        if member.last_read_message_id is not None:
            unread_conditions.append(Message.id > member.last_read_message_id)

        unread_result = await db.execute(
            select(func.count())
            .select_from(Message)
            .where(and_(*unread_conditions))
        )
        unread_count = unread_result.scalar() or 0

        # ── Peer user (direct conversations only) ─────────────────────
        peer_user = None
        if conv.type == ConversationType.DIRECT:
            peer_member_result = await db.execute(
                select(ConversationMember).where(
                    ConversationMember.conversation_id == conv_id,
                    ConversationMember.user_id != current_user.id,
                    ConversationMember.left_at.is_(None),
                )
            )
            peer_member = peer_member_result.scalar_one_or_none()
            if peer_member:
                peer_user_result = await db.execute(
                    select(User).where(User.id == peer_member.user_id)
                )
                peer_user_orm = peer_user_result.scalar_one_or_none()
                if peer_user_orm:
                    peer_user = UserPreview(
                        id=peer_user_orm.id,
                        username=peer_user_orm.username,
                        display_name=peer_user_orm.display_name,
                        avatar_url=peer_user_orm.avatar_url,
                        is_online=peer_user_orm.is_online,
                        last_seen_at=peer_user_orm.last_seen_at,
                    )

        conversations.append(ConversationResponse(
            id=conv.id,
            type=conv.type.value,
            name=conv.name,
            avatar_url=conv.avatar_url,
            created_by=conv.created_by,
            created_at=conv.created_at,
            updated_at=conv.updated_at,
            last_message=last_message,
            unread_count=unread_count,
            peer_user=peer_user,
        ))

    # Sort by updated_at descending (most recently active first)
    conversations.sort(key=lambda c: c.updated_at, reverse=True)
    return conversations


# ── POST /conversations ───────────────────────────────────────────────────

@router.post("/conversations", response_model=ConversationResponse, status_code=201)
async def create_conversation(
    body: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Create a new conversation.

    For direct conversations: if a DM already exists between the two users,
    returns the existing conversation instead of creating a duplicate.

    For group conversations: the creator is automatically added as admin.
    The name field is required for groups.
    """
    # ── Validation ────────────────────────────────────────────────────
    if body.type == "group" and not body.name:
        raise HTTPException(400, "Group conversations require a name")

    if body.type == "direct" and len(body.member_user_ids) != 1:
        raise HTTPException(400, "Direct conversations must have exactly 1 other member")

    if body.type == "group" and len(body.member_user_ids) < 1:
        raise HTTPException(400, "Group conversations must have at least 1 other member")

    # Check all target user IDs exist
    for uid in body.member_user_ids:
        user_result = await db.execute(select(User).where(User.id == uid))
        if user_result.scalar_one_or_none() is None:
            raise HTTPException(404, f"User {uid} not found")

    # ── Direct conversation dedup ─────────────────────────────────────
    if body.type == "direct":
        peer_id = body.member_user_ids[0]
        # Find existing direct conversation between current_user and peer
        my_memberships_result = await db.execute(
            select(ConversationMember)
            .join(Conversation, ConversationMember.conversation_id == Conversation.id)
            .where(
                Conversation.type == ConversationType.DIRECT,
                ConversationMember.user_id == current_user.id,
                ConversationMember.left_at.is_(None),
            )
        )
        for my_membership in my_memberships_result.scalars().all():
            other_member_result = await db.execute(
                select(ConversationMember).where(
                    ConversationMember.conversation_id == my_membership.conversation_id,
                    ConversationMember.user_id == peer_id,
                    ConversationMember.left_at.is_(None),
                )
            )
            if other_member_result.scalar_one_or_none() is not None:
                # Found existing direct conversation — return it
                conv_result = await db.execute(
                    select(Conversation).where(Conversation.id == my_membership.conversation_id)
                )
                existing_conv = conv_result.scalar_one()
                return JSONResponse(
                    content={
                        "id": existing_conv.id,
                        "type": existing_conv.type.value,
                        "name": existing_conv.name,
                        "avatar_url": existing_conv.avatar_url,
                        "created_by": existing_conv.created_by,
                        "created_at": existing_conv.created_at.isoformat(),
                        "updated_at": existing_conv.updated_at.isoformat(),
                        "last_message": None,
                        "unread_count": 0,
                        "peer_user": None,
                    },
                    status_code=200,
                )

    # ── Create conversation ───────────────────────────────────────────
    conv = Conversation(
        type=ConversationType(body.type),
        name=body.name,
        created_by=current_user.id,
    )
    db.add(conv)
    await db.flush()  # Get the generated ID

    # Add creator as admin
    creator_member = ConversationMember(
        conversation_id=conv.id,
        user_id=current_user.id,
        role=MemberRole.ADMIN,
    )
    db.add(creator_member)

    # Add other members
    for uid in body.member_user_ids:
        member = ConversationMember(
            conversation_id=conv.id,
            user_id=uid,
            role=MemberRole.MEMBER,
        )
        db.add(member)

    await db.commit()
    await db.refresh(conv)

    return ConversationResponse(
        id=conv.id,
        type=conv.type.value,
        name=conv.name,
        avatar_url=conv.avatar_url,
        created_by=conv.created_by,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        last_message=None,
        unread_count=0,
        peer_user=None,
    )


# ── GET /conversations/{id} ──────────────────────────────────────────────

@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationDetailResponse,
)
async def get_conversation(
    conversation_id: int,
    member: ConversationMember = Depends(get_conversation_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get conversation detail with full member list and online status."""
    conv_result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    conv = conv_result.scalar_one()

    # Get all active members with their user profiles
    members_result = await db.execute(
        select(ConversationMember, User)
        .join(User, ConversationMember.user_id == User.id)
        .where(
            ConversationMember.conversation_id == conv.id,
            ConversationMember.left_at.is_(None),
        )
    )
    member_rows = members_result.all()

    member_responses = []
    for cm, user in member_rows:
        member_responses.append(ConversationMemberResponse(
            user_id=user.id,
            username=user.username,
            display_name=user.display_name,
            avatar_url=user.avatar_url,
            role=cm.role.value,
            is_online=user.is_online,
            last_seen_at=user.last_seen_at,
            joined_at=cm.joined_at,
        ))

    return ConversationDetailResponse(
        id=conv.id,
        type=conv.type.value,
        name=conv.name,
        avatar_url=conv.avatar_url,
        created_by=conv.created_by,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        members=member_responses,
    )


# ── GET /conversations/{id}/messages ─────────────────────────────────────

@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=MessageCursorResponse,
)
async def get_messages(
    conversation_id: int,
    before_message_id: int | None = Query(
        None, description="Cursor: return messages with id < this value"
    ),
    limit: int = Query(30, ge=1, le=100, description="Max messages to return"),
    member: ConversationMember = Depends(get_conversation_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Get messages for a conversation (cursor-based pagination).

    Returns messages in DESC order (newest-first), matching the
    before_message_id cursor direction. The frontend is responsible
    for reversing the array for oldest-at-top display.

    Pagination:
      - First page: omit before_message_id
      - Next page: pass oldest_message_id from previous response as before_message_id
      - has_more indicates whether more pages exist
    """
    conditions = [
        Message.conversation_id == conversation_id,
        Message.deleted_at.is_(None),
    ]
    if before_message_id is not None:
        conditions.append(Message.id < before_message_id)

    # Fetch limit+1 to determine has_more.
    # Join User so we can populate sender_name in a single query.
    result = await db.execute(
        select(Message, User.display_name)
        .join(User, Message.sender_id == User.id, isouter=True)
        .where(and_(*conditions))
        .order_by(Message.id.desc())
        .limit(limit + 1)
    )
    rows = list(result.all())

    has_more = len(rows) > limit
    if has_more:
        rows = rows[:limit]

    # ── Status summary for sent messages ──────────────────────────────
    # For messages the current user sent, compute the worst-case delivery
    # status across all recipients using STATUS_RANKS.
    message_responses = []
    for msg, sender_name in rows:
        status_summary = None
        if msg.sender_id == current_user.id:
            status_result = await db.execute(
                select(MessageStatus.status)
                .where(MessageStatus.message_id == msg.id)
            )
            statuses = status_result.scalars().all()
            if statuses:
                worst_status = max(statuses, key=lambda s: STATUS_RANKS[s])
                status_summary = worst_status.value
            else:
                # No status rows yet — message created but not pushed to recipients
                status_summary = "sent"

        message_responses.append(MessageResponse(
            id=msg.id,
            conversation_id=msg.conversation_id,
            sender_id=msg.sender_id,
            sender_name=sender_name or None,
            content=msg.content,
            created_at=msg.created_at,
            client_temp_id=msg.client_temp_id,
            status_summary=status_summary,
        ))

    messages = [row[0] for row in rows]
    oldest_message_id = messages[0].id if messages else None

    return MessageCursorResponse(
        messages=message_responses,
        has_more=has_more,
        oldest_message_id=oldest_message_id,
    )


# ── POST /conversations/{id}/members ─────────────────────────────────────

@router.post(
    "/conversations/{conversation_id}/members",
    status_code=201,
)
async def add_member(
    conversation_id: int,
    body: AddMemberRequest,
    member: ConversationMember = Depends(get_conversation_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Add a member to a group conversation.

    Only admins can add members. The target user must exist.
    If the user was previously removed (left_at IS NOT NULL), their
    membership is reactivated instead of creating a duplicate.
    """
    # Must be group conversation
    conv_result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    conv = conv_result.scalar_one()
    if conv.type != ConversationType.GROUP:
        raise HTTPException(400, "Can only add members to group conversations")

    # Must be admin
    if member.role != MemberRole.ADMIN:
        raise HTTPException(403, "Only admins can add members")

    # Check target user exists
    target_result = await db.execute(select(User).where(User.id == body.user_id))
    if target_result.scalar_one_or_none() is None:
        raise HTTPException(404, f"User {body.user_id} not found")

    # Check membership status
    existing_result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == body.user_id,
        )
    )
    existing = existing_result.scalar_one_or_none()

    if existing and existing.left_at is None:
        raise HTTPException(409, "User is already a member")

    if existing and existing.left_at is not None:
        # Reactivate previously removed member
        existing.left_at = None
        existing.role = MemberRole.MEMBER
    else:
        new_member = ConversationMember(
            conversation_id=conversation_id,
            user_id=body.user_id,
            role=MemberRole.MEMBER,
        )
        db.add(new_member)

    await db.commit()
    return {"message": "Member added"}


# ── DELETE /conversations/{id}/members/{user_id} ─────────────────────────

@router.delete("/conversations/{conversation_id}/members/{user_id}")
async def remove_member(
    conversation_id: int,
    user_id: int,
    member: ConversationMember = Depends(get_conversation_member),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Remove a member from a conversation (soft-remove via left_at).

    Rules:
      - Self-removal: any member can leave (sets left_at).
      - Removal by admin: admin can remove other members.
      - Last admin protection: if the target is the only active admin,
        removal is blocked. Promoting another member is not yet implemented.
    """
    # Get target member
    target_result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
            ConversationMember.left_at.is_(None),
        )
    )
    target_member = target_result.scalar_one_or_none()
    if target_member is None:
        raise HTTPException(404, "User is not an active member of this conversation")

    # Self-removal: any member can leave
    is_self = user_id == current_user.id

    # Removal by admin: admin can remove other members
    if not is_self and member.role != MemberRole.ADMIN:
        raise HTTPException(403, "Only admins can remove other members")

    # ── Last admin protection ─────────────────────────────────────────
    # Before allowing removal, check if the target is the last active admin.
    # If so, block the removal — there must always be at least one admin.
    # NOTE: Promoting a member to admin is not yet implemented. A lone admin
    # cannot leave or be removed until a future phase adds a promote-member endpoint.
    if target_member.role == MemberRole.ADMIN:
        admin_count_result = await db.execute(
            select(func.count())
            .select_from(ConversationMember)
            .where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.role == MemberRole.ADMIN,
                ConversationMember.left_at.is_(None),
            )
        )
        active_admin_count = admin_count_result.scalar()
        if active_admin_count == 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot remove the last admin — promote another member first",
            )

    # ── Soft-remove ───────────────────────────────────────────────────
    target_member.left_at = datetime.now(timezone.utc)
    await db.commit()

    return {"message": "Member removed"}
