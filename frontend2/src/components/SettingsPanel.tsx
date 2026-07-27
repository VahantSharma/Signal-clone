"use client";

// ═══════════════════════════════════════════════════════════════════════════
// SettingsPanel — sidebar navigation for the settings view
// Matches Signal Desktop settings sidebar with profile card + nav items
// ═══════════════════════════════════════════════════════════════════════════

import {
  Settings, Palette, MessageSquare, Phone,
  Bell, Lock, Database, Clock, Heart,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { avatarColor, initials } from "./AppShell";

interface SettingsPanelProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  theme: "light" | "dark";
  setTheme: (t: "light" | "dark") => void;
}

const SETTINGS_NAV = [
  { id: "general",       Icon: Settings,       label: "General" },
  { id: "appearance",    Icon: Palette,        label: "Appearance" },
  { id: "chats",         Icon: MessageSquare,  label: "Chats" },
  { id: "calls",         Icon: Phone,          label: "Calls" },
  { id: "notifications", Icon: Bell,           label: "Notifications" },
  { id: "privacy",       Icon: Lock,           label: "Privacy" },
  { id: "data",          Icon: Database,       label: "Data usage" },
  { id: "backups",       Icon: Clock,          label: "Backups" },
  { id: "donate",        Icon: Heart,          label: "Donate to Aura" },
];



export default function SettingsPanel({
  activeTab,
  setActiveTab,
}: SettingsPanelProps) {
  const { currentUser } = useStore();

  const name = currentUser?.display_name ?? "User";
  const userInitials = initials(name);
  const color = avatarColor(name);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      <div className="settings-sidebar-title">Settings</div>

      <div style={{ flex: 1, overflowY: "auto", paddingBottom: 16 }}>
        {/* Profile card */}
        <div
          className={`settings-profile-card ${activeTab === "profile" ? "active" : ""}`}
          onClick={() => setActiveTab("profile")}
        >
          <div
            className="avatar"
            style={{
              width: 48, height: 48, fontSize: 16,
              background: color, borderRadius: "50%",
            }}
          >
            {userInitials}
          </div>
          <div className="settings-profile-info">
            <div className="settings-profile-name">{name}</div>
            <div className="settings-profile-phone">{currentUser?.phone_number ?? ""}</div>
          </div>
        </div>

        {/* Nav items */}
        <div style={{ marginTop: 4 }}>
          {SETTINGS_NAV.map(({ id, Icon, label }) => (
            <button
              key={id}
              className={`settings-nav-item ${activeTab === id ? "active" : ""}`}
              onClick={() => setActiveTab(id)}
            >
              <div className="settings-nav-icon">
                <Icon />
              </div>
              <span className="settings-nav-label">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
