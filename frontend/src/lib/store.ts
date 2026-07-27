// ═══════════════════════════════════════════════════════════════════════════
// Zustand Global Store — single source of truth for all app state
//
// Slices:
//   auth        — current user, JWT token, login/logout
//   conversations — list + active conversation + typing indicators
//   messages    — per-conversation message lists
//   presence    — online/offline user status
//   ui          — toast notifications, modals, panels
// ═══════════════════════════════════════════════════════════════════════════

import { create } from "zustand";
import { tokenStore } from "./api";
import type { User, Conversation, Message, Contact, MessageStatus } from "./types";

// ── Toast ──────────────────────────────────────────────────────────────────

export interface Toast {
  id: string;
  type: "message" | "error" | "success" | "info";
  title: string;
  body?: string;
  convId?: number;
}

// ── Store shape ────────────────────────────────────────────────────────────

interface AppState {
  // ── Auth ────────────────────────────────────────────────────────────────
  token: string | null;
  currentUser: User | null;
  setAuth: (token: string, user: User) => void;
  clearAuth: () => void;

  // ── Conversations ────────────────────────────────────────────────────────
  conversations: Conversation[];
  activeConvId: number | null;
  setConversations: (convs: Conversation[]) => void;
  upsertConversation: (conv: Conversation) => void;
  setActiveConv: (id: number | null) => void;
  markRead: (convId: number) => void;
  updateLastMessage: (convId: number, msg: Message) => void;

  // ── Typing indicators ────────────────────────────────────────────────────
  typingUsers: Record<number, Set<number>>; // convId → Set<userId>
  setTyping: (convId: number, userId: number, isTyping: boolean) => void;

  // ── Messages ─────────────────────────────────────────────────────────────
  messages: Record<number, Message[]>; // convId → messages (oldest-first)
  hasMore: Record<number, boolean>;
  setMessages: (convId: number, msgs: Message[], hasMore: boolean) => void;
  prependMessages: (convId: number, msgs: Message[], hasMore: boolean) => void;
  appendMessage: (convId: number, msg: Message) => void;
  confirmMessage: (convId: number, clientTempId: string, serverMsg: Message) => void;
  updateMessageStatus: (messageIds: number[], status: MessageStatus) => void;

  // ── Presence ──────────────────────────────────────────────────────────────
  onlineUsers: Set<number>;
  setUserOnline: (userId: number, online: boolean) => void;

  // ── Contacts ─────────────────────────────────────────────────────────────
  contacts: Contact[];
  setContacts: (contacts: Contact[]) => void;

  // ── UI ───────────────────────────────────────────────────────────────────
  toasts: Toast[];
  addToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;

  showNewGroup: boolean;
  setShowNewGroup: (v: boolean) => void;

  showGroupInfo: boolean;
  setShowGroupInfo: (v: boolean) => void;

  theme: "light" | "dark";
  setTheme: (t: "light" | "dark") => void;

  wsConnected: boolean;
  setWsConnected: (v: boolean) => void;
}

// ── Store implementation ───────────────────────────────────────────────────

export const useStore = create<AppState>((set, get) => ({
  // ── Auth ──────────────────────────────────────────────────────────────────
  token: null,
  currentUser: null,

  setAuth: (token, user) => {
    tokenStore.set(token);
    set({ token, currentUser: user });
  },

  clearAuth: () => {
    tokenStore.clear();
    set({
      token: null,
      currentUser: null,
      conversations: [],
      messages: {},
      contacts: [],
      activeConvId: null,
      onlineUsers: new Set(),
    });
  },

  // ── Conversations ──────────────────────────────────────────────────────────
  conversations: [],
  activeConvId: null,

  setConversations: (convs) => set({ conversations: convs }),

  upsertConversation: (conv) => {
    const existing = get().conversations;
    const idx = existing.findIndex(c => c.id === conv.id);
    if (idx >= 0) {
      const updated = [...existing];
      updated[idx] = { ...updated[idx], ...conv };
      set({ conversations: updated.sort((a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      )});
    } else {
      set({ conversations: [conv, ...existing] });
    }
  },

  setActiveConv: (id) => set({ activeConvId: id, showGroupInfo: false }),

  markRead: (convId) => {
    set(state => ({
      conversations: state.conversations.map(c =>
        c.id === convId ? { ...c, unread_count: 0 } : c
      ),
    }));
  },

  updateLastMessage: (convId, msg) => {
    set(state => ({
      conversations: state.conversations
        .map(c => c.id === convId
          ? {
              ...c,
              last_message: {
                content: msg.content,
                sender_id: msg.sender_id,
                sender_name: msg.sender_name ?? "",
                created_at: msg.created_at,
              },
              updated_at: msg.created_at,
              // Use state snapshot (not get()) to avoid stale-closure race:
              // increment unread only if this conv is not currently active
              // and the message is from someone other than the current user.
              unread_count: c.id !== state.activeConvId && msg.sender_id !== state.currentUser?.id
                ? c.unread_count + 1
                : c.unread_count,
            }
          : c
        )
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
    }));
  },

  // ── Typing ────────────────────────────────────────────────────────────────
  typingUsers: {},

  setTyping: (convId, userId, isTyping) => {
    set(state => {
      const existing = state.typingUsers[convId] ?? new Set<number>();
      const updated = new Set(existing);
      if (isTyping) {
        updated.add(userId);
      } else {
        updated.delete(userId);
      }
      return { typingUsers: { ...state.typingUsers, [convId]: updated } };
    });
  },

  // ── Messages ──────────────────────────────────────────────────────────────
  messages: {},
  hasMore: {},

  setMessages: (convId, msgs, hasMore) => {
    set(state => ({
      messages: { ...state.messages, [convId]: [...msgs].reverse() },
      hasMore: { ...state.hasMore, [convId]: hasMore },
    }));
  },

  prependMessages: (convId, msgs, hasMore) => {
    set(state => {
      const existing = state.messages[convId] ?? [];
      const reversed = [...msgs].reverse();
      // Deduplicate by id
      const existingIds = new Set(existing.map(m => m.id));
      const newMsgs = reversed.filter(m => !existingIds.has(m.id));
      return {
        messages: { ...state.messages, [convId]: [...newMsgs, ...existing] },
        hasMore: { ...state.hasMore, [convId]: hasMore },
      };
    });
  },

  appendMessage: (convId, msg) => {
    set(state => {
      const existing = state.messages[convId] ?? [];
      // Avoid duplicate
      if (existing.some(m => m.id === msg.id)) return {};
      return { messages: { ...state.messages, [convId]: [...existing, msg] } };
    });
  },

  confirmMessage: (convId, clientTempId, serverMsg) => {
    set(state => {
      const existing = state.messages[convId] ?? [];
      const idx = existing.findIndex(m => m.client_temp_id === clientTempId && m.pending);
      if (idx >= 0) {
        const updated = [...existing];
        updated[idx] = serverMsg;
        return { messages: { ...state.messages, [convId]: updated } };
      }
      // Not found as pending — just append if not duplicate
      if (existing.some(m => m.id === serverMsg.id)) return {};
      return { messages: { ...state.messages, [convId]: [...existing, serverMsg] } };
    });
  },

  updateMessageStatus: (messageIds, status) => {
    set(state => {
      const idSet = new Set(messageIds);
      const updated: Record<number, Message[]> = {};
      for (const [convIdStr, msgs] of Object.entries(state.messages)) {
        const convId = Number(convIdStr);
        updated[convId] = msgs.map(m =>
          idSet.has(m.id) ? { ...m, status_summary: status } : m
        );
      }
      return { messages: updated };
    });
  },

  // ── Presence ──────────────────────────────────────────────────────────────
  onlineUsers: new Set(),

  setUserOnline: (userId, online) => {
    set(state => {
      const updated = new Set(state.onlineUsers);
      if (online) updated.add(userId); else updated.delete(userId);

      // Also update peer_user in conversations
      const updatedConvs = state.conversations.map(c =>
        c.peer_user?.id === userId
          ? { ...c, peer_user: { ...c.peer_user!, is_online: online } }
          : c
      );

      return { onlineUsers: updated, conversations: updatedConvs };
    });
  },

  // ── Contacts ──────────────────────────────────────────────────────────────
  contacts: [],
  setContacts: (contacts) => set({ contacts }),

  // ── UI ─────────────────────────────────────────────────────────────────────
  toasts: [],

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random()}`;
    set(state => ({ toasts: [...state.toasts, { ...toast, id }] }));
    // Auto-remove after 5s
    setTimeout(() => get().removeToast(id), 5000);
  },

  removeToast: (id) =>
    set(state => ({ toasts: state.toasts.filter(t => t.id !== id) })),

  showNewGroup: false,
  setShowNewGroup: (v) => set({ showNewGroup: v }),

  showGroupInfo: false,
  setShowGroupInfo: (v) => set({ showGroupInfo: v }),

  theme: "light",
  setTheme: (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    set({ theme });
  },

  wsConnected: false,
  setWsConnected: (v) => set({ wsConnected: v }),
}));
