"use client";

// ═══════════════════════════════════════════════════════════════════════════
// GroupInfoPanel — slide-in right panel for group conversations
// Shows members, admin controls (add/remove), and leave group
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect } from "react";
import { X, Crown, Trash2, UserPlus, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { conversationsApi, usersApi } from "@/lib/api";
import type { ConversationDetail, ConversationMember, User } from "@/lib/types";

function avatarColor(name: string): string {
  const palette = ["#5B8AF0","#E05B8A","#5BE09A","#E0A05B","#9B5BE0","#5BB4E0","#E07B5B","#5BE0C8"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return palette[Math.abs(h) % palette.length];
}

function initials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function timeAgo(iso: string | null): string {
  if (!iso) return "Unknown";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function GroupInfoPanel({ convId }: { convId: number }) {
  const { token, currentUser, setShowGroupInfo } = useStore();
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [loading, setLoading] = useState(false);

  const myRole = detail?.members.find(m => m.user_id === currentUser?.id)?.role;
  const isAdmin = myRole === "admin";

  useEffect(() => {
    if (!token) return;
    conversationsApi.get(token, convId).then(setDetail).catch(console.error);
  }, [token, convId]);

  // Search users to add — 300 ms debounce to avoid hammering the API on
  // every keystroke. The `cancelled` flag ensures a response arriving after
  // the next keystroke (or unmount) is discarded.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      if (!searchQuery.trim() || !token) {
        if (!cancelled) setSearchResults([]);
        return;
      }
      usersApi.search(token, searchQuery).then((users) => {
        if (cancelled) return;
        const memberIds = new Set(detail?.members.map((m) => m.user_id) ?? []);
        setSearchResults(users.filter((u) => !memberIds.has(u.id)));
      }).catch(() => {});
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [searchQuery, token, detail]);

  const handleAddMember = async (userId: number) => {
    if (!token) return;
    setLoading(true);
    try {
      await conversationsApi.addMember(token, convId, userId);
      const updated = await conversationsApi.get(token, convId);
      setDetail(updated);
      setSearchQuery("");
      setShowAdd(false);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to add member";
      alert(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveMember = async (userId: number, displayName: string) => {
    if (!token) return;
    const isSelf = userId === currentUser?.id;
    const action = isSelf ? "Leave this group?" : `Remove ${displayName}?`;
    if (!confirm(action)) return;
    setLoading(true);
    try {
      await conversationsApi.removeMember(token, convId, userId);
      if (isSelf) {
        setShowGroupInfo(false);
        // Optionally go back to conversations list
      } else {
        const updated = await conversationsApi.get(token, convId);
        setDetail(updated);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      alert(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!detail) {
    return (
      <div style={{ width: 280, borderLeft: "1px solid var(--divider)", background: "var(--bg-sidebar)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "var(--text-muted)", fontSize: 13 }}>Loading…</div>
      </div>
    );
  }

  return (
    <div style={{
      width: 300,
      flexShrink: 0,
      background: "var(--bg-sidebar)",
      borderLeft: "1px solid var(--divider)",
      display: "flex",
      flexDirection: "column",
      height: "100%",
      overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 12px", height: 56, borderBottom: "1px solid var(--divider)", flexShrink: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>Group info</span>
        <button className="icon-btn" onClick={() => setShowGroupInfo(false)}><X size={18} /></button>
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {/* Group avatar + name */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "24px 16px 16px" }}>
          <div style={{
            width: 64, height: 64, borderRadius: "50%",
            background: avatarColor(detail.name ?? "Group"),
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 24, fontWeight: 700, color: "#fff", marginBottom: 12,
          }}>
            {initials(detail.name ?? "G")}
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>{detail.name}</div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
            {detail.members.length} members
          </div>
        </div>

        {/* Members */}
        <div style={{ padding: "0 8px" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", padding: "4px 8px 8px", textTransform: "uppercase", letterSpacing: 0.5 }}>
            Members
          </div>

          {isAdmin && (
            <button
              className="new-chat-option"
              style={{ gap: 12, padding: "8px 12px", marginBottom: 4 }}
              onClick={() => setShowAdd(!showAdd)}
            >
              <div style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--accent-light)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <UserPlus size={18} color="var(--accent)" />
              </div>
              <span style={{ fontSize: 14, color: "var(--accent)", fontWeight: 500 }}>Add members</span>
            </button>
          )}

          {/* Add member search */}
          {showAdd && (
            <div style={{ padding: "0 4px 8px" }}>
              <div className="search-input-wrap" style={{ height: 34, background: "var(--bg-list-hover)" }}>
                <Search size={14} />
                <input
                  className="search-input"
                  placeholder="Search by username"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  autoFocus
                />
              </div>
              {searchResults.map(u => (
                <button
                  key={u.id}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 4px", borderRadius: 8, cursor: "pointer", background: "none", border: "none", fontFamily: "var(--font)" }}
                  onClick={() => handleAddMember(u.id)}
                >
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: avatarColor(u.display_name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, color: "#fff", flexShrink: 0 }}>
                    {initials(u.display_name)}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>{u.display_name}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>@{u.username}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Member list */}
          {detail.members.map(member => (
            <MemberRow
              key={member.user_id}
              member={member}
              isSelf={member.user_id === currentUser?.id}
              isAdmin={isAdmin}
              loading={loading}
              onRemove={() => handleRemoveMember(member.user_id, member.display_name)}
            />
          ))}
        </div>

        {/* Leave group */}
        {myRole !== "admin" && (
          <div style={{ padding: "16px 16px 24px" }}>
            <button
              style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1.5px solid rgba(255,59,48,0.3)", background: "rgba(255,59,48,0.05)", color: "#FF3B30", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "var(--font)" }}
              onClick={() => handleRemoveMember(currentUser!.id, "You")}
            >
              Leave group
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function MemberRow({ member, isSelf, isAdmin, loading, onRemove }: {
  member: ConversationMember;
  isSelf: boolean;
  isAdmin: boolean;
  loading: boolean;
  onRemove: () => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 8px", borderRadius: 8, position: "relative" }}>
      {/* Avatar */}
      <div style={{ position: "relative", flexShrink: 0 }}>
        <div style={{ width: 40, height: 40, borderRadius: "50%", background: avatarColor(member.display_name), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 600, color: "#fff" }}>
          {initials(member.display_name)}
        </div>
        {member.is_online && (
          <div style={{ position: "absolute", bottom: 0, right: 0, width: 10, height: 10, borderRadius: "50%", background: "var(--online-green)", border: "2px solid var(--bg-sidebar)" }} />
        )}
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 500, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {member.display_name}{isSelf ? " (you)" : ""}
          </span>
          {member.role === "admin" && (
            <span title="Admin" style={{ display: "inline-flex" }}>
              <Crown size={12} color="#F5A623" />
            </span>
          )}

        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {member.is_online ? "Online" : `Last seen ${timeAgo(member.last_seen_at)}`}
        </div>
      </div>

      {/* Remove button (admin only, not self) */}
      {isAdmin && !isSelf && (
        <button
          onClick={onRemove}
          disabled={loading}
          style={{ color: "var(--icon-muted)", display: "flex", padding: 4, borderRadius: 4, background: "none", border: "none", cursor: "pointer" }}
          title="Remove member"
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}
