"use client";

// ═══════════════════════════════════════════════════════════════════════════
// SettingsContentPane — right-pane settings content for each tab.
// Rendered when activeNav === "settings".
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import { Info, Phone } from "lucide-react";
import { useStore } from "@/lib/store";
import { avatarColor, initials } from "./AppShell";

const TITLE: Record<string, string> = {
  profile: "Profile",
  general: "General",
  appearance: "Appearance",
  chats: "Chats",
  calls: "Calls",
  notifications: "Notifications",
  privacy: "Privacy",
  data: "Data usage",
  backups: "Backups",
  donate: "Donate",
};

export default function SettingsContentPane({ tab }: { tab: string }) {
  const { currentUser, theme, setTheme } = useStore();
  const [checked, setChecked] = useState(
    new Set(["spell", "formatting", "link", "emoticon", "updates", "login", "minimize", "notify", "notifycalls", "read", "typing"]),
  );

  const toggle = (k: string) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(k)) { n.delete(k); } else { n.add(k); }
      return n;
    });

  return (
    <>
      <div className="settings-content-title">{TITLE[tab] ?? tab}</div>
      {tab !== "profile" && <div className="settings-demo-note"><Info size={16} /><div><strong>Demo preview</strong>These settings are visual placeholders and are not saved.</div></div>}
      <div style={{ overflowY: "auto", flex: 1 }}>

        {tab === "profile" && (
          <div className="profile-content">
            <div className="profile-avatar-wrap">
              <div style={{ width: 80, height: 80, borderRadius: "50%", background: avatarColor(currentUser?.display_name ?? "U"), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700, color: "#fff" }}>
                {initials(currentUser?.display_name ?? "U")}
              </div>
            </div>
            <div style={{ marginTop: 16, fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>{currentUser?.display_name}</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>{currentUser?.phone_number}</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>@{currentUser?.username}</div>
            {currentUser?.status_message && (
              <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8, fontStyle: "italic" }}>
                &ldquo;{currentUser.status_message}&rdquo;
              </div>
            )}
          </div>
        )}

        {tab === "appearance" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            <div className="settings-row">
              <span className="settings-row-label">Theme</span>
              <div style={{ display: "flex", gap: 8 }}>
                {(["light", "dark"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTheme(t)}
                    style={{
                      padding: "5px 14px", borderRadius: 20,
                      border: `1.5px solid ${theme === t ? "var(--accent)" : "var(--border)"}`,
                      background: theme === t ? "var(--accent-light)" : "transparent",
                      color: theme === t ? "var(--accent)" : "var(--text-muted)",
                      fontSize: 13, fontWeight: 500, cursor: "pointer",
                      fontFamily: "var(--font)",
                    }}
                  >
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div className="settings-row">
              <span className="settings-row-label">Chat color</span>
              <div style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--accent)", cursor: "pointer" }} />
            </div>
            <div className="settings-row">
              <span className="settings-row-label">Zoom level</span>
              <span className="settings-row-right">100% ▾</span>
            </div>
          </div>
        )}

        {tab === "general" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "login",    l: "Open at computer login" },
              { k: "minimize", l: "Minimize to system tray" },
              { k: "updates",  l: "Automatically download updates" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row settings-preview-only" aria-disabled="true">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
          </div>
        )}

        {tab === "chats" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "spell",     l: "Spell check" },
              { k: "formatting", l: "Show text formatting" },
              { k: "link",      l: "Generate link previews" },
              { k: "emoticon",  l: "Convert emoticons to emoji" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row settings-preview-only" aria-disabled="true">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
          </div>
        )}

        {tab === "notifications" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "notify",      l: "Enable notifications" },
              { k: "notifycalls", l: "Show notifications for calls" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row settings-preview-only" aria-disabled="true">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
            <div className="settings-row">
              <span className="settings-row-label">Notification content</span>
              <span className="settings-row-right">Name, content ▾</span>
            </div>
          </div>
        )}

        {tab === "privacy" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "read",   l: "Read receipts" },
              { k: "typing", l: "Typing indicators" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row settings-preview-only" aria-disabled="true">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
          </div>
        )}

        {tab === "calls" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 40, flexDirection: "column", gap: 8 }}>
            <Phone size={40} color="var(--text-muted)" strokeWidth={1} />
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>Calls</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>Voice and video call settings coming soon</div>
          </div>
        )}

        {(tab === "data" || tab === "backups" || tab === "donate") && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, color: "var(--text-muted)", fontSize: 14 }}>
            Coming soon
          </div>
        )}
      </div>
    </>
  );
}
