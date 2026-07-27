<div align="center">

# Relay

**A production-grade real-time messaging platform built with modern full-stack architecture.**

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss)
![FastAPI](https://img.shields.io/badge/FastAPI-0.104+-009688?logo=fastapi)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python)
![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite)
![WebSocket](https://img.shields.io/badge/Protocol-WebSocket-000000)

</div>

---

Relay is a full-stack, real-time messaging application inspired by Signal. It features authenticated WebSocket communication, optimistic message delivery, typing indicators, delivery receipts, online presence, group conversations with role-based access control, and a responsive three-pane desktop UI — all backed by an async Python API with persistent SQLite storage.

> **Disclaimer:** OTP verification and end-to-end encryption are mocked for demonstration purposes. This project is not intended for production use as a secure messenger.

---

## Table of Contents

- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Features](#features)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [API Reference](#api-reference)
- [WebSocket Protocol](#websocket-protocol)
- [Database Schema](#database-schema)
- [Project Structure](#project-structure)
- [Demo Credentials](#demo-credentials)
- [Architecture Decisions](#architecture-decisions)
- [Known Limitations](#known-limitations)
- [Contributing](#contributing)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          CLIENT (Browser)                           │
│                                                                     │
│  ┌──────────┐  ┌──────────────┐  ┌─────────────┐  ┌────────────┐  │
│  │ AuthGate  │→ │  LoginFlow   │  │  AppShell   │  │  Settings  │  │
│  │(session)  │  │ (OTP flow)   │  │ (3-pane UI) │  │  (panels)  │  │
│  └──────────┘  └──────────────┘  └──────┬──────┘  └────────────┘  │
│                                          │                          │
│                    ┌─────────────────────┬┴──────────────────┐      │
│                    │                     │                    │      │
│              ┌─────▼─────┐    ┌─────────▼────────┐  ┌───────▼───┐  │
│              │  REST API  │    │    WebSocket      │  │  Zustand  │  │
│              │  (api.ts)  │    │    (ws.ts)        │  │  (store)  │  │
│              └─────┬──────┘    └─────────┬────────┘  └───────────┘  │
└────────────────────┼─────────────────────┼──────────────────────────┘
                     │                     │
              HTTPS/HTTP              WSS/WS
                     │                     │
┌────────────────────┼─────────────────────┼──────────────────────────┐
│                    │     SERVER (FastAPI) │                          │
│              ┌─────▼──────┐    ┌─────────▼────────┐                │
│              │   Routers   │    │  WebSocket Handler│                │
│              │  /auth/*    │    │     /ws           │                │
│              │  /convs/*   │    │    (events.py)    │                │
│              │  /contacts  │    └─────────┬────────┘                │
│              │  /users/*   │              │                          │
│              └─────┬──────┘    ┌─────────▼────────┐                │
│                    │           │ Connection Manager │                │
│              ┌─────▼───────────▼─────────┬────────┘                │
│              │      SQLAlchemy (Async)    │                          │
│              └─────────────┬──────────────┘                          │
│                            │                                         │
│                    ┌───────▼───────┐                                 │
│                    │  SQLite (DB)  │                                 │
│                    └───────────────┘                                 │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

### Frontend

| Library | Version | Purpose |
|---------|---------|---------|
| Next.js | 16.2 | React framework (App Router) |
| React | 19.2 | UI library |
| TypeScript | 5.x | Type safety |
| Tailwind CSS | 4.x | Utility-first styling |
| Zustand | 5.0 | Global state management |
| lucide-react | 1.27 | Icon system |

### Backend

| Library | Version | Purpose |
|---------|---------|---------|
| FastAPI | 0.104+ | Async web framework |
| SQLAlchemy | 2.0+ | Async ORM |
| aiosqlite | 0.19+ | Async SQLite driver |
| Pydantic | 2.5+ | Data validation |
| python-jose | 3.3+ | JWT encode/decode |
| uvicorn | 0.24+ | ASGI server |

---

## Features

### Fully Implemented

| Feature | Details |
|---------|---------|
| **Authentication** | Phone-based registration with OTP verification (mock: `123456`), JWT sessions persisted in localStorage |
| **Real-time Messaging** | WebSocket with optimistic delivery, server confirmation, and automatic reconnection with exponential backoff |
| **Delivery Receipts** | Three-state status tracking: sent, delivered, read — with monotonic transitions |
| **Typing Indicators** | Real-time typing start/stop with 3-second auto-timeout |
| **Online Presence** | Live online/offline status with 10-second grace period before marking offline |
| **Direct Messages** | 1:1 conversations with DM deduplication (existing DM returned instead of creating duplicate) |
| **Group Conversations** | Create groups, add/remove members, admin/member roles, last-admin protection |
| **Contact Management** | Add, remove, and search contacts |
| **User Search** | Search by display name, username, or phone number |
| **Infinite Scroll** | Cursor-based pagination for message history |
| **Dark/Light Theme** | Toggle between themes via CSS custom properties |
| **Toast Notifications** | Non-intrusive notifications for messages in inactive conversations |
| **Session Persistence** | JWT restored from localStorage on page reload |
| **Seed Data** | 8 users, 6 conversations, 123+ messages with varied read states |

### Placeholder (UI Only)

- Voice/video calls
- Stories
- File attachments
- Emoji picker
- Linked devices

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and npm
- **Python** 3.11+
- **Git**

### Installation

```bash
# Clone the repository
git clone https://github.com/VahantSharma/Signal-clone.git
cd Signal-clone
```

### Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv .venv

# Activate virtual environment
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env

# Start the server (auto-seeds database on first run)
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
cp .env.example .env.local

# Start the development server
npm run dev
```

### Verify

| Endpoint | URL | Expected Response |
|----------|-----|-------------------|
| Frontend | http://localhost:3000 | Application UI |
| Backend Health | http://localhost:8000/health | `{"status":"ok"}` |
| API Docs | http://localhost:8000/docs | Swagger UI |

---

## Environment Configuration

### Frontend (`frontend/.env.local`)

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | REST API base URL |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost:8000` | WebSocket base URL (appends `/ws` automatically) |

> These are public build-time values inlined into the browser bundle. Use `https://` and `wss://` for production deployments behind TLS.

### Backend (`backend/.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `APP_NAME` | `Signal Clone` | Application name |
| `APP_VERSION` | `1.0.0` | Version string |
| `DEBUG` | `true` | Enables API docs, auto-reload, verbose errors |
| `DATABASE_URL` | `sqlite+aiosqlite:///./signal_clone.db` | SQLite connection string |
| `JWT_SECRET` | `signal-clone-dev-secret...` | HMAC-SHA256 signing key |
| `JWT_ALGORITHM` | `HS256` | JWT algorithm |
| `JWT_EXPIRE_MINUTES` | `4320` (3 days) | Token TTL |
| `OTP_FIXED_CODE` | `123456` | Mock OTP code |
| `WS_GRACE_PERIOD_SECONDS` | `10` | Offline grace period |
| `CORS_ORIGINS` | `["http://localhost:3000"]` | Allowed CORS origins |
| `SEED_ON_STARTUP` | `true` | Auto-seed database if empty |

---

## API Reference

### Authentication

| Method | Endpoint | Body | Response |
|--------|----------|------|----------|
| `POST` | `/auth/register` | `{phone_number, username, display_name}` | `User` |
| `POST` | `/auth/otp/request` | `{phone_number}` | `{message}` |
| `POST` | `/auth/otp/verify` | `{phone_number, otp_code}` | `{access_token, token_type, user}` |
| `POST` | `/auth/logout` | — | `{message}` |
| `GET` | `/auth/me` | — | `User` |

### Conversations

| Method | Endpoint | Body / Params | Response |
|--------|----------|---------------|----------|
| `GET` | `/conversations` | — | `Conversation[]` (with last_message, unread_count, peer_user) |
| `POST` | `/conversations` | `{type, name?, member_user_ids}` | `Conversation` |
| `GET` | `/conversations/{id}` | — | `ConversationDetail` (with members) |
| `GET` | `/conversations/{id}/messages` | `?before_message_id=&limit=30` | `{messages, has_more, oldest_message_id}` |
| `POST` | `/conversations/{id}/members` | `{user_id}` | `{message}` (admin only) |
| `DELETE` | `/conversations/{id}/members/{uid}` | — | `{message}` |

### Contacts

| Method | Endpoint | Body | Response |
|--------|----------|------|----------|
| `GET` | `/contacts` | — | `Contact[]` |
| `POST` | `/contacts` | `{contact_user_id, nickname?}` | `Contact` |
| `DELETE` | `/contacts/{id}` | — | `{message}` |

### Users

| Method | Endpoint | Params | Response |
|--------|----------|--------|----------|
| `GET` | `/users/search` | `?q=` | `User[]` |

---

## WebSocket Protocol

Connect to `ws://localhost:8000/ws`. The first message must be an auth event.

### Client Events (Client -> Server)

| Event | Fields | Description |
|-------|--------|-------------|
| `auth` | `token` | Authenticate the connection |
| `message:send` | `conversation_id, content, client_temp_id` | Send a message |
| `typing:start` | `conversation_id` | User started typing |
| `typing:stop` | `conversation_id` | User stopped typing |
| `message:read` | `conversation_id, up_to_message_id` | Mark messages as read |
| `message:status_update:batch` | `message_ids, status` | Batch status update |

### Server Events (Server -> Client)

| Event | Fields | Description |
|-------|--------|-------------|
| `auth:success` | `user_id` | Authentication confirmed |
| `auth:failed` | `reason` | Authentication rejected |
| `message:new` | `message, client_temp_id` | New message broadcast |
| `typing:update` | `conversation_id, user_id, is_typing` | Typing indicator |
| `presence:update` | `user_id, is_online, last_seen_at` | Online/offline status |
| `conversation:updated` | `conversation_id, last_message, updated_at` | Conversation list reorder |
| `message:status_update:batch` | `message_ids, status, user_id` | Delivery/read receipt |
| `error` | `message` | Error notification |

---

## Database Schema

```
users
├── id (PK)
├── phone_number (unique)
├── username (unique)
├── display_name
├── avatar_url
├── status_message
├── is_online
├── last_seen_at
└── created_at

contacts
├── id (PK)
├── owner_id (FK → users)
├── contact_user_id (FK → users)
├── nickname
└── created_at

conversations
├── id (PK)
├── type (direct | group)
├── name
├── avatar_url
├── created_by (FK → users)
├── created_at
└── updated_at

conversation_members
├── id (PK)
├── conversation_id (FK → conversations)
├── user_id (FK → users)
├── role (admin | member)
├── last_read_message_id (FK → messages)
├── is_muted
├── left_at
└── joined_at

messages
├── id (PK)
├── conversation_id (FK → conversations)
├── sender_id (FK → users)
├── content
├── created_at
├── edited_at
├── deleted_at
└── client_temp_id

message_statuses
├── id (PK)
├── message_id (FK → messages)
├── user_id (FK → users)
├── status (sent | delivered | read)
└── updated_at
```

---

## Project Structure

```
Signal-clone/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI app factory + lifespan
│   │   ├── config.py               # Pydantic Settings
│   │   ├── database.py             # Async SQLAlchemy engine
│   │   ├── dependencies.py         # Auth + conversation member guards
│   │   ├── seed.py                 # Deterministic database seeder
│   │   ├── models/                 # SQLAlchemy ORM models
│   │   ├── schemas/                # Pydantic request/response models
│   │   ├── routers/                # REST API endpoints
│   │   ├── services/               # JWT + OTP logic
│   │   └── websocket/              # WS handler + event definitions
│   ├── requirements.txt
│   └── run.py
├── frontend/
│   └── src/
│       ├── app/                    # Next.js App Router
│       │   ├── layout.tsx          # Root layout
│       │   ├── page.tsx            # Entry point
│       │   └── globals.css         # Design system
│       ├── components/             # React components
│       │   ├── auth/               # AuthGate, LoginFlow
│       │   ├── AppShell.tsx        # Main orchestrator
│       │   ├── ChatHeader.tsx
│       │   ├── MessageBubble.tsx
│       │   ├── ConversationListItem.tsx
│       │   ├── SettingsPanel.tsx
│       │   ├── GroupInfoPanel.tsx
│       │   ├── NewGroupModal.tsx
│       │   ├── ComposePanel.tsx
│       │   ├── Stories.tsx
│       │   └── ...
│       ├── hooks/                  # Custom React hooks
│       │   ├── useWebSocket.ts
│       │   ├── useMessageLoader.ts
│       │   ├── useTypingIndicator.ts
│       │   └── useConversationSearch.ts
│       └── lib/                    # Core utilities
│           ├── types.ts            # TypeScript interfaces
│           ├── api.ts              # REST client
│           ├── store.ts            # Zustand state
│           └── ws.ts               # WebSocket singleton
├── .gitignore
└── README.md
```

---

## Demo Credentials

The database seeds automatically on first startup when `SEED_ON_STARTUP=true`.

| User | Phone | Status |
|------|-------|--------|
| Alice Smith | `1234` | Online |
| Bob Jones | `2345` | Offline (2h ago) |
| Carol White | `+15551234569` | Online |
| Dave Wilson | `+15551234570` | Offline (30m ago) |
| Eve Davis | `+15551234571` | Online |
| Frank Miller | `+15551234572` | Offline (3d ago) |
| Grace Lee | `+15551234573` | Offline (1d ago) |
| Hank Brown | `+15551234574` | Offline (5h ago) |

**OTP Code:** `123456` (fixed for all users)

### Pre-seeded Conversations

| Conversation | Type | Members | Messages |
|-------------|------|---------|----------|
| Alice ↔ Bob | Direct | 2 | 20 |
| Alice ↔ Carol | Direct | 2 | 18 |
| Carol ↔ Dave | Direct | 2 | 15 |
| Eve ↔ Frank | Direct | 2 | 25 |
| Project Alpha | Group | 5 | 25 |
| Design Team | Group | 4 | 20 |

---

## Architecture Decisions

### Why These Choices

| Decision | Rationale |
|----------|-----------|
| **SQLite over PostgreSQL** | Zero-config setup for demo; async via aiosqlite; sufficient for assessment scale |
| **Zustand over Redux** | Minimal boilerplate; built-in selectors prevent unnecessary re-renders; no providers |
| **WebSocket over SSE** | Bidirectional communication required for typing indicators and real-time send |
| **Cursor pagination** | Stable under concurrent inserts; no offset drift; `has_more` flag for infinite scroll |
| **Optimistic updates** | Messages appear instantly; `client_temp_id` reconciles with server-assigned ID |
| **High-water-mark reads** | Single `last_read_message_id` per user per conversation instead of per-message tracking |
| **Discriminated union events** | Type-safe WebSocket protocol; Pydantic v2 routes to correct model via `type` field |
| **Grace period offline** | 10-second delay before marking offline prevents flapping on unstable connections |

### Trade-offs Acknowledged

- **N+1 queries** in conversation list: Acceptable at demo scale; production would use window functions
- **No refresh tokens**: JWT stored in localStorage; 3-day TTL as compromise
- **No encryption**: Explicitly mocked; UI language does not claim E2E encryption
- **Single-server**: No horizontal scaling; WebSocket state is in-memory

---

## Known Limitations

- **SQLite** is not suitable for production workloads requiring concurrent writes
- **JWT in localStorage** is vulnerable to XSS; httpOnly cookies recommended for production
- **No message editing/deletion UI** — soft-delete field exists but is not exposed
- **No push notifications** — users must be actively viewing the app
- **Stories and calls** are local UI placeholders without backend persistence
- **Search** is simple LIKE matching; production would use full-text search (FTS5/Meilisearch)
- **No rate limiting** on auth endpoints or WebSocket connections

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'feat: add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

<div align="center">

**Built with precision. Engineered for scale.**

</div>
