"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Toast — in-app notification for new messages in non-active conversations
// ═══════════════════════════════════════════════════════════════════════════

import { useStore } from "@/lib/store";
import { MessageSquare, X, AlertCircle, CheckCircle, Info } from "lucide-react";

export default function ToastContainer() {
  const { toasts, removeToast, setActiveConv, conversations } = useStore();

  return (
    <div style={{
      position: "fixed",
      bottom: 24,
      right: 24,
      display: "flex",
      flexDirection: "column",
      gap: 8,
      zIndex: 1000,
      pointerEvents: "none",
    }}>
      {toasts.map(toast => (
        <div
          key={toast.id}
          className="animate-fade-in"
          style={{
            pointerEvents: "all",
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "12px 14px",
            background: "var(--bg-sidebar)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            boxShadow: "0 8px 32px rgba(0,0,0,0.15)",
            minWidth: 280,
            maxWidth: 360,
            cursor: toast.convId ? "pointer" : "default",
          }}
          onClick={() => {
            if (toast.convId) {
              setActiveConv(toast.convId);
              removeToast(toast.id);
            }
          }}
        >
          {/* Icon */}
          <div style={{
            width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
            background: toast.type === "error" ? "rgba(255,59,48,0.1)"
              : toast.type === "success" ? "rgba(52,199,89,0.1)"
              : "var(--accent-light)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            {toast.type === "message" && <MessageSquare size={18} color="var(--accent)" />}
            {toast.type === "error" && <AlertCircle size={18} color="#FF3B30" />}
            {toast.type === "success" && <CheckCircle size={18} color="#34C759" />}
            {toast.type === "info" && <Info size={18} color="var(--accent)" />}
          </div>

          {/* Content */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", marginBottom: 2 }}>
              {toast.title}
            </div>
            {toast.body && (
              <div style={{ fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {toast.body}
              </div>
            )}
          </div>

          {/* Close */}
          <button
            onClick={e => { e.stopPropagation(); removeToast(toast.id); }}
            style={{ color: "var(--icon-muted)", display: "flex", alignItems: "center", flexShrink: 0 }}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
