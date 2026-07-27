"use client";

// ═══════════════════════════════════════════════════════════════════════════
// MessageBubble — renders a single message bubble matching Signal Desktop
//
// Signal's actual bubble style:
//   Outgoing: blue (#3A76F0), white text, rounded right tail
//   Incoming: white background, dark text, rounded left tail
//   Grouping: adjacent same-sender messages get flat corners on the tail side
//
// Timestamp + status ticks float inline at bottom-right of bubble
// ═══════════════════════════════════════════════════════════════════════════

import type { Message, MessageStatus } from "@/lib/types";

interface Props {
  message: Message;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isOwn: boolean;
  senderName?: string;
}

// ── Status tick SVGs (Signal-style compact checkmarks) ──────────────────────

function PendingIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2.5">
      <circle cx="12" cy="12" r="10" strokeDasharray="30 30" strokeLinecap="round">
        <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/>
      </circle>
    </svg>
  );
}

function SentIcon({ white }: { white?: boolean }) {
  const c = white ? "rgba(255,255,255,0.75)" : "var(--text-muted)";
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
      <path d="M1 5l3 3.5L12 1" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DeliveredIcon({ white }: { white?: boolean }) {
  const c = white ? "rgba(255,255,255,0.75)" : "var(--text-muted)";
  return (
    <svg width="17" height="10" viewBox="0 0 17 10" fill="none">
      <path d="M1 5l3 3.5L10 1" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5.5 5l3 3.5L15 1" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ReadIcon() {
  return (
    <svg width="17" height="10" viewBox="0 0 17 10" fill="none">
      <path d="M1 5l3 3.5L10 1" stroke="#3A76F0" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5.5 5l3 3.5L15 1" stroke="#3A76F0" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatusTick({ status, pending, isOwn }: { status?: MessageStatus | null; pending?: boolean; isOwn: boolean }) {
  if (!isOwn) return null;
  if (pending) return <PendingIcon />;
  switch (status) {
    case "sent": return <SentIcon white={isOwn} />;
    case "delivered": return <DeliveredIcon white={isOwn} />;
    case "read": return <ReadIcon />;
    default: return <SentIcon white={isOwn} />;
  }
}

function formatTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  return `${h % 12 || 12}:${m} ${ampm}`;
}

function getBorderRadius(isOwn: boolean, first: boolean, last: boolean): string {
  const F = "18px";
  const S = "4px";

  if (isOwn) {
    const tr = first && !last ? F : (!first && last ? S : !first && !last ? S : F);
    const br = first && !last ? S : (!first && last ? F : !first && !last ? S : S);
    return `${F} ${tr} ${br} ${F}`;
  } else {
    const tl = first && !last ? F : (!first && last ? S : !first && !last ? S : F);
    const bl = first && !last ? S : (!first && last ? F : !first && !last ? S : S);
    return `${tl} ${F} ${F} ${bl}`;
  }
}

export default function MessageBubble({
  message,
  isFirstInGroup,
  isLastInGroup,
  isOwn,
  senderName,
}: Props) {
  const borderRadius = getBorderRadius(isOwn, isFirstInGroup, isLastInGroup);
  const topPad = isFirstInGroup ? 8 : 2;

  return (
    <div
      className={`msg-row ${isOwn ? "outgoing" : "incoming"}`}
      style={{ paddingTop: topPad }}
    >
      <div
        className={`bubble ${isOwn ? "out" : "in"}`}
        style={{ borderRadius }}
      >
        {/* Group sender name for incoming messages */}
        {!isOwn && senderName && isFirstInGroup && (
          <div style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--accent)",
            marginBottom: 2,
          }}>
            {senderName}
          </div>
        )}

        {/* Message text */}
        <span className="bubble-text">{message.content}</span>

        {/* Timestamp + status float */}
        <span className="bubble-meta">
          {formatTime(message.created_at)}
          <StatusTick status={message.status_summary} pending={message.pending} isOwn={isOwn} />
        </span>
      </div>
    </div>
  );
}
