"use client";

// ═══════════════════════════════════════════════════════════════════════════
// AuthGate — wraps entire app. Shows login screen until authenticated.
// Restores session from localStorage on mount.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect } from "react";
import { useStore } from "@/lib/store";
import { tokenStore, authApi } from "@/lib/api";
import LoginFlow from "./LoginFlow";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { token, currentUser, setAuth } = useStore();
  const [checking, setChecking] = useState(true);

  // Restore session from localStorage on mount
  useEffect(() => {
    const saved = tokenStore.get();
    if (saved) {
      authApi.me(saved)
        .then((user) => setAuth(saved, user))
        .catch(() => tokenStore.clear())
        .finally(() => setChecking(false));
    } else {
      // Defer to avoid calling setState synchronously in the effect body.
      const t = setTimeout(() => setChecking(false), 0);
      return () => clearTimeout(t);
    }
  }, [setAuth]);

  if (checking) {
    return (
      <div style={{
        height: "100vh", display: "flex", alignItems: "center",
        justifyContent: "center", background: "var(--bg-chat)",
      }}>
        <svg width="48" height="48" viewBox="0 0 80 80" fill="none">
          <circle cx="40" cy="40" r="38" fill="#3A76F0" opacity="0.15" />
          <circle cx="40" cy="40" r="38" fill="none" stroke="#3A76F0" strokeWidth="3"
            strokeDasharray="40 60" strokeLinecap="round">
            <animateTransform attributeName="transform" type="rotate"
              from="0 40 40" to="360 40 40" dur="1s" repeatCount="indefinite"/>
          </circle>
        </svg>
      </div>
    );
  }

  if (!token || !currentUser) {
    return <LoginFlow />;
  }

  return <>{children}</>;
}
