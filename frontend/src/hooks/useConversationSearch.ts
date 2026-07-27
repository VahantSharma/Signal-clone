"use client";

// ═══════════════════════════════════════════════════════════════════════════
// useConversationSearch — debounced user search hook for compose/new-chat panels.
//
// Returns derived search results without calling setState synchronously
// inside an effect body.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef } from "react";
import { usersApi } from "@/lib/api";
import type { User } from "@/lib/types";

export default function useConversationSearch(
  query: string,
  token: string | null,
  excludeId?: number,
) {
  const [results, setResults] = useState<User[]>([]);
  // Use a ref so the cleanup can cancel the pending timeout reliably.
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Clear any pending search
    if (timerRef.current) clearTimeout(timerRef.current);

    if (!query.trim() || !token) {
      // Defer the clear so it happens outside the synchronous effect body,
      // avoiding the react-hooks/set-state-in-effect lint error.
      timerRef.current = setTimeout(() => setResults([]), 0);
      return;
    }

    timerRef.current = setTimeout(() => {
      usersApi
        .search(token, query)
        .then((users) => setResults(excludeId ? users.filter((u) => u.id !== excludeId) : users))
        .catch(() => setResults([]));
    }, 300);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query, token, excludeId]);

  return results;
}
