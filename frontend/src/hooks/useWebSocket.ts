"use client";

// ═══════════════════════════════════════════════════════════════════════════
// useWebSocket — connects to backend WS, dispatches all real-time events
// to the Zustand store. Mounts once per authenticated session.
//
// Stale-closure fix: activeConvId and currentUser can change while this
// effect is alive (the effect is keyed only on token + user id). Reading
// them from the React render closure would capture whatever values existed
// at effect-mount time, causing incorrect toast suppression and auto-read
// receipts after the user switches conversations.
//
// Solution: call useStore.getState() inside the WS event handler to read
// the live Zustand state at the moment each event fires, bypassing the
// stale closure entirely.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect } from "react";
import { wsClient } from "@/lib/ws";
import { useStore } from "@/lib/store";
import type { WsServerEvent } from "@/lib/types";

export default function useWebSocket() {
  const { token, currentUser } = useStore();

  useEffect(() => {
    if (!token || !currentUser) return;

    // Connect
    wsClient.connect(token);

    const unsubConnect = wsClient.onConnect(() => {
      useStore.getState().setWsConnected(true);
    });

    const unsubDisconnect = wsClient.onDisconnect(() => {
      useStore.getState().setWsConnected(false);
    });

    const unsubEvent = wsClient.onEvent((event: WsServerEvent) => {
      // Read current state at the time each event fires — not from the
      // stale closure captured at effect-mount time.
      const {
        activeConvId,
        currentUser: liveUser,
        appendMessage,
        confirmMessage,
        updateMessageStatus,
        setTyping,
        setUserOnline,
        updateLastMessage,
        addToast,
      } = useStore.getState();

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
          if (convId !== activeConvId && msg.sender_id !== liveUser?.id) {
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
          if (event.user_id !== liveUser?.id) {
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
