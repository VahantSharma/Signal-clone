// ═══════════════════════════════════════════════════════════════════════════
// API Client — typed fetch wrapper for the FastAPI backend
// Base URL: http://localhost:8000
// Auth: Bearer JWT from localStorage
// ═══════════════════════════════════════════════════════════════════════════

import type {
  User, Conversation, ConversationDetail,
  MessageCursorResponse, Contact, TokenResponse,
} from "./types";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── Low-level fetch helper ────────────────────────────────────────────────

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, ...init } = options;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> ?? {}),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {/* ignore */}
    throw new ApiError(res.status, detail);
  }

  // 204 No Content
  if (res.status === 204) return undefined as unknown as T;

  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// ── Token helpers ──────────────────────────────────────────────────────────

const TOKEN_KEY = "signal_jwt";

export const tokenStore = {
  get: (): string | null => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
  },
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// ── Auth ───────────────────────────────────────────────────────────────────

export const authApi = {
  register: (body: { phone_number: string; username: string; display_name: string }) =>
    request<User>("/auth/register", { method: "POST", body: JSON.stringify(body) }),

  requestOtp: (phone_number: string) =>
    request<{ message: string }>("/auth/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone_number }),
    }),

  verifyOtp: (phone_number: string, otp_code: string) =>
    request<TokenResponse>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ phone_number, otp_code }),
    }),

  me: (token: string) =>
    request<User>("/auth/me", { token }),

  logout: (token: string) =>
    request<{ message: string }>("/auth/logout", { method: "POST", token }),
};

// ── Conversations ─────────────────────────────────────────────────────────

export const conversationsApi = {
  list: (token: string) =>
    request<Conversation[]>("/conversations", { token }),

  create: (token: string, body: { type: "direct" | "group"; name?: string; member_user_ids: number[] }) =>
    request<Conversation>("/conversations", { method: "POST", token, body: JSON.stringify(body) }),

  get: (token: string, id: number) =>
    request<ConversationDetail>(`/conversations/${id}`, { token }),

  getMessages: (token: string, id: number, params?: { before_message_id?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.before_message_id) qs.set("before_message_id", String(params.before_message_id));
    if (params?.limit) qs.set("limit", String(params.limit));
    const query = qs.toString() ? `?${qs}` : "";
    return request<MessageCursorResponse>(`/conversations/${id}/messages${query}`, { token });
  },

  addMember: (token: string, convId: number, userId: number) =>
    request<{ message: string }>(`/conversations/${convId}/members`, {
      method: "POST", token, body: JSON.stringify({ user_id: userId }),
    }),

  removeMember: (token: string, convId: number, userId: number) =>
    request<{ message: string }>(`/conversations/${convId}/members/${userId}`, {
      method: "DELETE", token,
    }),
};

// ── Contacts ───────────────────────────────────────────────────────────────

export const contactsApi = {
  list: (token: string) =>
    request<Contact[]>("/contacts", { token }),

  add: (token: string, contact_user_id: number) =>
    request<Contact>("/contacts", {
      method: "POST", token, body: JSON.stringify({ contact_user_id }),
    }),

  remove: (token: string, id: number) =>
    request<void>(`/contacts/${id}`, { method: "DELETE", token }),
};

// ── Users ──────────────────────────────────────────────────────────────────

export const usersApi = {
  // Backend endpoint: GET /users/search?q=<query>
  search: (token: string, q: string) =>
    request<User[]>(`/users/search?q=${encodeURIComponent(q)}`, { token }),
};
