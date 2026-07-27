"use client";

// ═══════════════════════════════════════════════════════════════════════════
// useMessageLoader — loads messages for the active conversation and
// exposes helpers for infinite-scroll (load older).
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from "react";
import { conversationsApi } from "@/lib/api";
import { wsClient } from "@/lib/ws";
import { useStore } from "@/lib/store";

export default function useMessageLoader() {
  const {
    token,
    activeConvId,
    messages,
    hasMore,
    setMessages,
    prependMessages,
    markRead,
    setShowGroupInfo,
  } = useStore();

  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [loadingOlderMsgs, setLoadingOlderMsgs] = useState(false);

  useEffect(() => {
    if (!token || !activeConvId) return;

    let cancelled = false;

    // Defer all setState calls so they don't happen synchronously in the effect body.
    // This satisfies react-hooks/set-state-in-effect.
    const t = setTimeout(() => {
      if (cancelled) return;
      setLoadingMsgs(true);
    }, 0);

    // Mark local unread count as 0 immediately via the store action (not setState).
    markRead(activeConvId);

    conversationsApi
      .getMessages(token, activeConvId, { limit: 40 })
      .then(({ messages: msgs, has_more }) => {
        if (cancelled) return;
        setMessages(activeConvId, msgs, has_more);
        if (msgs.length > 0) {
          const latestId = Math.max(...msgs.map((m) => m.id));
          wsClient.send({
            type: "message:read",
            conversation_id: activeConvId,
            up_to_message_id: latestId,
          });
        }
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) {
          clearTimeout(t);
          setLoadingMsgs(false);
        }
      });

    // Close group info when switching conversations
    setShowGroupInfo(false);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeConvId, token, markRead, setMessages, setShowGroupInfo]);

  // ── Load older messages (infinite scroll) ─────────────────────────────────
  const handleScroll = useCallback(
    async (area: HTMLDivElement | null) => {
      if (!token || !activeConvId || loadingOlderMsgs) return;
      if (!area) return;
      if (area.scrollTop > 120) return;
      if (!hasMore[activeConvId]) return;

      const msgs = messages[activeConvId] ?? [];
      if (msgs.length === 0) return;

      const oldestId = msgs[0].id;
      const prevScrollHeight = area.scrollHeight;

      setLoadingOlderMsgs(true);
      try {
        const { messages: older, has_more } = await conversationsApi.getMessages(
          token,
          activeConvId,
          { before_message_id: oldestId, limit: 30 },
        );
        prependMessages(activeConvId, older, has_more);
        requestAnimationFrame(() => {
          area.scrollTop = area.scrollHeight - prevScrollHeight;
        });
      } catch {
        /* ignore */
      } finally {
        setLoadingOlderMsgs(false);
      }
    },
    [token, activeConvId, loadingOlderMsgs, hasMore, messages, prependMessages],
  );

  return { loadingMsgs, loadingOlderMsgs, handleScroll };
}
