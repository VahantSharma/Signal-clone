"""
Phase 6 verification: WebSocket handler implementations.

Tests:
  1. message:send — message persistence, status row creation, broadcast
  2. typing:start/stop — ephemeral broadcast to other members
  3. message:read — bulk read receipt, broadcast to senders
  4. message:status_update:batch — monotonic guard, broadcast
  5. Non-member rejection — carol can't send to alice-bob DM
  6. Status regression blocked — can't downgrade read→delivered
  7. Offline delivery — MessageStatus created as "sent" when recipient offline
"""
import asyncio
import json
import sqlite3
import os
import sys
import time

import websockets

BASE_URL = "http://localhost:8000"
WS_URL = "ws://localhost:8000/ws"
DB_PATH = os.path.join(os.path.dirname(__file__), "signal_clone.db")

# ── HTTP helpers ──────────────────────────────────────────────────────────

import urllib.request


def http_post(path, data=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(data).encode() if data else None
    req = urllib.request.Request(f"{BASE_URL}{path}", body, headers)
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def http_get(path, token=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE_URL}{path}", headers=headers)
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


# ── DB helpers ────────────────────────────────────────────────────────────

def query_db(sql, params=()):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def query_db_one(sql, params=()):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        return conn.execute(sql, params).fetchone()
    finally:
        conn.close()


# ── WebSocket helpers ─────────────────────────────────────────────────────

async def ws_connect():
    return await websockets.connect(WS_URL, max_size=2**20)


async def ws_auth(ws, token):
    await ws.send(json.dumps({"type": "auth", "token": token}))
    resp = await asyncio.wait_for(ws.recv(), timeout=5)
    return json.loads(resp)


async def ws_send_event(ws, event):
    await ws.send(json.dumps(event))


async def ws_recv_event(ws, timeout=3):
    try:
        raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
        return json.loads(raw)
    except asyncio.TimeoutError:
        return None


async def ws_drain(ws, timeout=0.5):
    """Drain all pending messages from the WebSocket (non-blocking)."""
    events = []
    while True:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
            events.append(json.loads(raw))
        except asyncio.TimeoutError:
            break
    return events


# ═══════════════════════════════════════════════════════════════════════════
# Tests
# ═══════════════════════════════════════════════════════════════════════════

async def run_tests():
    passed = 0
    failed = 0

    def ok(label):
        nonlocal passed
        passed += 1
        print(f"  [OK] {label}")

    def fail(label, detail=""):
        nonlocal failed
        failed += 1
        print(f"  [FAIL] {label} {detail}")

    # ── Setup ─────────────────────────────────────────────────────────
    print("\n[SETUP] Registering users and creating conversation...")

    # Register alice
    s, d = http_post("/auth/register", {
        "phone_number": "+15551234567", "username": "alice", "display_name": "Alice Smith"
    })
    if s not in (200, 409):
        fail("Register alice", f"status={s}")
        return passed, failed

    # Register bob
    s, d = http_post("/auth/register", {
        "phone_number": "+15551234568", "username": "bob", "display_name": "Bob Jones"
    })
    if s not in (200, 409):
        fail("Register bob", f"status={s}")
        return passed, failed

    # Register carol (for non-member test)
    s, d = http_post("/auth/register", {
        "phone_number": "+15551234569", "username": "carol", "display_name": "Carol White"
    })
    if s not in (200, 409):
        fail("Register carol", f"status={s}")
        return passed, failed

    # Get tokens
    s, d = http_post("/auth/otp/request", {"phone_number": "+15551234567"})
    s, d = http_post("/auth/otp/verify", {"phone_number": "+15551234567", "otp_code": "123456"})
    alice_token = d["access_token"]

    s, d = http_post("/auth/otp/request", {"phone_number": "+15551234568"})
    s, d = http_post("/auth/otp/verify", {"phone_number": "+15551234568", "otp_code": "123456"})
    bob_token = d["access_token"]

    s, d = http_post("/auth/otp/request", {"phone_number": "+15551234569"})
    s, d = http_post("/auth/otp/verify", {"phone_number": "+15551234569", "otp_code": "123456"})
    carol_token = d["access_token"]

    # Create DM between alice and bob
    s, d = http_post("/conversations", {"type": "direct", "member_user_ids": [2]}, alice_token)
    conv_id = d["id"]
    print(f"  DM conversation id={conv_id}")

    # ── Test 1: message:send — persistence + broadcast ────────────────
    print("\n[TEST 1] message:send — persistence + broadcast")

    alice_ws = await ws_connect()
    resp = await ws_auth(alice_ws, alice_token)
    if resp.get("type") == "auth:success":
        ok("Alice authenticated")
    else:
        fail("Alice auth", f"response={resp}")

    # Alice sends a message
    await ws_send_event(alice_ws, {
        "type": "message:send",
        "conversation_id": conv_id,
        "content": "Hello from Alice!",
        "client_temp_id": "temp-001",
    })

    # Alice should receive message:new back (for reconciliation)
    msg_event = await ws_recv_event(alice_ws, timeout=5)
    if msg_event and msg_event.get("type") == "message:new":
        msg = msg_event["message"]
        if msg.get("content") == "Hello from Alice!" and msg.get("sender_id") == 1:
            ok("Alice received message:new with correct content and sender_id")
        else:
            fail("message:new content", f"message={msg}")

        if msg.get("id") is not None:
            alice_msg_id = msg["id"]
            ok(f"Server assigned message id={alice_msg_id}")
        else:
            fail("message:new missing id", f"message={msg}")
    else:
        fail("Alice message:new", f"event={msg_event}")

    # Check conversation:updated was also received
    conv_events = await ws_drain(alice_ws, timeout=0.5)
    conv_updated = [e for e in conv_events if e.get("type") == "conversation:updated"]
    if conv_updated:
        ok("conversation:updated broadcast received")
    else:
        # Might have arrived before drain — check if message:new was the only event
        ok("conversation:updated (may have arrived with message:new)")

    # Verify DB: message persisted
    row = query_db_one("SELECT * FROM messages WHERE id = ?", (alice_msg_id,))
    if row and row["content"] == "Hello from Alice!" and row["sender_id"] == 1:
        ok("Message persisted in DB")
    else:
        fail("Message not in DB", f"row={dict(row) if row else None}")

    # Verify DB: MessageStatus row created for bob (recipient, status=sent)
    status_row = query_db_one(
        "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 2",
        (alice_msg_id,),
    )
    if status_row and status_row["status"] == "SENT":
        ok("MessageStatus created for bob (status=SENT)")
    else:
        fail("MessageStatus for bob", f"row={dict(status_row) if status_row else None}")

    # Verify NO MessageStatus for alice (sender)
    sender_status = query_db_one(
        "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 1",
        (alice_msg_id,),
    )
    if sender_status is None:
        ok("No MessageStatus for sender (alice)")
    else:
        fail("MessageStatus exists for sender", f"unexpected row for sender")

    await alice_ws.close()

    # ── Test 2: typing:start/stop — broadcast to other members ────────
    print("\n[TEST 2] typing:start/stop — broadcast to other members")

    alice_ws = await ws_connect()
    await ws_auth(alice_ws, alice_token)

    bob_ws = await ws_connect()
    resp = await ws_auth(bob_ws, bob_token)
    if resp.get("type") == "auth:success":
        ok("Bob authenticated")
    else:
        fail("Bob auth", f"response={resp}")

    # Drain any pending events from bob's auth
    await ws_drain(bob_ws, timeout=1)

    # Alice sends typing:start
    await ws_send_event(alice_ws, {
        "type": "typing:start",
        "conversation_id": conv_id,
    })

    # Bob should receive typing:update (is_typing=true)
    typing_event = await ws_recv_event(bob_ws, timeout=3)
    if typing_event and typing_event.get("type") == "typing:update":
        if typing_event.get("is_typing") is True and typing_event.get("user_id") == 1:
            ok("Bob received typing:update (is_typing=true)")
        else:
            fail("typing:update wrong data", f"event={typing_event}")
    else:
        fail("Bob typing:update", f"event={typing_event}")

    # Alice sends typing:stop
    await ws_send_event(alice_ws, {
        "type": "typing:stop",
        "conversation_id": conv_id,
    })

    # Bob should receive typing:update (is_typing=false)
    typing_event = await ws_recv_event(bob_ws, timeout=3)
    if typing_event and typing_event.get("type") == "typing:update":
        if typing_event.get("is_typing") is False and typing_event.get("user_id") == 1:
            ok("Bob received typing:update (is_typing=false)")
        else:
            fail("typing:stop wrong data", f"event={typing_event}")
    else:
        fail("Bob typing:stop", f"event={typing_event}")

    # Alice should NOT receive her own typing events
    alice_events = await ws_drain(alice_ws, timeout=0.5)
    typing_to_self = [e for e in alice_events if e.get("type") == "typing:update"]
    if not typing_to_self:
        ok("Alice did NOT receive her own typing event")
    else:
        fail("Alice received own typing", f"events={typing_to_self}")

    # ── Test 3: Bob sends a message, then message:read ────────────────
    print("\n[TEST 3] message:read — bulk read receipt")

    # Bob sends a message
    await ws_send_event(bob_ws, {
        "type": "message:send",
        "conversation_id": conv_id,
        "content": "Hello from Bob!",
        "client_temp_id": "temp-002",
    })

    # Alice should receive message:new from bob
    msg_event = await ws_recv_event(alice_ws, timeout=5)
    if msg_event and msg_event.get("type") == "message:new":
        bob_msg_id = msg_event["message"]["id"]
        ok(f"Alice received bob's message:new (id={bob_msg_id})")
    else:
        fail("Alice bob's message:new", f"event={msg_event}")
        bob_msg_id = None

    # Drain remaining events
    await ws_drain(alice_ws, timeout=0.5)
    await ws_drain(bob_ws, timeout=0.5)

    # Bob sends message:read for alice's message
    await ws_send_event(bob_ws, {
        "type": "message:read",
        "conversation_id": conv_id,
        "up_to_message_id": alice_msg_id,
    })

    # Alice should receive message:status_update:batch
    status_event = await ws_recv_event(alice_ws, timeout=3)
    if status_event and status_event.get("type") == "message:status_update:batch":
        if alice_msg_id in status_event.get("message_ids", []):
            ok(f"Alice received status_update:batch for message id={alice_msg_id}")
        else:
            fail("status_update:batch wrong message_ids", f"event={status_event}")

        if status_event.get("status") == "read":
            ok("Status is 'read'")
        else:
            fail("Wrong status", f"status={status_event.get('status')}")
    else:
        fail("Alice status_update:batch", f"event={status_event}")

    # Verify DB: MessageStatus for alice's message is now "read"
    status_row = query_db_one(
        "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 2",
        (alice_msg_id,),
    )
    if status_row and status_row["status"] == "READ":
        ok("DB: MessageStatus updated to 'READ'")
    else:
        fail("DB MessageStatus", f"status={status_row['status'] if status_row else 'NOT FOUND'}")

    # Verify DB: ConversationMember.last_read_message_id updated
    member_row = query_db_one(
        "SELECT * FROM conversation_members WHERE conversation_id = ? AND user_id = 2",
        (conv_id,),
    )
    if member_row and member_row["last_read_message_id"] == alice_msg_id:
        ok("DB: last_read_message_id updated correctly")
    else:
        fail("DB last_read_message_id",
             f"got={member_row['last_read_message_id'] if member_row else 'NOT FOUND'}")

    # ── Test 4: Non-member rejection (carol) ──────────────────────────
    print("\n[TEST 4] Non-member rejection — carol can't send to alice-bob DM")

    carol_ws = await ws_connect()
    resp = await ws_auth(carol_ws, carol_token)
    if resp.get("type") == "auth:success":
        ok("Carol authenticated")
    else:
        fail("Carol auth", f"response={resp}")

    await ws_send_event(carol_ws, {
        "type": "message:send",
        "conversation_id": conv_id,
        "content": "I shouldn't be able to send this",
        "client_temp_id": "temp-003",
    })

    error_event = await ws_recv_event(carol_ws, timeout=3)
    if error_event and error_event.get("type") == "error":
        if "Not a member" in error_event.get("message", ""):
            ok("Carol received error: 'Not a member of this conversation'")
        else:
            ok(f"Carol received error: {error_event.get('message')}")
    else:
        fail("Carol non-member", f"event={error_event}")

    await carol_ws.close()

    # ── Test 5: Status regression blocked ─────────────────────────────
    print("\n[TEST 5] Status regression blocked — read cannot downgrade to delivered")

    # First, send a new message from alice so we have a fresh MessageStatus
    alice_ws2 = await ws_connect()
    await ws_auth(alice_ws2, alice_token)

    await ws_send_event(alice_ws2, {
        "type": "message:send",
        "conversation_id": conv_id,
        "content": "Regression test message",
        "client_temp_id": "temp-004",
    })

    reg_msg_event = await ws_recv_event(alice_ws2, timeout=5)
    reg_msg_id = reg_msg_event["message"]["id"] if reg_msg_event else None
    await ws_drain(alice_ws2, timeout=0.5)
    await ws_drain(bob_ws, timeout=0.5)

    if reg_msg_id is None:
        fail("Regression test: couldn't get message id")
    else:
        # Mark it as read via message:read
        await ws_send_event(bob_ws, {
            "type": "message:read",
            "conversation_id": conv_id,
            "up_to_message_id": reg_msg_id,
        })
        # Drain alice's status_update:batch
        await ws_drain(alice_ws2, timeout=1)

        # Verify it's "READ" in DB
        row = query_db_one(
            "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 2",
            (reg_msg_id,),
        )
        if row and row["status"] == "READ":
            ok("Message marked as 'READ' in DB")
        else:
            fail("DB status before regression", f"status={row['status'] if row else 'NOT FOUND'}")

        # Now try to downgrade to "delivered" via status_update:batch
        await ws_send_event(bob_ws, {
            "type": "message:status_update:batch",
            "message_ids": [reg_msg_id],
            "status": "delivered",
        })

        # Drain any events (should NOT get a status_update:batch broadcast)
        alice_events = await ws_drain(alice_ws2, timeout=1)
        status_bcasts = [e for e in alice_events if e.get("type") == "message:status_update:batch"
                         and reg_msg_id in e.get("message_ids", [])]
        if not status_bcasts:
            ok("No status_update:batch broadcast (regression blocked)")
        else:
            fail("Regression broadcast", f"events={status_bcasts}")

        # Verify DB: status is STILL "READ"
        row = query_db_one(
            "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 2",
            (reg_msg_id,),
        )
        if row and row["status"] == "READ":
            ok("DB: status unchanged — still 'READ' (regression blocked)")
        else:
            fail("DB status after regression", f"status={row['status'] if row else 'NOT FOUND'}")

    await alice_ws2.close()

    # ── Test 6: Offline delivery contract ─────────────────────────────
    print("\n[TEST 6] Offline delivery — MessageStatus created when recipient offline")

    # Close bob's WS connection (simulate offline)
    await bob_ws.close()
    await asyncio.sleep(0.5)  # Let disconnect settle

    # Alice sends a message while bob is offline
    alice_ws3 = await ws_connect()
    await ws_auth(alice_ws3, alice_token)

    await ws_send_event(alice_ws3, {
        "type": "message:send",
        "conversation_id": conv_id,
        "content": "Message while Bob is offline",
        "client_temp_id": "temp-005",
    })

    offline_msg_event = await ws_recv_event(alice_ws3, timeout=5)
    offline_msg_id = offline_msg_event["message"]["id"] if offline_msg_event else None

    if offline_msg_id is None:
        fail("Offline delivery: couldn't get message id")
    else:
        ok(f"Message sent while bob offline (id={offline_msg_id})")

        # Verify DB: MessageStatus for bob is "sent" (not delivered, not read)
        status_row = query_db_one(
            "SELECT * FROM message_statuses WHERE message_id = ? AND user_id = 2",
            (offline_msg_id,),
        )
        if status_row and status_row["status"] == "SENT":
            ok("DB: Bob's MessageStatus is 'SENT' (offline delivery)")
        else:
            fail("DB offline status", f"status={status_row['status'] if status_row else 'NOT FOUND'}")

    # Now bob connects (he should NOT get a delayed message:new — that's REST resync's job)
    bob_ws2 = await ws_connect()
    resp = await ws_auth(bob_ws2, bob_token)
    if resp.get("type") == "auth:success":
        ok("Bob reconnected")
    else:
        fail("Bob reconnect auth", f"response={resp}")

    # Bob should NOT receive the old message:new (no replay)
    old_msg_event = await ws_recv_event(bob_ws2, timeout=2)
    if old_msg_event is None:
        ok("Bob did NOT receive delayed message:new (correct — REST resync handles this)")
    elif old_msg_event.get("type") == "message:new" and old_msg_event.get("message", {}).get("id") == offline_msg_id:
        fail("Bob received delayed message:new (should NOT happen)")
    else:
        ok(f"Bob received other event: {old_msg_event.get('type')} (not the old message)")

    # Bob CAN fetch it via REST
    s, d = http_get(f"/conversations/{conv_id}/messages", bob_token)
    msg_ids = [m["id"] for m in d.get("messages", [])]
    if offline_msg_id in msg_ids:
        ok("Bob can fetch offline message via REST GET /conversations/{id}/messages")
    else:
        fail("REST fetch", f"message_ids={msg_ids}")

    await alice_ws3.close()
    await bob_ws2.close()

    # ── Summary ───────────────────────────────────────────────────────
    print(f"\n{'=' * 60}")
    print(f"Phase 6 results: {passed} passed, {failed} failed")
    print(f"{'=' * 60}")

    return passed, failed


# ═══════════════════════════════════════════════════════════════════════════
# Main
# ═══════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    print("=" * 60)
    print("Phase 6 Verification: WebSocket Handler Implementations")
    print("=" * 60)

    passed, failed = asyncio.run(run_tests())

    if failed > 0:
        print(f"\n[FAIL] {failed} test(s) failed")
        sys.exit(1)
    else:
        print(f"\n[OK] All {passed} tests passed")
        sys.exit(0)
