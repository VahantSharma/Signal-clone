"use client";

// ═══════════════════════════════════════════════════════════════════════════
// NewGroupModal — create a new group conversation
// Step 1: Select members from contacts / search
// Step 2: Enter group name
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect } from "react";
import { X, Search, ChevronRight, Check } from "lucide-react";
import { useStore } from "@/lib/store";
import { conversationsApi, usersApi } from "@/lib/api";
import type { User } from "@/lib/types";

function avatarColor(name: string): string {
  const palette = ["#5B8AF0","#E05B8A","#5BE09A","#E0A05B","#9B5BE0","#5BB4E0","#E07B5B","#5BE0C8"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return palette[Math.abs(h) % palette.length];
}

function initials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

export default function NewGroupModal() {
  const { token, currentUser, contacts, setShowNewGroup, upsertConversation, setActiveConv } = useStore();
  const [step, setStep]               = useState<1 | 2>(1);
  const [searchQ, setSearchQ]         = useState("");
  const [searchResults, setResults]   = useState<User[]>([]);
  const [selected, setSelected]       = useState<User[]>([]);
  const [groupName, setGroupName]     = useState("");
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState("");

  // Build base list from contacts
  const contactUsers: User[] = contacts.map(c => ({
    id: c.contact_user_id,
    username: c.username,
    display_name: c.display_name,
    avatar_url: c.avatar_url,
    phone_number: "",
    status_message: null,
    is_online: false,
    last_seen_at: null,
    created_at: "",
  }));

  // Search users when query changes
  useEffect(() => {
    if (!searchQ.trim() || !token) { setResults(contactUsers); return; }
    const t = setTimeout(() => {
      usersApi.search(token, searchQ)
        .then(users => setResults(users.filter(u => u.id !== currentUser?.id)))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [searchQ, token]); // eslint-disable-line

  // Default to contacts
  useEffect(() => { setResults(contactUsers); }, [contacts]); // eslint-disable-line

  const toggleUser = (user: User) => {
    setSelected(prev =>
      prev.some(u => u.id === user.id)
        ? prev.filter(u => u.id !== user.id)
        : [...prev, user]
    );
  };

  const handleCreate = async () => {
    if (!token || !groupName.trim() || selected.length === 0) return;
    setLoading(true);
    setError("");
    try {
      const conv = await conversationsApi.create(token, {
        type: "group",
        name: groupName.trim(),
        member_user_ids: selected.map(u => u.id),
      });
      upsertConversation(conv);
      setActiveConv(conv.id);
      setShowNewGroup(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to create group");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 200,
      background: "rgba(0,0,0,0.4)",
      display: "flex", alignItems: "center", justifyContent: "center",
    }} onClick={() => setShowNewGroup(false)}>
      <div
        style={{
          background: "var(--bg-sidebar)",
          borderRadius: 16,
          width: "100%",
          maxWidth: 440,
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "var(--shadow-dropdown)",
          overflow: "hidden",
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 16px", height: 56, borderBottom: "1px solid var(--divider)", flexShrink: 0 }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>
            {step === 1 ? "New Group" : "Group Name"}
          </span>
          <button className="icon-btn" onClick={() => setShowNewGroup(false)}><X size={18} /></button>
        </div>

        {/* Step 1: Select members */}
        {step === 1 && (
          <>
            {/* Selected chips */}
            {selected.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "10px 12px", borderBottom: "1px solid var(--divider)" }}>
                {selected.map(u => (
                  <div key={u.id} style={{
                    display: "flex", alignItems: "center", gap: 6,
                    padding: "4px 10px 4px 6px",
                    background: "var(--accent-light)",
                    borderRadius: 20,
                    fontSize: 13, color: "var(--accent)",
                  }}>
                    <div style={{ width: 22, height: 22, borderRadius: "50%", background: avatarColor(u.display_name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700, color: "#fff" }}>
                      {initials(u.display_name)}
                    </div>
                    {u.display_name}
                    <button onClick={() => toggleUser(u)} style={{ marginLeft: 2, color: "var(--accent)", display: "flex" }}>
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Search */}
            <div className="search-row" style={{ paddingBottom: 8 }}>
              <div className="search-input-wrap">
                <Search size={14} />
                <input
                  className="search-input"
                  placeholder="Search contacts"
                  value={searchQ}
                  onChange={e => setSearchQ(e.target.value)}
                  autoFocus
                />
              </div>
            </div>

            {/* Results */}
            <div style={{ flex: 1, overflowY: "auto" }}>
              {searchResults.map(u => {
                const isSelected = selected.some(s => s.id === u.id);
                return (
                  <button
                    key={u.id}
                    style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "10px 16px", background: "none", border: "none", cursor: "pointer", fontFamily: "var(--font)", textAlign: "left" }}
                    onClick={() => toggleUser(u)}
                  >
                    <div style={{ position: "relative" }}>
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: avatarColor(u.display_name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 600, color: "#fff" }}>
                        {initials(u.display_name)}
                      </div>
                      {isSelected && (
                        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "rgba(58,118,240,0.85)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Check size={20} color="#fff" strokeWidth={2.5} />
                        </div>
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 500, color: "var(--text-primary)" }}>{u.display_name}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>@{u.username}</div>
                    </div>
                  </button>
                );
              })}
              {searchResults.length === 0 && (
                <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  {searchQ ? "No users found" : "No contacts yet"}
                </div>
              )}
            </div>

            {/* Next button */}
            <div style={{ padding: 16, borderTop: "1px solid var(--divider)" }}>
              <button
                style={{
                  width: "100%", height: 44, borderRadius: 10,
                  background: selected.length > 0 ? "var(--accent)" : "var(--border)",
                  color: "#fff", fontSize: 15, fontWeight: 600, border: "none",
                  cursor: selected.length > 0 ? "pointer" : "not-allowed",
                  fontFamily: "var(--font)",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                }}
                onClick={() => selected.length > 0 && setStep(2)}
              >
                Next <ChevronRight size={18} />
              </button>
            </div>
          </>
        )}

        {/* Step 2: Group name */}
        {step === 2 && (
          <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Members summary */}
            <div style={{ display: "flex", gap: -8 }}>
              {selected.slice(0, 5).map((u, i) => (
                <div key={u.id} style={{ width: 36, height: 36, borderRadius: "50%", background: avatarColor(u.display_name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, color: "#fff", marginLeft: i > 0 ? -8 : 0, border: "2px solid var(--bg-sidebar)" }}>
                  {initials(u.display_name)}
                </div>
              ))}
              {selected.length > 5 && (
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginLeft: -8, border: "2px solid var(--bg-sidebar)" }}>
                  +{selected.length - 5}
                </div>
              )}
            </div>

            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {selected.length} member{selected.length !== 1 ? "s" : ""}
            </div>

            <input
              style={{
                width: "100%", height: 46, padding: "0 14px",
                borderRadius: 10, border: "1.5px solid var(--border)",
                background: "var(--bg-list-hover)", color: "var(--text-primary)",
                fontSize: 15, outline: "none", fontFamily: "var(--font)",
              }}
              placeholder="Group name"
              value={groupName}
              onChange={e => setGroupName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleCreate()}
              autoFocus
            />

            {error && (
              <div style={{ padding: "8px 12px", background: "rgba(255,59,48,0.08)", border: "1px solid rgba(255,59,48,0.2)", borderRadius: 8, color: "#FF3B30", fontSize: 13 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              <button
                style={{ flex: 1, height: 44, borderRadius: 10, border: "1.5px solid var(--border)", background: "none", color: "var(--text-primary)", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "var(--font)" }}
                onClick={() => setStep(1)}
              >
                Back
              </button>
              <button
                style={{
                  flex: 2, height: 44, borderRadius: 10,
                  background: groupName.trim() && !loading ? "var(--accent)" : "var(--border)",
                  color: "#fff", fontSize: 15, fontWeight: 600, border: "none",
                  cursor: groupName.trim() && !loading ? "pointer" : "not-allowed",
                  fontFamily: "var(--font)",
                }}
                onClick={handleCreate}
                disabled={!groupName.trim() || loading}
              >
                {loading ? "Creating…" : "Create Group"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
