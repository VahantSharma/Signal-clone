"""
Enum definitions for the Signal clone database models.

These enums enforce type-safe categorical values at the database level,
preventing invalid status/conversation-type combinations via CHECK constraints.
Using Python Enum + SQLAlchemy's Enum type maps directly to SQLite VARCHAR
with validation at the ORM layer.
"""
import enum


class ConversationType(enum.Enum):
    """
    Distinguishes direct (1:1) from group conversations.

    Rationale: A single 'type' column avoids polymorphic table inheritance
    complexity. Direct conversations have no name/avatar; group conversations
    use them. This column drives UI rendering logic (show group header vs. 1:1
    header) and permission checks (only admins can add/remove members).
    """
    DIRECT = "direct"
    GROUP = "group"


class MemberRole(enum.Enum):
    """
    Role of a user within a conversation.

    Only relevant for group conversations. Direct conversations implicitly
    have two 'member' roles. The role determines permission to:
    - Add/remove members (admin only)
    - Change group name/avatar (admin only)
    - Mute notifications (any member)
    """
    ADMIN = "admin"
    MEMBER = "member"


class MessageStatusType(enum.Enum):
    """
    Delivery status for a message recipient.

    Transitions are monotonic (sent → delivered → read, never backward).
    The rank values (0, 1, 2) are enforced in the application layer via
    status_service.py — the database stores the string label.

    Per-recipient tracking allows:
    - 1:1: Show single check (sent), double gray (delivered), double blue (read)
    - Groups: Show aggregate like "Read by 3/4" or per-recipient detail
    """
    SENT = "sent"           # 0 - Message persisted, not yet pushed to recipient
    DELIVERED = "delivered"  # 1 - Recipient's client received the message
    READ = "read"           # 2 - Recipient viewed the message in the chat


# Rank mapping for monotonic status transitions.
# Used by status update logic to prevent regressions.
STATUS_RANKS = {
    MessageStatusType.SENT: 0,
    MessageStatusType.DELIVERED: 1,
    MessageStatusType.READ: 2,
}
