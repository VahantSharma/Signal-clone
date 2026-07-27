// ═══════════════════════════════════════════════════════════════════════════
// Shared TypeScript types — mirrors the backend Pydantic schemas exactly
// ═══════════════════════════════════════════════════════════════════════════

export interface User {
  id: number;
  phone_number: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  status_message: string | null;
  is_online: boolean;
  last_seen_at: string | null;
  created_at: string;
}

export type MessageStatus = "sent" | "delivered" | "read";

export interface Message {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name?: string;
  content: string;
  created_at: string;
  client_temp_id?: string;
  status_summary?: MessageStatus | null;
  // Local-only (optimistic)
  pending?: boolean;
  failed?: boolean;
}

export interface MessagePreview {
  content: string;
  sender_id: number;
  sender_name: string;
  created_at: string;
}

export interface UserPreview {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_online: boolean;
  last_seen_at: string | null;
}

export interface ConversationMember {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: "admin" | "member";
  is_online: boolean;
  last_seen_at: string | null;
  joined_at: string;
}

export interface Conversation {
  id: number;
  type: "direct" | "group";
  name: string | null;
  avatar_url: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  last_message: MessagePreview | null;
  unread_count: number;
  peer_user: UserPreview | null;
  // Locally tracked
  typing_user_ids?: number[];
}

export interface ConversationDetail extends Conversation {
  members: ConversationMember[];
}

export interface Contact {
  id: number;
  contact_user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  nickname: string | null;
  created_at: string;
}

// ── WebSocket event types (client → server) ──────────────────────────────

export interface WsAuthEvent {
  type: "auth";
  token: string;
}
export interface WsMessageSendEvent {
  type: "message:send";
  conversation_id: number;
  content: string;
  client_temp_id: string;
}
export interface WsTypingStartEvent {
  type: "typing:start";
  conversation_id: number;
}
export interface WsTypingStopEvent {
  type: "typing:stop";
  conversation_id: number;
}
export interface WsMessageReadEvent {
  type: "message:read";
  conversation_id: number;
  up_to_message_id: number;
}

// ── WebSocket event types (server → client) ──────────────────────────────

export interface WsAuthSuccess { type: "auth:success"; user_id: number; }
export interface WsAuthFailed { type: "auth:failed"; reason: string; }
export interface WsMessageNew { type: "message:new"; message: Message; client_temp_id: string | null; }
export interface WsTypingUpdate { type: "typing:update"; conversation_id: number; user_id: number; is_typing: boolean; }
export interface WsPresenceUpdate { type: "presence:update"; user_id: number; is_online: boolean; last_seen_at: string | null; }
export interface WsConversationUpdated { type: "conversation:updated"; conversation_id: number; last_message: Message; updated_at: string; }
export interface WsStatusUpdateBatch { type: "message:status_update:batch"; message_ids: number[]; status: MessageStatus; user_id: number; }
export interface WsError { type: "error"; message: string; }

export type WsServerEvent =
  | WsAuthSuccess
  | WsAuthFailed
  | WsMessageNew
  | WsTypingUpdate
  | WsPresenceUpdate
  | WsConversationUpdated
  | WsStatusUpdateBatch
  | WsError;

// ── API response wrappers ──────────────────────────────────────────────────

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface MessageCursorResponse {
  messages: Message[];
  has_more: boolean;
  oldest_message_id: number | null;
}
