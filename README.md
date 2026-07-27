# Relay — Private Messenger

Relay is a Signal-style private-messaging assessment demo. It uses a Next.js
frontend, a FastAPI backend, SQLite persistence, and authenticated WebSockets.
Verification and encryption are mocked; this project is not a production secure
messenger.

## Prerequisites

- Node.js 20+ and npm
- Python 3.11+
- A working local Python virtual environment (the supplied backend environment
  is `backend/.venv`)

## Setup and run

```bash
# Terminal 1: backend
cd backend
cp .env.example .env
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2: frontend
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open <http://localhost:3000>. The backend health endpoint is
<http://localhost:8000/health> and returns `{"status":"ok"}`.

Production-style frontend checks:

```bash
cd frontend
npm run lint
npm run build
```

## Environment and URLs

Frontend browser configuration is documented in `frontend/.env.example`:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_WS_URL=ws://localhost:8000
```

`NEXT_PUBLIC_API_URL` is the REST base URL. `NEXT_PUBLIC_WS_URL` is the
WebSocket base URL; the client appends `/ws`, so do not include that path in
the variable. Use `https://`/`wss://` when deploying behind TLS. These values
are public build-time browser configuration, not secrets.

Backend settings are documented in `backend/.env.example`, including the
SQLite URL, JWT settings, CORS origins, mock OTP, WebSocket grace period, and
startup seeding. Copy it to `backend/.env` and change secrets before any
non-demo deployment. The backend application default is **Private Messenger**;
the checked-in example names the service `Signal Clone` unless `APP_NAME` is
overridden.

## Demo credentials

The database seeds sample users when `SEED_ON_STARTUP=true` and the users table
is empty. Use:

- Alice: phone `1234`
- Bob: phone `2345`
- Fixed OTP for the mock flow: `123456`

The seed also provides additional profiles and conversations so the chat list,
direct messages, groups, unread counts, presence, and receipts can be explored
immediately. Existing database contents are preserved; startup seeding does
not reset the database.

## Architecture

### Frontend

- Next.js 16 App Router with TypeScript; `src/app/page.tsx` mounts `AuthGate`
  and `AppShell`.
- Zustand in `src/lib/store.ts` holds session, conversations, messages,
  presence, contacts, typing state, UI state, and theme state.
- `src/lib/api.ts` is the typed REST client and sends the JWT as a Bearer
  token. User search uses `GET /users/search?q=...`.
- `src/lib/ws.ts` owns the singleton WebSocket lifecycle and reconnects with
  backoff. `src/hooks/useWebSocket.ts` handles auth, messages, typing,
  presence, delivery/read status, optimistic confirmations, and read receipts.
- Focused components and hooks handle chat loading, compose/search, group
  membership, stories placeholders, settings, and message typing.

### Backend

- FastAPI application: `backend/app/main.py`.
- Routers cover auth/OTP, conversations and paginated messages, contacts, and
  user search.
- WebSocket endpoint: `GET ws://localhost:8000/ws`. The first client event is
  `{ "type": "auth", "token": "..." }`; authenticated events include
  `message:send`, `typing:start`/`typing:stop`, and `message:read`.
- JWT sessions are stored client-side in local storage for this demo. Messages
  are persisted before WebSocket broadcasts, and the frontend keeps an
  optimistic message until the server confirmation arrives.

## SQLite schema summary

The async SQLite database defaults to `backend/signal_clone.db` and is created
through SQLAlchemy models:

| Table | Purpose |
| --- | --- |
| `users` | Phone, username, display name, avatar, status, online state, and last-seen data. |
| `contacts` | Directed user-to-user contacts and optional nicknames. |
| `conversations` | Direct/group type, name, creator, timestamps, and avatar metadata. |
| `conversation_members` | Membership, role (`admin`/`member`), join/leave state, mute state, and read high-water mark. |
| `messages` | Conversation messages, sender, content, timestamps, client temporary ID, and soft-delete field. |
| `message_statuses` | Per-recipient sent, delivered, and read status rows. |

Message REST responses include `sender_name` from the sender profile so group
author labels survive reloads.

## Required workflow checklist

- [ ] Register or log in with a phone number and the fixed OTP.
- [ ] Reload and confirm the persisted session restores.
- [ ] View seeded conversations and select a direct or group chat.
- [ ] Search users by display name, username, or phone number.
- [ ] Add a contact and start a direct conversation.
- [ ] Create a group from contacts/search results.
- [ ] As a group admin, add and remove members; verify non-admin restrictions.
- [ ] Send a text message and confirm it appears optimistically, persists after
      reload, and receives server status/read updates.
- [ ] Open a second session if available to exercise WebSocket delivery,
      typing indicators, presence, unread counts, and read receipts.
- [ ] Verify calls, stories, linked devices, and other placeholders are honest
      non-functional states rather than broken integrations.

## Mock assumptions

- OTP verification is fixed to `123456`; no SMS provider is integrated.
- Encryption is not implemented. The UI and product language must not be read
  as a claim of real end-to-end encryption.
- Calls and call links are placeholders; no voice/video transport exists.
- Stories are local UI placeholders and are not a persisted server feature.
- Linked devices, attachments, reactions, disappearing messages, and advanced
  privacy controls are not implemented unless explicitly shown as placeholders.
- Seed profiles, presence, and last-seen values are demo data.

## Known limitations

- SQLite and the demo JWT defaults are intended for local assessment use, not
  production deployment.
- The frontend stores the session token in local storage and has no refresh
  token rotation.
- WebSocket reconnects automatically, but offline queuing and conflict
  resolution are outside the demo scope.
- Search and conversation summaries are intentionally simple and optimized for
  the seeded demo scale rather than large datasets.
- Stories and calls do not have backend persistence or real-time transport.
