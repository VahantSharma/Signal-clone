// ═══════════════════════════════════════════════════════════════════════════
// DEAD CODE — static mock data no longer imported by any production path.
//
// All conversations, messages, and user data now come from the FastAPI backend
// via the live API client in src/lib/api.ts and the Zustand store in store.ts.
//
// This file is retained only as a reference/dev fixture.
// If you need to import it for a test or Storybook story, do so explicitly.
// Do NOT import from this file in app components.
// ═══════════════════════════════════════════════════════════════════════════

export interface Conversation {
  id: string;
  name: string;
  avatarInitials: string;
  lastMessage: string;
  timestamp: string;
  unreadCount: number;
  isOnline: boolean;
  isNoteToSelf?: boolean;
}

export interface Message {
  id: string;
  content: string;
  senderId: string;
  createdAt: string;
  status?: "sent" | "delivered" | "read";
}

// ── Current logged-in user ────────────────────────────────────────────────
export const CURRENT_USER_ID = "alice";

// ── Conversations ─────────────────────────────────────────────────────────
export const mockConversations: Conversation[] = [
  {
    id: "nts",
    name: "Note to Self",
    avatarInitials: "NS",
    lastMessage: "this is great",
    timestamp: "1m",
    unreadCount: 0,
    isOnline: false,
    isNoteToSelf: true,
  },
  {
    id: "1",
    name: "Bob Jones",
    avatarInitials: "BJ",
    lastMessage: "👍 See you then!",
    timestamp: "9:05 AM",
    unreadCount: 4,
    isOnline: false,
  },
  {
    id: "2",
    name: "Carol White",
    avatarInitials: "CW",
    lastMessage: "Check the shared drive, I uploaded it this morning",
    timestamp: "Yesterday",
    unreadCount: 0,
    isOnline: true,
  },
  {
    id: "3",
    name: "Project Alpha",
    avatarInitials: "PA",
    lastMessage: "Nope, I'm good",
    timestamp: "Yesterday",
    unreadCount: 0,
    isOnline: false,
  },
  {
    id: "4",
    name: "Dave Wilson",
    avatarInitials: "DW",
    lastMessage: "Running 10 min late, be there soon",
    timestamp: "Mon",
    unreadCount: 2,
    isOnline: false,
  },
];

// ── Messages for conversation "1" (Bob Jones) ────────────────────────────
// Timestamps designed to exercise grouping + date separators
export const mockMessages: Message[] = [
  // ── Yesterday
  {
    id: "1",
    content: "Did you see the new design?",
    senderId: "bob",
    createdAt: "2026-07-26T10:00:00Z",
  },
  {
    id: "2",
    content: "Yeah looks great! Love the new color palette",
    senderId: "alice",
    createdAt: "2026-07-26T10:02:00Z",
    status: "read",
  },

  // ── Today — grouped messages (bob, tight sequence)
  {
    id: "3",
    content: "Morning!",
    senderId: "bob",
    createdAt: "2026-07-27T09:00:00Z",
  },
  {
    id: "4",
    content: "Ready for the standup?",
    senderId: "bob",
    createdAt: "2026-07-27T09:00:05Z",
  },
  {
    id: "5",
    content: "Start without me, back in 2 min",
    senderId: "bob",
    createdAt: "2026-07-27T09:00:10Z",
  },

  // ── alice replies
  {
    id: "6",
    content: "Yeah give me 5 min",
    senderId: "alice",
    createdAt: "2026-07-27T09:01:00Z",
    status: "delivered",
  },

  // ── bob single
  {
    id: "7",
    content: "No rush 😊",
    senderId: "bob",
    createdAt: "2026-07-27T09:01:30Z",
  },

  // ── alice grouped
  {
    id: "8",
    content: "Hey quick question about the API",
    senderId: "alice",
    createdAt: "2026-07-27T11:00:00Z",
    status: "read",
  },
  {
    id: "9",
    content: "Is the auth endpoint live yet?",
    senderId: "alice",
    createdAt: "2026-07-27T11:00:03Z",
    status: "read",
  },
  {
    id: "10",
    content: "Need it for the frontend integration",
    senderId: "alice",
    createdAt: "2026-07-27T11:00:08Z",
    status: "delivered",
  },

  // ── bob replies
  {
    id: "11",
    content: "Yeah it's live! Pushed it this morning",
    senderId: "bob",
    createdAt: "2026-07-27T11:05:00Z",
  },
  {
    id: "12",
    content: "👍 See you then!",
    senderId: "bob",
    createdAt: "2026-07-27T11:05:04Z",
  },
];

// ── Messages for Note to Self ─────────────────────────────────────────────
export const noteToSelfMessages: Message[] = [
  {
    id: "nts1",
    content: "hello",
    senderId: "alice",
    createdAt: "2026-07-27T07:54:00Z",
    status: "read",
  },
  {
    id: "nts2",
    content: "hi how are u",
    senderId: "alice",
    createdAt: "2026-07-27T07:54:10Z",
    status: "read",
  },
  {
    id: "nts3",
    content: "this is great",
    senderId: "alice",
    createdAt: "2026-07-27T07:55:00Z",
    status: "delivered",
  },
];
