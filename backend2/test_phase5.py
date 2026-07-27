import urllib.request, json

BASE = "http://localhost:8000"

def post(path, data=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token: headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(data).encode() if data else None
    req = urllib.request.Request(f"{BASE}{path}", body, headers)
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def get(path, token=None):
    headers = {}
    if token: headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE}{path}", headers=headers)
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def delete(path, token=None):
    headers = {}
    if token: headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE}{path}", headers=headers, method="DELETE")
    try:
        r = urllib.request.urlopen(req)
        body = r.read().decode()
        return r.status, json.loads(body) if body else None
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

print("=" * 60)
print("Phase 5 Verification")
print("=" * 60)

# 1. Register alice
s, d = post("/auth/register", {"phone_number": "+15551234567", "username": "alice", "display_name": "Alice Smith"})
print(f"\n[1] Register alice: {s} {d}")

# 2. OTP request
s, d = post("/auth/otp/request", {"phone_number": "+15551234567"})
print(f"[2] OTP request: {s} {d}")

# 3. Verify OTP
s, d = post("/auth/otp/verify", {"phone_number": "+15551234567", "otp_code": "123456"})
token = d.get("access_token", "")
print(f"[3] OTP verify: {s} token={token[:30]}..." if token else f"[3] OTP verify: {s} {d}")

# 4. List conversations (expect empty)
s, d = get("/conversations", token)
print(f"[4] List conversations: {s} {d}")

# 5. Register bob
s, d = post("/auth/register", {"phone_number": "+15551234568", "username": "bob", "display_name": "Bob Jones"})
print(f"[5] Register bob: {s} {d}")

# 6. Create DM with bob
s, d = post("/conversations", {"type": "direct", "member_user_ids": [2]}, token)
print(f"[6] Create DM: {s} {d}")

# 7. Create DM again (dedup)
s, d = post("/conversations", {"type": "direct", "member_user_ids": [2]}, token)
print(f"[7] Create DM again: {s} {d}")

# 8. List conversations (expect 1)
s, d = get("/conversations", token)
print(f"[8] List conversations: {s} {d}")

# 9. Get conversation detail
s, d = get("/conversations/1", token)
print(f"[9] Conversation detail: {s} {d}")

# 10. Get messages (expect empty)
s, d = get("/conversations/1/messages", token)
print(f"[10] Get messages: {s} {d}")

# 11. Search users
s, d = get("/users/search?q=bob", token)
print(f"[11] Search users: {s} {d}")

# 12. Get contacts (expect empty)
s, d = get("/contacts", token)
print(f"[12] Get contacts: {s} {d}")

# 13. Add contact
s, d = post("/contacts", {"contact_user_id": 2}, token)
print(f"[13] Add contact: {s} {d}")

# 14. No token (expect 401)
s, d = get("/conversations")
print(f"[14] No token: {s} {d}")

# 15. Register carol
s, d = post("/auth/register", {"phone_number": "+15551234569", "username": "carol", "display_name": "Carol White"})
print(f"[15] Register carol: {s} {d}")

# 16. OTP for carol
s, d = post("/auth/otp/request", {"phone_number": "+15551234569"})
print(f"[16] OTP request carol: {s} {d}")

s, d = post("/auth/otp/verify", {"phone_number": "+15551234569", "otp_code": "123456"})
carol_token = d.get("access_token", "")
print(f"[17] OTP verify carol: {s} token={carol_token[:30]}..." if carol_token else f"[17] OTP verify carol: {s} {d}")

# 18. Carol access conv 1 (expect 403)
s, d = get("/conversations/1", carol_token)
print(f"[18] Carol access conv 1: {s} {d}")

# 19. Create group with bob (alice=creator=admin, bob=member)
s, d = post("/conversations", {"type": "group", "member_user_ids": [2], "name": "Test Group"}, token)
group_id = d.get("id") if isinstance(d, dict) else None
print(f"[19] Create group: {s} {d}")

# 20. Sole admin (alice) attempts self-removal (expect 400)
s, d = delete(f"/conversations/{group_id}/members/1", token)
print(f"[20] Admin self-removal (sole admin): {s} {d}")

# 21. Confirm group still has both members
s, d = get(f"/conversations/{group_id}", token)
print(f"[21] Group still intact: {s} members={[m['user_id'] for m in d.get('members', []) if isinstance(d, dict)]}")

print("\n" + "=" * 60)
print("Phase 5 verification complete!")
print("=" * 60)
