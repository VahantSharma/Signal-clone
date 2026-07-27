"use client";

// ═══════════════════════════════════════════════════════════════════════════
// ChatHeader — header bar for the active conversation pane
// Matches Signal Desktop: avatar + name + subtitle | search + call + group info
// ═══════════════════════════════════════════════════════════════════════════

import { Search, MoreHorizontal, Phone, Video, Users } from "lucide-react";

interface ChatHeaderProps {
  name: string;
  avatarInitials: string;
  subtitle: string;
  isNoteToSelf?: boolean;
  avatarColor?: string;
  isGroup?: boolean;
  isOnline?: boolean;
  onHeaderClick?: () => void;
  onUnavailable?: (feature: string) => void;
}

export default function ChatHeader({
  name,
  avatarInitials,
  subtitle,
  isNoteToSelf = false,
  avatarColor = "#3A76F0",
  isGroup = false,
  isOnline = false,
  onHeaderClick,
  onUnavailable,
}: ChatHeaderProps) {
  return (
    <div className="chat-header">
      {/* ── Left: avatar + name + subtitle ──────────────────────────────── */}
      <div
        className="chat-header-left"
        onClick={onHeaderClick}
        style={{ cursor: isGroup ? "pointer" : "default" }}
      >
        <div style={{ position: "relative", flexShrink: 0 }}>
          {isNoteToSelf ? (
            <div
              style={{
                width: 36, height: 36, borderRadius: "50%",
                background: "var(--accent)",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
          ) : (
            <div
              className="avatar avatar-sm"
              style={{ background: avatarColor, flexShrink: 0 }}
            >
              {avatarInitials}
            </div>
          )}
          {isOnline && !isGroup && !isNoteToSelf && (
            <div className="online-dot" style={{ bottom: 0, right: 0 }} />
          )}
        </div>

        <div className="chat-header-info">
          <div className="chat-contact-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span>{name}</span>
            {isGroup && <Users size={14} color="var(--text-muted)" />}
          </div>
          <div className="chat-subtitle">{subtitle}</div>
        </div>
      </div>

      {/* ── Right: action icons ──────────────────────────────────────────── */}
      <div className="chat-header-actions">
        <button className="icon-btn" aria-label="Voice call" title="Voice call unavailable" onClick={() => onUnavailable?.("Voice calls")}>
          <Phone size={20} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" aria-label="Video call" title="Video calls unavailable" onClick={() => onUnavailable?.("Video calls")}>
          <Video size={20} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" aria-label="Search in conversation" title="Search unavailable" onClick={() => onUnavailable?.("Conversation search")}>
          <Search size={20} strokeWidth={1.75} />
        </button>
        {isGroup ? (
          <button
            className="icon-btn"
            aria-label="Group details"
            title="Group details & members"
            onClick={onHeaderClick}
          >
            <MoreHorizontal size={20} strokeWidth={1.75} />
          </button>
        ) : (
          <button className="icon-btn" aria-label="More options" title="More options">
            <MoreHorizontal size={20} strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  );
}
