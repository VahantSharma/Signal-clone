"""
Models package — re-exports all ORM models for create_all() table registration.

Usage:
    from app.models import Base, User, Conversation, ...

    # Create all tables (SQLAlchemy async)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

This __init__.py ensures that when you import this package, all model classes
are registered with Base.metadata. Without these imports, SQLAlchemy won't know
about the tables and create_all() will create nothing.
"""
from .base import Base
from .enums import ConversationType, MemberRole, MessageStatusType, STATUS_RANKS
from .user import User
from .conversation import Conversation
from .conversation_member import ConversationMember
from .message import Message
from .message_status import MessageStatus
from .contact import Contact

# Re-export everything for convenient imports elsewhere in the app.
# Usage: from app.models import User, Message, Base
__all__ = [
    # Base
    "Base",
    # Enums
    "ConversationType",
    "MemberRole",
    "MessageStatusType",
    "STATUS_RANKS",
    # Models
    "User",
    "Conversation",
    "ConversationMember",
    "Message",
    "MessageStatus",
    "Contact",
]
