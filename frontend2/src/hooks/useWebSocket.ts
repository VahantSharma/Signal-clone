"use client";

// ═══════════════════════════════════════════════════════════════════════════
// useWebSocket — connects to backend WS, dispatches all real-time events
// to the Zustand store. Mounts once per authenticated session.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect } from "react";
import { wsClient } from "@/lib/ws";
import { useStore } from "@/lib/store";
import type { WsServerEvent } from "@/lib/types";

export default function useWebSocket() {
  const {
    token, currentUser,
    appendMessage, confirmMessage, updateMessageStatus,
    setTyping, setUserOnline, updateLastMessage,
    addToast, activeConvId, setWsConnected,
  } = useStore();

  useEffect(() => {
    if (!token || !currentUser) return;

    // Connect
    wsClient.connect(token);

    const unsubConnect = wsClient.onConnect(() => {
      setWsConnected(true);
    });

    const unsubDisconnect = wsClient.onDisconnect(() => {
      setWsConnected(false);
    });

    const unsubEvent = wsClient.onEvent((event: WsServerEvent) => {
      switch (event.type) {

        // ── New message received ──────────────────────────────────────────
        case "message:new": {
          const msg = event.message;
          const convId = msg.conversation_id;

          if (event.client_temp_id) {
            // Confirm optimistic message from this user
            confirmMessage(convId, event.client_temp_id, msg);
          } else {
            appendMessage(convId, msg);
          }

          // Update last message in conversation list
          updateLastMessage(convId, msg);

          // Show toast for messages in non-active conversations
          if (convId !== activeConvId && msg.sender_id !== currentUser.id) {
            addToast({
              type: "message",
              title: msg.sender_name ?? "New message",
              body: msg.content.length > 60 ? msg.content.slice(0, 60) + "…" : msg.content,
              convId,
            });
          }

          // Auto-mark as read if this conversation is currently open
          if (convId === activeConvId) {
            wsClient.send({
              type: "message:read",
              conversation_id: convId,
              up_to_message_id: msg.id,
            });
          }
          break;
        }

        // ── Delivery/read status updates ──────────────────────────────────
        case "message:status_update:batch": {
          updateMessageStatus(event.message_ids, event.status);
          break;
        }

        // ── Typing indicators ─────────────────────────────────────────────
        case "typing:update": {
          if (event.user_id !== currentUser.id) {
            setTyping(event.conversation_id, event.user_id, event.is_typing);
          }
          break;
        }

        // ── Presence updates ──────────────────────────────────────────────
        case "presence:update": {
          setUserOnline(event.user_id, event.is_online);
          break;
        }

        // ── Conversation list reorder ─────────────────────────────────────
        case "conversation:updated": {
          // Already handled by message:new above (updateLastMessage)
          // This is redundant but harmless
          break;
        }

        default:
          break;
      }
    });

    return () => {
      unsubConnect();
      unsubDisconnect();
      unsubEvent();
      wsClient.disconnect();
    };
  }, [token, currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}
