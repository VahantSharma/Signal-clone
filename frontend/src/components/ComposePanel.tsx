"use client";

// ═══════════════════════════════════════════════════════════════════════════
// ComposePanel — "New chat" slide-in panel that searches for users
// and opens a DM conversation.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useCallback } from "react";
import { Search, ChevronLeft, Users, AtSign, Hash } from "lucide-react";
import { useStore } from "@/lib/store";
import { conversationsApi } from "@/lib/api";
import useConversationSearch from "@/hooks/useConversationSearch";
import { avatarColor, initials } from "./AppShell";
import type { Contact } from "@/lib/types";

export default function ComposePanel({ onClose }: { onClose: () => void }) {
  const { token, currentUser, contacts, upsertConversation, setActiveConv, setShowNewGroup } =
    useStore();

  const [contactSearch, setContactSearch] = useState("");
  const searchResults = useConversationSearch(contactSearch, token, currentUser?.id);

  const openDm = useCallback(
    async (userId: number) => {
      if (!token) return;
      try {
        const conv = await conversationsApi.create(token, {
          type: "direct",
          member_user_ids: [userId],
        });
        upsertConversation(conv);
        setActiveConv(conv.id);
        onClose();
      } catch (e) {
        console.error("Failed to open DM", e);
      }
    },
    [token, upsertConversation, setActiveConv, onClose],
  );

  // Show contacts when no query, results when searching
  const listItems: (Contact | { id: number; display_name: string; username: string })[] =
    contactSearch.trim() ? searchResults : contacts;

  return (
    <div
      className="left-panel"
      style={{ position: "absolute", inset: 0, zIndex: 10, background: "var(--bg-left-panel)" }}
    >
      {/* Header */}
      <div className="new-chat-header">
        <button
          className="back-btn"
          onClick={() => {
            setContactSearch("");
            onClose();
          }}
        >
          <ChevronLeft />
        </button>
        <span className="new-chat-title">New chat</span>
        <div style={{ width: 36 }} />
      </div>

      {/* Search */}
      <div className="search-row" style={{ paddingTop: 0 }}>
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            className="search-input"
            placeholder="Name, username, or number"
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            autoFocus
          />
        </div>
      </div>

      {/* Quick-action options */}
      <div className="new-chat-options">
        <button
          className="new-chat-option"
          onClick={() => {
            setShowNewGroup(true);
            onClose();
          }}
        >
          <div className="new-chat-option-icon">
            <Users />
          </div>
          <span className="new-chat-option-label">New group</span>
        </button>
        <button className="new-chat-option" onClick={() => setContactSearch("@")}>
          <div className="new-chat-option-icon">
            <AtSign />
          </div>
          <span className="new-chat-option-label">Find by username</span>
        </button>
        <button className="new-chat-option" onClick={() => setContactSearch("+")}>
          <div className="new-chat-option-icon">
            <Hash />
          </div>
          <span className="new-chat-option-label">Find by phone number</span>
        </button>
      </div>

      <div className="contacts-section-header">
        {contactSearch ? "Search results" : "Contacts"}
      </div>

      {/* Contact / search result list */}
      <div className="conv-list">
        {listItems.map((c) => {
          const id = "contact_user_id" in c ? c.contact_user_id : c.id;
          const name = c.display_name;
          const uname = c.username;
          return (
            <button
              key={id}
              className="new-chat-option"
              style={{ gap: 12, padding: "8px 12px" }}
              onClick={() => openDm(id)}
            >
              <div
                className="avatar"
                style={{ width: 44, height: 44, background: avatarColor(name), fontSize: 16 }}
              >
                {initials(name)}
              </div>
              <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                <span className="new-chat-option-label">{name}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>@{uname}</span>
              </div>
            </button>
          );
        })}
        {contactSearch && searchResults.length === 0 && (
          <div className="no-chats">
            <div className="no-chats-sub">No users found</div>
          </div>
        )}
      </div>
    </div>
  );
}
