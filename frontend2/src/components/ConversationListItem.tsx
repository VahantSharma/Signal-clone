"use client";

// ═══════════════════════════════════════════════════════════════════════════
// ConversationListItem — single row in the Signal conversation list
// Matches Signal Desktop: 72px row, 48px avatar, name/preview/timestamp
// ═══════════════════════════════════════════════════════════════════════════

import type { Conversation } from "@/lib/types";

interface Props {
  conversation: Conversation;
  displayName: string;
  displayInitials: string;
  isActive?: boolean;
  myId?: number;
  onClick?: () => void;
}

// Consistent avatar color palette
function avatarColor(name: string): string {
  const palette = [
    "#5B8AF0", "#E05B8A", "#5BE09A", "#E0A05B",
    "#9B5BE0", "#5BB4E0", "#E07B5B", "#5BE0C8",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

function DeliveredIcon({ read }: { read?: boolean }) {
  const color = read ? "#3A76F0" : "var(--text-muted)";
  return (
    <svg width="16" height="12" viewBox="0 0 16 12" fill="none" style={{ flexShrink: 0 }}>
      <path d="M1 6l3.5 4L11 2" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 6l3.5 4L15 2" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    const h = d.getHours(), m = d.getMinutes();
    return `${h % 12 || 12}:${m.toString().padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  }
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" });
}

export default function ConversationListItem({
  conversation,
  displayName,
  displayInitials,
  isActive = false,
  myId,
  onClick,
}: Props) {
  const { last_message, unread_count, peer_user, type } = conversation;
  const isOnline = type === "direct" ? (peer_user?.is_online ?? false) : false;
  const isOwnLastMessage = last_message?.sender_id === myId;
  const timestampStr = formatShortTime(last_message?.created_at || conversation.updated_at);

  return (
    <button
      className={`conv-item ${isActive ? "active" : ""}`}
      onClick={onClick}
    >
      {/* Avatar */}
      <div style={{ position: "relative", flexShrink: 0 }}>
        <div
          className="avatar"
          style={{ background: avatarColor(displayName) }}
        >
          {displayInitials}
        </div>
        {isOnline && <div className="online-dot" />}
      </div>

      {/* Content */}
      <div className="conv-content">
        <div className="conv-name-row">
          <span className="conv-name">{displayName}</span>
          <span className={`conv-timestamp ${unread_count > 0 ? "unread" : ""}`}>
            {timestampStr}
          </span>
        </div>

        <div className="conv-preview-row">
          {/* Delivered tick for own last messages */}
          {isOwnLastMessage && (
            <DeliveredIcon read={unread_count === 0} />
          )}
          <span className="conv-preview">
            {last_message
              ? (type === "group" && !isOwnLastMessage && last_message.sender_name
                  ? `${last_message.sender_name}: ${last_message.content}`
                  : last_message.content)
              : "No messages yet"}
          </span>
          {unread_count > 0 && (
            <div className="unread-badge">{unread_count}</div>
          )}
        </div>
      </div>
    </button>
  );
}
