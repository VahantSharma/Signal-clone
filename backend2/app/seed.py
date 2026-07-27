"""
Seed script for populating the database with realistic sample data.

Called on startup by main.py only when the users table is empty.

Seeds:
  - 8 users with realistic profiles, varied online/offline state
  - 4 direct conversations (15-25 messages each)
  - 2 group conversations (20-25 messages each)
  - Varied MessageStatus (SENT, DELIVERED, READ) per recipient
  - Consistent last_read_message_id matching MessageStatus
  - Partial contact graph for users 1-3

Design notes:
  - Uses random.seed(42) for reproducible, deterministic seeding.
  - Entire seed runs in a single DB transaction — any failure rolls back
    completely, preventing partial-seed states.
  - Message counts are asserted before insertion to catch transcription errors.
  - Status zones are computed per-recipient using their own last_read_message_id.
  - Messages within each conversation are sorted by created_at before insertion,
    so message ID order strictly matches chronological order (required for
    cursor pagination correctness).
"""
import random
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.database import SessionLocal
from app.config import get_settings
from app.models import (
    User, Conversation, ConversationMember, Message, MessageStatus, Contact,
)
from app.models.enums import ConversationType, MemberRole, MessageStatusType

logger = logging.getLogger(__name__)


# ═══════════════════════════════════════════════════════════════════════════
# User Data
# ═══════════════════════════════════════════════════════════════════════════

USERS = [
    {"phone": "1234",         "username": "alice",   "display_name": "Alice Smith",    "status": "Available",          "online": True,  "offline_hours": 0},
    {"phone": "2345",         "username": "bob",     "display_name": "Bob Jones",      "status": "At the gym",         "online": False, "offline_hours": 2},
    {"phone": "+15551234569", "username": "carol",   "display_name": "Carol White",    "status": "Working remotely",   "online": True,  "offline_hours": 0},
    {"phone": "+15551234570", "username": "dave",    "display_name": "Dave Wilson",    "status": "In a meeting",       "online": False, "offline_hours": 0.5},
    {"phone": "+15551234571", "username": "eve",     "display_name": "Eve Davis",      "status": "On a walk",          "online": True,  "offline_hours": 0},
    {"phone": "+15551234572", "username": "frank",   "display_name": "Frank Miller",   "status": "Head down, coding",  "online": False, "offline_hours": 72},
    {"phone": "+15551234573", "username": "grace",   "display_name": "Grace Lee",      "status": "Out for lunch",      "online": False, "offline_hours": 24},
    {"phone": "+15551234574", "username": "hank",    "display_name": "Hank Brown",     "status": "Be back soon",       "online": False, "offline_hours": 5},
]



# ═══════════════════════════════════════════════════════════════════════════
# Conversation Message Content
# ═══════════════════════════════════════════════════════════════════════════
# Each conversation is a list of (sender_index, content) tuples.
# sender_index is 0-based into the USERS list.

DM1_ALICE_BOB = [  # 20 messages — Weekend hiking trip
    (0, "Hey Bob! Are you free this weekend?"),
    (1, "Yeah I think so, what's up?"),
    (0, "Was thinking we could check out that new hiking trail up at Eagle Rock"),
    (1, "Oh nice, I've been wanting to try that one. How long is the drive?"),
    (0, "About 45 minutes from downtown. I looked it up yesterday"),
    (1, "That's not bad at all. Should we bring lunch?"),
    (0, "Definitely. I can pack sandwiches if you bring drinks"),
    (1, "Deal. I'll grab some sparkling water and maybe some chips"),
    (0, "Perfect. What time should we meet?"),
    (1, "How about 8am? Beat the crowds and the heat"),
    (0, "8 works for me. I'll pick you up"),
    (1, "Sounds good! Should we invite anyone else?"),
    (0, "Maybe Carol? She mentioned wanting to get out more"),
    (1, "Sure, the more the merrier. I'll bring extra water just in case"),
    (0, "Great, I'll text her now"),
    (1, "Cool. Weather looks good for Saturday too"),
    (0, "Yeah sunny with a high of 72. Perfect hiking weather"),
    (1, "Can't wait. It's been too long since I got out of the city"),
    (0, "Same here. See you Saturday morning!"),
    (1, "👍 See you then!"),
]

DM2_ALICE_CAROL = [  # 18 messages — Work project
    (2, "Hey Alice, do you have a minute to talk about the Q3 report?"),
    (0, "Sure, what's on your mind?"),
    (2, "I'm stuck on the data visualization section. The charts aren't rendering properly"),
    (0, "Are you using the new Chart.js library or the old one?"),
    (2, "The new one. I followed the docs but something's off"),
    (0, "Send me a screenshot and I'll take a look"),
    (2, "Here's what I'm getting — the bars are overlapping weirdly"),
    (0, "Ah I see the issue. You need to wrap the dataset in an array, not pass it directly"),
    (2, "That was it! Thanks, I've been staring at this for an hour"),
    (0, "Happens to the best of us. The new API is a bit confusing at first"),
    (2, "No kidding. Also, when is the deadline for the executive summary?"),
    (0, "Friday end of day. I'm almost done with mine"),
    (2, "Cool, I should be ready by Thursday. Want to review each other's?"),
    (0, "Good idea. Let me know when yours is ready"),
    (2, "Will do. Thanks again for the Chart.js fix"),
    (0, "Anytime! Let me know if you hit anything else"),
    (2, "Actually one more thing — do we have the latest dataset?"),
    (0, "Check the shared drive, I uploaded it this morning"),
]

DM3_CAROL_DAVE = [  # 15 messages — Social plans
    (3, "Hey Carol! Long time no see"),
    (2, "I know! How have you been?"),
    (3, "Pretty good, just been busy with work. You?"),
    (2, "Same here. We should catch up properly sometime"),
    (3, "Totally. Want to grab coffee this week?"),
    (2, "How about Thursday afternoon? I'm free after 3"),
    (3, "Thursday works. The usual place?"),
    (2, "Actually, have you tried that new cafe on Main Street?"),
    (3, "No, but I've heard good things. Let's try it"),
    (2, "Great! I'll send you the address"),
    (3, "Looking forward to it"),
    (2, "Me too! It's been way too long"),
    (3, "For real. See you Thursday!"),
    (2, "See you! 😊"),
    (3, "Hey running 10 min late, be there soon"),
]

DM4_EVE_FRANK = [  # 25 messages — Tech discussion
    (5, "Frank, have you looked at the new React Server Components docs?"),
    (4, "Yeah, been reading through them all morning"),
    (5, "What do you think? Worth migrating?"),
    (4, "For our use case, definitely. The bundle size reduction alone is huge"),
    (5, "That's what I was thinking. But the migration path looks painful"),
    (4, "It's not as bad as it seems. You can adopt incrementally"),
    (5, "How so?"),
    (4, "Start with the leaf components, work your way up. The docs have a good guide"),
    (5, "OK that's reassuring. What about the data fetching changes?"),
    (4, "That's the biggest shift. No more useEffect for data loading"),
    (5, "Really? How do you fetch data then?"),
    (4, "Directly in the component. The server handles it before rendering"),
    (5, "That actually simplifies a lot of our code"),
    (4, "Exactly. Think about all those loading states we manually manage"),
    (5, "True. When should we start?"),
    (4, "I'd say next sprint. I can set up the boilerplate this week"),
    (5, "Perfect. I'll create the Jira tickets"),
    (4, "Also, we should probably upgrade TypeScript first"),
    (5, "Good call. What version are we on?"),
    (4, "4.9. We need at least 5.1 for the new decorators"),
    (5, "I'll add that to the tickets too"),
    (4, "One more thing — we need to convince the team"),
    (5, "I'll handle the presentation. Got any data on performance gains?"),
    (4, "I'll pull some benchmarks from the RFC"),
    (5, "Awesome. Let's sync Monday morning"),
]

GROUP1_PROJECT_ALPHA = [  # 25 messages — Sprint planning
    (0, "Sprint planning time! Let's go through the backlog"),
    (1, "I've triaged the tickets. We have 3 critical items"),
    (2, "Which ones are blocking the release?"),
    (1, "The auth bug, the payment timeout, and the search index issue"),
    (0, "Let's start with the auth bug. Dave, can you take that?"),
    (3, "Already on it. I found the root cause yesterday"),
    (4, "Nice! What was it?"),
    (3, "Token refresh was racing with the logout handler"),
    (0, "Classic. How long to fix?"),
    (3, "Half a day tops. Already have a PR in draft"),
    (1, "Great. Payment timeout — that's more complex"),
    (2, "I can look at it. Is it the Stripe webhook or the frontend?"),
    (1, "Frontend. The timeout handler isn't retrying properly"),
    (2, "Got it. I'll pair with eve on the retry logic"),
    (4, "Works for me. When do we need it by?"),
    (0, "Wednesday ideally. Client demo Thursday"),
    (2, "Tight but doable"),
    (0, "Search index — frank was looking at that"),
    (1, "Yeah, he found a config issue. Should be a quick fix"),
    (0, "Perfect. Let's do a mid-week check-in Wednesday at 10"),
    (1, "I'll set up the meeting"),
    (2, "Also, the design review is pushed to Friday"),
    (4, "Good, that gives me more time on the component library"),
    (0, "Anything else blocking anyone?"),
    (3, "Nope, I'm good"),
]

GROUP2_DESIGN_TEAM = [  # 20 messages — UI review
    (2, "Team, I've uploaded the new design tokens to Figma"),
    (5, "Nice! The color palette looks much better"),
    (6, "Love the updated spacing system. More consistent now"),
    (7, "Quick question — are we keeping the old border radius values?"),
    (2, "No, we're standardizing on 8px and 12px only"),
    (5, "That simplifies things. Fewer values to remember"),
    (6, "What about the dark mode tokens?"),
    (2, "Those are next. I'll have them ready by end of week"),
    (7, "Should we update the Storybook docs too?"),
    (2, "Yes, definitely. Grace, can you handle that?"),
    (6, "Sure, I'll start tomorrow"),
    (5, "I noticed the button variants aren't in the token file yet"),
    (2, "Good catch. I'll add those today"),
    (7, "Also, the typography scale — are we using the modular scale?"),
    (2, "Yes, 1.25 ratio. It's documented in the Notion page"),
    (5, "I'll update the CSS variables to match"),
    (6, "Should we deprecate the old tokens?"),
    (2, "Not yet. Keep both until all components are migrated"),
    (7, "Makes sense. How many components are left?"),
    (2, "About 12. We're 60% done"),
]


# ═══════════════════════════════════════════════════════════════════════════
# Timestamp Generation
# ═══════════════════════════════════════════════════════════════════════════

def _generate_timestamps(count: int, spread_days: int, now: datetime) -> list[datetime]:
    """
    Generate `count` strictly increasing timestamps ending at `now`.

    Message 0 gets the oldest timestamp, message N-1 gets the newest.
    Only the GAP between consecutive messages is randomized (5-60 minutes),
    preserving the narrative/dialogue order. No sort step needed — timestamps
    are already in insertion order matching the authored message list.
    """
    timestamps = []
    current = now - timedelta(days=spread_days)
    for _ in range(count):
        gap_minutes = random.randint(5, 60)
        current += timedelta(minutes=gap_minutes)
        timestamps.append(current)
    return timestamps


# ═══════════════════════════════════════════════════════════════════════════
# Seed Helper
# ═══════════════════════════════════════════════════════════════════════════

async def _seed_conversation(
    db: AsyncSession,
    conv_type: ConversationType,
    name: str | None,
    creator_idx: int,
    member_specs: list[tuple[int, MemberRole]],
    message_data: list[tuple[int, str]],
    spread_days: int,
    last_read_map: dict[int, int],
    now: datetime,
    users: list[User],
) -> tuple[Conversation, list[Message]]:
    """
    Create a conversation, its members, messages, and per-recipient statuses.

    Args:
        db: Async database session
        conv_type: DIRECT or GROUP
        name: Group name (None for DMs)
        creator_idx: Index into users list for conversation creator
        member_specs: List of (user_index, role) for all members
        message_data: List of (sender_index, content) tuples
        spread_days: How many days back to spread messages
        last_read_map: user_index → position (0-based) in message list that
                       they have read up to. Messages at or below this position
                       are READ; above are DELIVERED or SENT.
        now: Current UTC timestamp
        users: List of User ORM objects

    Returns:
        (conversation, list_of_messages_in_id_order)
    """
    # Create conversation
    conv = Conversation(
        type=conv_type,
        name=name,
        created_by=users[creator_idx].id,
    )
    db.add(conv)
    await db.flush()

    # Create members
    members: dict[int, ConversationMember] = {}
    for user_idx, role in member_specs:
        cm = ConversationMember(
            conversation_id=conv.id,
            user_id=users[user_idx].id,
            role=role,
        )
        db.add(cm)
        members[user_idx] = cm
    await db.flush()

    # Generate timestamps and pair with messages
    timestamps = _generate_timestamps(len(message_data), spread_days, now)
    messages_with_ts = [
        (sender_idx, content, ts)
        for (sender_idx, content), ts in zip(message_data, timestamps)
    ]

    # Verify timestamps are in order (should be a no-op — timestamps are
    # generated in strictly increasing order matching dialogue position)
    for i in range(1, len(messages_with_ts)):
        assert messages_with_ts[i][2] >= messages_with_ts[i-1][2], \
            f"Timestamp ordering violated at position {i}"

    # Create messages
    msg_objects: list[tuple[int, Message]] = []
    for sender_idx, content, ts in messages_with_ts:
        msg = Message(
            conversation_id=conv.id,
            sender_id=users[sender_idx].id,
            content=content,
            created_at=ts,
        )
        db.add(msg)
        msg_objects.append((sender_idx, msg))
    await db.flush()

    # ═══════════════════════════════════════════════════════════════
    # Create MessageStatus per recipient per message
    # ═══════════════════════════════════════════════════════════════
    # For each recipient, determine status based on their last_read position.
    # 2-branch logic (simplified):
    #   if msg.id <= recipient's last_read → READ
    #   else → random.choice([DELIVERED, SENT])
    # No MessageStatus row is created for the sender.
    for recipient_idx, _ in member_specs:
        read_position = last_read_map.get(recipient_idx, -1)

        for msg_pos, (sender_idx, msg) in enumerate(msg_objects):
            # Skip: no MessageStatus for sender
            if sender_idx == recipient_idx:
                continue

            # Simplified 2-branch status zone
            if msg_pos <= read_position:
                status = MessageStatusType.READ
            else:
                status = random.choice([
                    MessageStatusType.DELIVERED,
                    MessageStatusType.SENT,
                ])

            ms = MessageStatus(
                message_id=msg.id,
                user_id=users[recipient_idx].id,
                status=status,
            )
            db.add(ms)

    await db.flush()

    # ═══════════════════════════════════════════════════════════════
    # Set last_read_message_id per member
    # ═══════════════════════════════════════════════════════════════
    for recipient_idx, _ in member_specs:
        read_position = last_read_map.get(recipient_idx, -1)
        if 0 <= read_position < len(msg_objects):
            members[recipient_idx].last_read_message_id = msg_objects[read_position][1].id
        else:
            members[recipient_idx].last_read_message_id = None

    await db.flush()

    return conv, [msg for _, msg in msg_objects]


# ═══════════════════════════════════════════════════════════════════════════
# Main Seed Function
# ═══════════════════════════════════════════════════════════════════════════

async def seed_if_empty() -> None:
    """
    Seed the database with realistic sample data.

    Runs in a single DB transaction — any failure rolls back completely.
    Uses random.seed(42) for reproducible, deterministic output.
    """
    random.seed(42)
    now = datetime.now(timezone.utc)

    async with SessionLocal() as db:
        try:
            # ═══════════════════════════════════════════════════════
            # 1. Create Users
            # ═══════════════════════════════════════════════════════
            users = []
            for u in USERS:
                last_seen = None
                if not u["online"]:
                    last_seen = now - timedelta(hours=u["offline_hours"])

                user = User(
                    phone_number=u["phone"],
                    username=u["username"],
                    display_name=u["display_name"],
                    status_message=u["status"],
                    is_online=u["online"],
                    last_seen_at=last_seen,
                )
                db.add(user)
                users.append(user)
            await db.flush()
            logger.info("[SEED] Created %d users", len(users))

            # ═══════════════════════════════════════════════════════
            # 2. Direct Conversations
            # ═══════════════════════════════════════════════════════

            # DM 1: alice (0) ↔ bob (1) — 20 messages
            # alice reads up to pos 14 (15 msgs), bob reads up to pos 11 (12 msgs)
            assert len(DM1_ALICE_BOB) == 20, f"DM1 expected 20, got {len(DM1_ALICE_BOB)}"
            dm1_conv, dm1_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.DIRECT,
                name=None,
                creator_idx=0,
                member_specs=[(0, MemberRole.MEMBER), (1, MemberRole.MEMBER)],
                message_data=DM1_ALICE_BOB,
                spread_days=14,
                last_read_map={0: 14, 1: 11},
                now=now,
                users=users,
            )

            # DM 2: alice (0) ↔ carol (2) — 18 messages
            # alice reads up to pos 16 (17 msgs), carol reads up to pos 12 (13 msgs)
            assert len(DM2_ALICE_CAROL) == 18, f"DM2 expected 18, got {len(DM2_ALICE_CAROL)}"
            dm2_conv, dm2_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.DIRECT,
                name=None,
                creator_idx=0,
                member_specs=[(0, MemberRole.MEMBER), (2, MemberRole.MEMBER)],
                message_data=DM2_ALICE_CAROL,
                spread_days=7,
                last_read_map={0: 16, 2: 12},
                now=now,
                users=users,
            )

            # DM 3: carol (2) ↔ dave (3) — 15 messages
            # carol reads all (pos 14), dave reads up to pos 12 (13 msgs)
            assert len(DM3_CAROL_DAVE) == 15, f"DM3 expected 15, got {len(DM3_CAROL_DAVE)}"
            dm3_conv, dm3_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.DIRECT,
                name=None,
                creator_idx=2,
                member_specs=[(2, MemberRole.MEMBER), (3, MemberRole.MEMBER)],
                message_data=DM3_CAROL_DAVE,
                spread_days=10,
                last_read_map={2: 14, 3: 12},
                now=now,
                users=users,
            )

            # DM 4: eve (4) ↔ frank (5) — 25 messages
            # eve reads all (pos 24), frank reads up to pos 19 (20 msgs)
            assert len(DM4_EVE_FRANK) == 25, f"DM4 expected 25, got {len(DM4_EVE_FRANK)}"
            dm4_conv, dm4_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.DIRECT,
                name=None,
                creator_idx=4,
                member_specs=[(4, MemberRole.MEMBER), (5, MemberRole.MEMBER)],
                message_data=DM4_EVE_FRANK,
                spread_days=5,
                last_read_map={4: 24, 5: 19},
                now=now,
                users=users,
            )

            # ═══════════════════════════════════════════════════════
            # 3. Group Conversations
            # ═══════════════════════════════════════════════════════

            # Group 1: Project Alpha — alice(0), bob(1), carol(2), dave(3), eve(4) — 25 messages
            # alice(0) reads all (pos 24), bob(1) reads up to pos 20 (21 msgs),
            # carol(2) reads up to pos 18 (19 msgs), dave(3) reads up to pos 15 (16 msgs),
            # eve(4) reads up to pos 22 (23 msgs)
            assert len(GROUP1_PROJECT_ALPHA) == 25, f"Group1 expected 25, got {len(GROUP1_PROJECT_ALPHA)}"
            g1_conv, g1_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.GROUP,
                name="Project Alpha",
                creator_idx=0,
                member_specs=[
                    (0, MemberRole.ADMIN),
                    (1, MemberRole.MEMBER),
                    (2, MemberRole.MEMBER),
                    (3, MemberRole.MEMBER),
                    (4, MemberRole.MEMBER),
                ],
                message_data=GROUP1_PROJECT_ALPHA,
                spread_days=7,
                last_read_map={0: 24, 1: 20, 2: 18, 3: 15, 4: 22},
                now=now,
                users=users,
            )

            # Group 2: Design Team — carol(2), frank(5), grace(6), hank(7) — 20 messages
            # carol(2) reads all (pos 19), frank(5) reads up to pos 15 (16 msgs),
            # grace(6) reads up to pos 12 (13 msgs), hank(7) reads up to pos 17 (18 msgs)
            assert len(GROUP2_DESIGN_TEAM) == 20, f"Group2 expected 20, got {len(GROUP2_DESIGN_TEAM)}"
            g2_conv, g2_msgs = await _seed_conversation(
                db=db,
                conv_type=ConversationType.GROUP,
                name="Design Team",
                creator_idx=2,
                member_specs=[
                    (2, MemberRole.ADMIN),
                    (5, MemberRole.MEMBER),
                    (6, MemberRole.MEMBER),
                    (7, MemberRole.MEMBER),
                ],
                message_data=GROUP2_DESIGN_TEAM,
                spread_days=14,
                last_read_map={2: 19, 5: 15, 6: 12, 7: 17},
                now=now,
                users=users,
            )

            # ═══════════════════════════════════════════════════════
            # 4. Contacts (partial graph for users 1-3)
            # ═══════════════════════════════════════════════════════
            alice, bob, carol, dave, eve, frank, grace, hank = users

            contacts = [
                Contact(owner_id=alice.id, contact_user_id=bob.id),
                Contact(owner_id=alice.id, contact_user_id=carol.id),
                Contact(owner_id=alice.id, contact_user_id=dave.id),
                Contact(owner_id=bob.id, contact_user_id=alice.id),
                Contact(owner_id=bob.id, contact_user_id=carol.id),
                Contact(owner_id=carol.id, contact_user_id=alice.id),
                Contact(owner_id=carol.id, contact_user_id=bob.id),
                Contact(owner_id=carol.id, contact_user_id=dave.id),
            ]
            for c in contacts:
                db.add(c)

            # ═══════════════════════════════════════════════════════
            # 5. Commit
            # ═══════════════════════════════════════════════════════
            await db.commit()

            # ═══════════════════════════════════════════════════════
            # 6. Log Summary
            # ═══════════════════════════════════════════════════════
            total_messages = len(dm1_msgs) + len(dm2_msgs) + len(dm3_msgs) + len(dm4_msgs) + len(g1_msgs) + len(g2_msgs)
            logger.info(
                "[SEED] Complete: %d users, 6 conversations (%d messages), %d contacts",
                len(users), total_messages, len(contacts),
            )

        except Exception as e:
            await db.rollback()
            logger.error("[SEED] Failed, rolling back: %s", e)
            raise
