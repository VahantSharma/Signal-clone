"use client";

// ═══════════════════════════════════════════════════════════════════════════
// useTypingIndicator — manages typing:start / typing:stop WS events and the
// auto-stop timer when the user pauses. Returns a handler compatible with
// <textarea onChange>.
// ═══════════════════════════════════════════════════════════════════════════

import { useRef, useCallback } from "react";
import { wsClient } from "@/lib/ws";

export default function useTypingIndicator(activeConvId: number | null) {
  const isTypingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = useCallback(() => {
    if (!activeConvId) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (isTypingRef.current) {
      wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
      isTypingRef.current = false;
    }
  }, [activeConvId]);

  const onInputChange = useCallback(
    (value: string) => {
      if (!activeConvId) return;

      if (!isTypingRef.current && value.trim()) {
        wsClient.send({ type: "typing:start", conversation_id: activeConvId });
        isTypingRef.current = true;
      }

      // Reset auto-stop timer
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        if (activeConvId && isTypingRef.current) {
          wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
          isTypingRef.current = false;
        }
      }, 3000);
    },
    [activeConvId],
  );

  return { onInputChange, stopTyping, isTypingRef };
}
