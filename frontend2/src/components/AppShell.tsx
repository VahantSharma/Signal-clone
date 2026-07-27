"use client";

// ═══════════════════════════════════════════════════════════════════════════
// AppShell — main application layout, fully wired to backend
//
// Layout: NavRail | LeftPanel | ChatPane (| GroupInfoPanel)
//
// Responsibilities:
//   - Connects WebSocket on mount (via useWebSocket hook)
//   - Loads conversation list from API
//   - Loads messages when conversation is selected
//   - Handles message send (optimistic + WS confirmation)
//   - Typing indicators (send typing:start/stop events)
//   - Read receipts (send message:read when opening conversation)
//   - New chat / new group flows
//   - Settings panel with working dark mode
//   - Keyboard shortcuts: Enter send, Shift+Enter newline, Esc close
// ═══════════════════════════════════════════════════════════════════════════

import {
  useState, useEffect, useRef, useCallback,
  useMemo,
} from "react";
import {
  MessageSquare, Phone, BookOpen, Settings,
  Search, MoreHorizontal, X, ChevronLeft,
  Users, AtSign, Hash, FileText, Link2, PhoneCall,
  User, Smile, Paperclip, Mic2, Plus,
  LogOut, Wifi, WifiOff, Menu, Camera,
} from "lucide-react";



import { useStore } from "@/lib/store";
import { conversationsApi, contactsApi, usersApi, authApi } from "@/lib/api";
import { wsClient } from "@/lib/ws";
import useWebSocket from "@/hooks/useWebSocket";
import type { Conversation, Message, User as UserType } from "@/lib/types";

import ConversationListItem from "./ConversationListItem";
import ChatHeader from "./ChatHeader";
import MessageBubble from "./MessageBubble";
import DateSeparator from "./DateSeparator";
import SettingsPanel from "./SettingsPanel";
import TypingIndicator from "./TypingIndicator";
import ToastContainer from "./ToastContainer";
import GroupInfoPanel from "./GroupInfoPanel";
import NewGroupModal from "./NewGroupModal";
import DesktopMenuBar from "./DesktopMenuBar";


// ── Helper: avatar color ──────────────────────────────────────────────────
export function avatarColor(name: string): string {
  const palette = ["#5B8AF0","#E05B8A","#5BE09A","#E0A05B","#9B5BE0","#5BB4E0","#E07B5B","#5BE0C8"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return palette[Math.abs(h) % palette.length];
}

export function initials(name: string): string {
  return (name ?? "?").split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();
}

// ── Helper: date grouping ─────────────────────────────────────────────────
function isSameDay(a: string, b: string): boolean {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate();
}

function formatDateSep(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.floor((today.getTime() - msgDay.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours(), m = d.getMinutes();
  return `${h % 12 || 12}:${m.toString().padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "a while ago";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const day = Math.floor(h / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ── Nav items ─────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: "chats",   Icon: MessageSquare, label: "Chats" },
  { id: "calls",   Icon: Phone,         label: "Calls" },
  { id: "stories", Icon: BookOpen,      label: "Stories" },
];

export interface MyStoryItem {
  id: string;
  type: "photo" | "video" | "text";
  mediaUrl?: string;
  text?: string;
  gradient?: string;
  createdAt: string;
}

// ═════════════════════════════════════════════════════════════════════════════
// Main AppShell
// ═════════════════════════════════════════════════════════════════════════════
export default function AppShell() {
  // ── Global state ─────────────────────────────────────────────────────────
  const {
    token, currentUser, clearAuth,
    conversations, setConversations, upsertConversation, setActiveConv, markRead,
    activeConvId,
    messages, setMessages, prependMessages, appendMessage,
    hasMore,
    typingUsers,
    contacts, setContacts,
    theme, setTheme,
    showNewGroup, setShowNewGroup,
    showGroupInfo, setShowGroupInfo,
    wsConnected,
  } = useStore();

  // ── Local UI state ────────────────────────────────────────────────────────

  const [activeNav, setActiveNav]       = useState("chats");
  const [sidebarOpen, setSidebarOpen]   = useState(true);
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [userStories, setUserStories]   = useState<MyStoryItem[]>([]);
  const [showStoryChoiceModal, setShowStoryChoiceModal] = useState(false);
  const [showTextStoryModal, setShowTextStoryModal]     = useState(false);
  const fileInputRef                    = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    const isVideo = file.type.startsWith("video");
    const newStory: MyStoryItem = {
      id: `story-${Date.now()}`,
      type: isVideo ? "video" : "photo",
      mediaUrl: objectUrl,
      createdAt: new Date().toISOString(),
    };

    setUserStories(prev => [newStory, ...prev]);
    setActiveStoryId("my-story");
    setShowStoryChoiceModal(false);
    e.target.value = "";
  };

  const handleAddTextStory = (text: string, gradient: string) => {
    const newStory: MyStoryItem = {
      id: `story-${Date.now()}`,
      type: "text",
      text,
      gradient,
      createdAt: new Date().toISOString(),
    };

    setUserStories(prev => [newStory, ...prev]);
    setActiveStoryId("my-story");
    setShowTextStoryModal(false);
    setShowStoryChoiceModal(false);
  };

  const [isComposing, setIsComposing]   = useState(false);



  const [searchQ, setSearchQ]           = useState("");
  const [msgInput, setMsgInput]         = useState("");
  const [settingsTab, setSettingsTab]   = useState("profile");
  const [contactSearch, setContactSearch] = useState("");
  const [contactResults, setContactResults] = useState<UserType[]>([]);
  const [loadingMsgs, setLoadingMsgs]   = useState(false);
  const [loadingOlderMsgs, setLoadingOlderMsgs] = useState(false);
  const [typingTimer, setTypingTimer]   = useState<ReturnType<typeof setTimeout> | null>(null);
  const [isTypingActive, setIsTypingActive] = useState(false);

  const messagesEndRef   = useRef<HTMLDivElement>(null);
  const messageAreaRef   = useRef<HTMLDivElement>(null);
  const textareaRef      = useRef<HTMLTextAreaElement>(null);

  // Connect WebSocket
  useWebSocket();

  // ── Load conversations on mount ──────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    conversationsApi.list(token).then(setConversations).catch(console.error);
    contactsApi.list(token).then(setContacts).catch(console.error);
  }, [token]); // eslint-disable-line

  // ── Load messages when conversation changes ───────────────────────────────
  useEffect(() => {
    if (!token || !activeConvId) return;
    setLoadingMsgs(true);

    // Mark as read
    markRead(activeConvId);

    conversationsApi.getMessages(token, activeConvId, { limit: 40 })
      .then(({ messages: msgs, has_more }) => {
        setMessages(activeConvId, msgs, has_more);
        // Send read receipt for latest message
        if (msgs.length > 0) {
          const latestId = Math.max(...msgs.map(m => m.id));
          wsClient.send({ type: "message:read", conversation_id: activeConvId, up_to_message_id: latestId });
        }
      })
      .catch(console.error)
      .finally(() => setLoadingMsgs(false));

    // Close group info when switching conversations
    setShowGroupInfo(false);
  }, [activeConvId, token]); // eslint-disable-line

  // ── Scroll to bottom on new messages ─────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages[activeConvId ?? -1]?.length]);

  // ── Load older messages (infinite scroll) ────────────────────────────────
  const handleScroll = useCallback(async () => {
    if (!token || !activeConvId || loadingOlderMsgs) return;
    const area = messageAreaRef.current;
    if (!area) return;
    if (area.scrollTop > 120) return; // only near top
    if (!hasMore[activeConvId]) return;

    const msgs = messages[activeConvId] ?? [];
    if (msgs.length === 0) return;

    const oldestId = msgs[0].id;
    const prevScrollHeight = area.scrollHeight;

    setLoadingOlderMsgs(true);
    try {
      const { messages: older, has_more } = await conversationsApi.getMessages(token, activeConvId, {
        before_message_id: oldestId,
        limit: 30,
      });
      prependMessages(activeConvId, older, has_more);
      // Restore scroll position
      requestAnimationFrame(() => {
        area.scrollTop = area.scrollHeight - prevScrollHeight;
      });
    } catch {/* ignore */} finally {
      setLoadingOlderMsgs(false);
    }
  }, [token, activeConvId, loadingOlderMsgs, hasMore, messages, prependMessages]);

  // ── Search contacts when composing ────────────────────────────────────────
  useEffect(() => {
    if (!contactSearch.trim() || !token) {
      setContactResults([]);
      return;
    }
    const t = setTimeout(() => {
      usersApi.search(token, contactSearch)
        .then(results => setContactResults(results.filter(u => u.id !== currentUser?.id)))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [contactSearch, token, currentUser?.id]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Escape: close compose / group info / new group
      if (e.key === "Escape") {
        if (showNewGroup) { setShowNewGroup(false); return; }
        if (isComposing) { setIsComposing(false); return; }
        if (showGroupInfo) { setShowGroupInfo(false); return; }
      }
      // Ctrl+K / Cmd+K: focus search
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        document.getElementById("main-search")?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [showNewGroup, isComposing, showGroupInfo]); // eslint-disable-line

  // ── Derived data ─────────────────────────────────────────────────────────
  const activeConv = conversations.find(c => c.id === activeConvId);

  const filteredConvs = useMemo(() =>
    conversations.filter(c => {
      const q = searchQ.toLowerCase();
      const name = getConvName(c, currentUser?.id);
      return name.toLowerCase().includes(q) ||
        c.last_message?.content.toLowerCase().includes(q);
    }),
  [conversations, searchQ, currentUser?.id]);

  const activeMessages = activeConvId ? (messages[activeConvId] ?? []) : [];

  const messagesWithMeta = useMemo(() =>
    activeMessages.map((msg, idx) => {
      const prev = activeMessages[idx - 1];
      const next = activeMessages[idx + 1];
      const isFirst = !prev || prev.sender_id !== msg.sender_id || !isSameDay(prev.created_at, msg.created_at);
      const isLast  = !next || next.sender_id !== msg.sender_id || !isSameDay(next.created_at, msg.created_at);
      const showDate = !prev || !isSameDay(prev.created_at, msg.created_at);
      return { msg, isFirst, isLast, showDate };
    }),
  [activeMessages]);

  const typingSet = activeConvId ? (typingUsers[activeConvId] ?? new Set()) : new Set<number>();
  const typingNames = Array.from(typingSet).map(uid => {
    if (!activeConv) return "Someone";
    return uid.toString();
  });

  // ── Send message ──────────────────────────────────────────────────────────
  const sendMessage = useCallback(() => {
    const content = msgInput.trim();
    if (!content || !activeConvId || !currentUser) return;

    const tempId = `${Date.now()}-${Math.random()}`;
    const optimistic: Message = {
      id: -Date.now(), // temp negative id
      conversation_id: activeConvId,
      sender_id: currentUser.id,
      sender_name: currentUser.display_name,
      content,
      created_at: new Date().toISOString(),
      client_temp_id: tempId,
      status_summary: "sent",
      pending: true,
    };

    appendMessage(activeConvId, optimistic);
    setMsgInput("");

    // Stop typing indicator
    if (isTypingActive) {
      wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
      setIsTypingActive(false);
    }

    wsClient.send({
      type: "message:send",
      conversation_id: activeConvId,
      content,
      client_temp_id: tempId,
    });

    // Auto-resize textarea
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [msgInput, activeConvId, currentUser, isTypingActive, appendMessage]);

  // ── Handle typing ─────────────────────────────────────────────────────────
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMsgInput(e.target.value);
    // Auto-resize
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";

    if (!activeConvId) return;

    // Send typing:start if not already typing
    if (!isTypingActive && e.target.value.trim()) {
      wsClient.send({ type: "typing:start", conversation_id: activeConvId });
      setIsTypingActive(true);
    }

    // Reset auto-stop timer
    if (typingTimer) clearTimeout(typingTimer);
    const t = setTimeout(() => {
      if (activeConvId) wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
      setIsTypingActive(false);
    }, 3000);
    setTypingTimer(t);
  }, [activeConvId, isTypingActive, typingTimer]);

  // ── Open DM from new chat panel ───────────────────────────────────────────
  const openDm = useCallback(async (userId: number) => {
    if (!token) return;
    try {
      const conv = await conversationsApi.create(token, {
        type: "direct",
        member_user_ids: [userId],
      });
      upsertConversation(conv);
      setActiveConv(conv.id);
      setIsComposing(false);
      setActiveNav("chats");
    } catch (e) {
      console.error("Failed to open DM", e);
    }
  }, [token, upsertConversation, setActiveConv]);

  // ── Get conversation display name ─────────────────────────────────────────
  function getConvName(conv: Conversation, myId?: number): string {
    if (conv.type === "group") return conv.name ?? "Group";
    return conv.peer_user?.display_name ?? "Unknown";
  }

  // ── Get conversation display initials ─────────────────────────────────────
  function getConvInitials(conv: Conversation): string {
    const name = getConvName(conv, currentUser?.id);
    return initials(name);
  }

  // ── Get conversation subtitle for chat header ─────────────────────────────
  function getConvSubtitle(conv: Conversation): string {
    if (conv.type === "group") {
      // TODO: could show member count from detail
      return "Group";
    }
    if (conv.peer_user?.is_online) return "Online";
    if (conv.peer_user?.last_seen_at) return `Last seen ${timeAgo(conv.peer_user.last_seen_at)}`;
    return "Offline";
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Render: Left panel content
  // ─────────────────────────────────────────────────────────────────────────
  const renderLeftPanel = () => {
    if (activeNav === "calls") return <CallsPanel />;
    if (activeNav === "stories") return (
      <StoriesPanel
        currentUser={currentUser}
        activeStoryId={activeStoryId}
        setActiveStoryId={setActiveStoryId}
        userStories={userStories}
        onAddStoryClick={() => setShowStoryChoiceModal(true)}
      />
    );
    if (activeNav === "settings") return <SettingsPanel activeTab={settingsTab} setActiveTab={setSettingsTab} theme={theme} setTheme={setTheme} />;


    // Chats
    return (
      <>
        {/* Header */}
        <div className="panel-header">
          <span className="panel-title">Chats</span>
          <div className="panel-header-actions" style={{ position: "relative" }}>
            <button className="icon-btn" aria-label="New chat" title="New chat (compose)" onClick={() => setIsComposing(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            </button>
            <button className="icon-btn" aria-label="More options">
              <MoreHorizontal size={20} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="search-row">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              id="main-search"
              className="search-input"
              placeholder="Search"
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
            />
            {searchQ && <button onClick={() => setSearchQ("")} style={{ color: "var(--text-muted)", display: "flex" }}><X size={14} /></button>}
          </div>
          <button className="filter-btn" aria-label="Filter">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" y1="6" x2="20" y2="6" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="11" y1="18" x2="13" y2="18" />
            </svg>
          </button>
        </div>

        {/* Conversation list */}
        <div className="conv-list">
          {filteredConvs.length === 0 ? (
            <div className="no-chats">
              <div className="no-chats-title">No chats yet</div>
              <div className="no-chats-sub">Start a new conversation with the ✏️ button above.</div>
            </div>
          ) : (
            filteredConvs.map(conv => (
              <ConversationListItem
                key={conv.id}
                conversation={conv}
                displayName={getConvName(conv, currentUser?.id)}
                displayInitials={getConvInitials(conv)}
                isActive={conv.id === activeConvId}
                myId={currentUser?.id}
                onClick={() => {
                  setActiveConv(conv.id);
                  setActiveNav("chats");
                }}
              />
            ))
          )}
        </div>
      </>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Render: New Chat compose panel
  // ─────────────────────────────────────────────────────────────────────────
  const renderCompose = () => (
    <div className="left-panel" style={{ position: "absolute", inset: 0, zIndex: 10, background: "var(--bg-left-panel)" }}>
      <div className="new-chat-header">
        <button className="back-btn" onClick={() => { setIsComposing(false); setContactSearch(""); setContactResults([]); }}>
          <ChevronLeft />
        </button>
        <span className="new-chat-title">New chat</span>
        <div style={{ width: 36 }} />
      </div>

      <div className="search-row" style={{ paddingTop: 0 }}>
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            className="search-input"
            placeholder="Name, username, or number"
            value={contactSearch}
            onChange={e => setContactSearch(e.target.value)}
            autoFocus
          />
        </div>
      </div>

      <div className="new-chat-options">
        <button className="new-chat-option" onClick={() => { setShowNewGroup(true); setIsComposing(false); }}>
          <div className="new-chat-option-icon"><Users /></div>
          <span className="new-chat-option-label">New group</span>
        </button>
        <button className="new-chat-option" onClick={() => setContactSearch("@")}>
          <div className="new-chat-option-icon"><AtSign /></div>
          <span className="new-chat-option-label">Find by username</span>
        </button>
        <button className="new-chat-option" onClick={() => setContactSearch("+")}>
          <div className="new-chat-option-icon"><Hash /></div>
          <span className="new-chat-option-label">Find by phone number</span>
        </button>
      </div>

      <div className="contacts-section-header">
        {contactSearch ? "Search results" : "Contacts"}
      </div>

      <div className="conv-list">
        {(contactSearch ? contactResults : contacts).map((c) => {
          const id = "contact_user_id" in c ? (c as {contact_user_id: number}).contact_user_id : (c as UserType).id;
          const name = (c as {display_name: string}).display_name;
          const uname = (c as {username: string}).username;
          return (
            <button key={id} className="new-chat-option" style={{ gap: 12, padding: "8px 12px" }} onClick={() => openDm(id)}>
              <div className="avatar" style={{ width: 44, height: 44, background: avatarColor(name), fontSize: 16 }}>
                {initials(name)}
              </div>
              <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                <span className="new-chat-option-label">{name}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>@{uname}</span>
              </div>
            </button>
          );
        })}
        {contactSearch && contactResults.length === 0 && (
          <div className="no-chats"><div className="no-chats-sub">No users found</div></div>
        )}
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // Render: Right pane (chat or welcome)
  // ─────────────────────────────────────────────────────────────────────────
  const renderRightPane = () => {
    if (activeNav === "settings") {
      return (
        <div className="chat-pane">
          <SettingsContentPane tab={settingsTab} />
        </div>
      );
    }

    if (activeNav === "stories") {
      return (
        <StoriesRightPane
          activeStoryId={activeStoryId}
          currentUser={currentUser}
          userStories={userStories}
          onAddStoryClick={() => setShowStoryChoiceModal(true)}
          onClose={() => setActiveStoryId(null)}
        />
      );
    }



    if (!activeConv) return <WelcomePane />;

    const convName = getConvName(activeConv, currentUser?.id);
    const convInitials = getConvInitials(activeConv);
    const subtitle = getConvSubtitle(activeConv);
    const isGroup = activeConv.type === "group";

    return (
      <div className="chat-pane">
        {/* Header */}
        <ChatHeader
          name={convName}
          avatarInitials={convInitials}
          subtitle={subtitle}
          avatarColor={avatarColor(convName)}
          isGroup={isGroup}
          isOnline={!isGroup && (activeConv.peer_user?.is_online ?? false)}
          onHeaderClick={() => isGroup && setShowGroupInfo(!showGroupInfo)}
        />

        {/* Messages */}
        <div
          ref={messageAreaRef}
          className="message-area"
          onScroll={handleScroll}
        >
          {loadingOlderMsgs && (
            <div style={{ textAlign: "center", padding: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Loading older messages…
            </div>
          )}

          {loadingMsgs && activeMessages.length === 0 ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: 13 }}>
              Loading messages…
            </div>
          ) : (
            messagesWithMeta.map(({ msg, isFirst, isLast, showDate }) => (
              <div key={msg.client_temp_id ?? msg.id}>
                {showDate && <DateSeparator date={formatDateSep(msg.created_at)} />}
                <MessageBubble
                  message={msg}
                  isFirstInGroup={isFirst}
                  isLastInGroup={isLast}
                  isOwn={msg.sender_id === currentUser?.id}
                  senderName={isGroup && msg.sender_id !== currentUser?.id ? (msg.sender_name ?? undefined) : undefined}
                />
              </div>
            ))
          )}

          {/* Typing indicator */}
          {typingSet.size > 0 && (
            <TypingIndicator names={typingNames} />
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input bar */}
        <div className="input-bar">
          <button className="input-bar-btn" aria-label="Emoji" title="Emoji">
            <Smile size={22} strokeWidth={1.75} />
          </button>

          <div className="message-input-wrap">
            <textarea
              ref={textareaRef}
              className="message-input"
              placeholder="Message"
              rows={1}
              value={msgInput}
              onChange={handleInputChange}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              onBlur={() => {
                if (activeConvId && isTypingActive) {
                  wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
                  setIsTypingActive(false);
                }
              }}
            />
          </div>

          {msgInput.trim() ? (
            <button
              className="input-bar-btn"
              aria-label="Send"
              title="Send (Enter)"
              style={{ color: "var(--accent)" }}
              onClick={sendMessage}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          ) : (
            <>
              <button className="input-bar-btn" aria-label="Attach file"><Paperclip size={20} strokeWidth={1.75} /></button>
              <button className="input-bar-btn" aria-label="Voice message"><Mic2 size={20} strokeWidth={1.75} /></button>
            </>
          )}
        </div>
      </div>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Main render
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden", background: "var(--bg-app)" }}>
        {/* Desktop Application Menu Bar (File, Edit, View, Window, Help) */}
        <DesktopMenuBar
          onOpenSettings={() => { setActiveNav("settings"); setSettingsTab("general"); }}
          onLogout={() => { authApi.logout(token!).catch(() => {}); clearAuth(); }}
        />

        {/* Main 3-Pane Body */}
        <div style={{ display: "flex", flex: 1, width: "100%", overflow: "hidden" }}>
          {/* Nav Rail */}
          <nav className="nav-rail">
            <div className="nav-rail-top">
              {/* Hamburger menu button to toggle sidebar */}
              <button
                className="hamburger-btn"
                onClick={() => setSidebarOpen(prev => !prev)}
                aria-label="Toggle sidebar"
                title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              >
                <Menu size={20} strokeWidth={1.75} />
              </button>

              {NAV_ITEMS.map(({ id, Icon, label }) => (
                <button
                  key={id}
                  className={`nav-btn ${activeNav === id ? "active" : ""}`}
                  onClick={() => { setActiveNav(id); setActiveConv(null); }}
                  aria-label={label}
                  title={label}
                >
                  <Icon />
                </button>
              ))}
            </div>

            <div className="nav-rail-bottom">
              {/* WS status dot */}
              <div title={wsConnected ? "Connected" : "Connecting…"} style={{ marginBottom: 4 }}>
                {wsConnected
                  ? <Wifi size={16} color="var(--online-green)" />
                  : <WifiOff size={16} color="var(--text-muted)" />
                }
              </div>

              <button
                className={`nav-btn ${activeNav === "settings" ? "active" : ""}`}
                onClick={() => { setActiveNav("settings"); setActiveConv(null); }}
                aria-label="Settings"
                title="Settings"
              >
                <Settings />
              </button>

              <button
                className="nav-btn"
                aria-label="Log out"
                title="Log out"
                onClick={() => {
                  authApi.logout(token!).catch(() => {});
                  clearAuth();
                }}
              >
                <LogOut />
              </button>
            </div>
          </nav>

          {/* Left Panel (Conversation List) */}
          {sidebarOpen && (
            <div className="left-panel" style={{ position: "relative", overflow: "hidden" }}>
              {renderLeftPanel()}
              {isComposing && activeNav === "chats" && renderCompose()}
            </div>
          )}

          {/* Right Pane */}
          {renderRightPane()}

          {/* Group Info Panel */}
          {showGroupInfo && activeConvId && activeConv?.type === "group" && (
            <GroupInfoPanel convId={activeConvId} />
          )}
        </div>
      </div>


      {/* Modals & Overlays */}
      {showNewGroup && <NewGroupModal />}

      {/* Hidden file picker for Photo/Video stories */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {/* Story Choice Modal */}
      {showStoryChoiceModal && (
        <CreateStoryChoiceModal
          onSelectPhotoVideo={() => {
            setShowStoryChoiceModal(false);
            fileInputRef.current?.click();
          }}
          onSelectText={() => {
            setShowStoryChoiceModal(false);
            setShowTextStoryModal(true);
          }}
          onClose={() => setShowStoryChoiceModal(false)}
        />
      )}

      {/* Text Story Editor Modal */}
      {showTextStoryModal && (
        <TextStoryEditorModal
          onAddTextStory={handleAddTextStory}
          onClose={() => setShowTextStoryModal(false)}
        />
      )}

      {/* Toast notifications */}
      <ToastContainer />
    </>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// Sub-panels
// ─────────────────────────────────────────────────────────────────────────────

function WelcomePane() {
  return (
    <div className="chat-pane" style={{ justifyContent: "center", alignItems: "center", position: "relative" }}>
      <div className="empty-state">
        <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
          <circle cx="40" cy="40" r="38" fill="#3A76F0" />
          <path d="M40 17C26.2 17 15 27.4 15 40.2c0 5.8 2.2 11.1 5.8 15.2l-3.8 9.6 10.5-3.7C31 63.3 35.4 64.8 40 64.8c13.8 0 25-10.4 25-24.6C65 27.4 53.8 17 40 17z" fill="white" />
        </svg>
        <div>
          <div className="empty-state-title">Welcome to Aura</div>
          <div className="empty-state-subtitle">Select a conversation to start chatting</div>
        </div>
      </div>
      <div className="nonprofit-note">Aura is fast, private &amp; encrypted</div>
    </div>
  );
}

function CallsPanel() {
  return (
    <>
      <div className="panel-header">
        <span className="panel-title">Calls</span>
        <div className="panel-header-actions">
          <button className="icon-btn"><PhoneCall size={20} strokeWidth={1.75} /></button>
          <button className="icon-btn"><MoreHorizontal size={20} strokeWidth={1.75} /></button>
        </div>
      </div>
      <div className="search-row">
        <div className="search-input-wrap"><Search size={14} /><input className="search-input" placeholder="Search" /></div>
      </div>
      <div className="calls-create-link">
        <div className="calls-create-icon"><Link2 /></div>
        <span className="calls-create-label">Create a Call Link</span>
      </div>
      <div className="no-chats" style={{ flex: 1 }}>
        <div className="no-chats-title">No calls</div>
        <div className="no-chats-sub">Voice &amp; video calls coming soon</div>
      </div>
    </>
  );
}

function StoriesPanel({
  currentUser,
  activeStoryId,
  setActiveStoryId,
  userStories,
  onAddStoryClick,
}: {
  currentUser: UserType | null;
  activeStoryId: string | null;
  setActiveStoryId: (id: string | null) => void;
  userStories: MyStoryItem[];
  onAddStoryClick: () => void;
}) {
  const [search, setSearch] = useState("");
  const name = currentUser?.display_name ?? "User";
  const userInitials = initials(name);
  const color = avatarColor(name);
  const latestStory = userStories[0];

  return (
    <>
      {/* Header */}
      <div className="panel-header">
        <span className="panel-title">Stories</span>
        <div className="panel-header-actions">
          <button className="icon-btn" aria-label="Add story" title="Add story" onClick={onAddStoryClick}>
            <Plus size={20} strokeWidth={1.75} />
          </button>
          <button className="icon-btn" aria-label="More options" title="More options">
            <MoreHorizontal size={20} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="search-row">
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            className="search-input"
            placeholder="Search"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Story items list */}
      <div className="conv-list">
        {/* 1. My Story */}
        <button
          className={`conv-item ${activeStoryId === "my-story" ? "active" : ""}`}
          onClick={() => {
            if (userStories.length > 0) {
              setActiveStoryId("my-story");
            } else {
              onAddStoryClick();
            }
          }}
        >
          <div style={{ position: "relative", flexShrink: 0 }}>
            {latestStory && latestStory.type === "photo" && latestStory.mediaUrl ? (
              <img
                src={latestStory.mediaUrl}
                alt="My Story"
                style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", border: "2px solid #3A76F0" }}
              />
            ) : latestStory && latestStory.type === "video" && latestStory.mediaUrl ? (
              <video
                src={latestStory.mediaUrl}
                style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", border: "2px solid #3A76F0" }}
              />
            ) : (
              <div
                className="avatar"
                style={{ width: 44, height: 44, background: color, fontSize: 16, borderRadius: "50%" }}
              >
                {userInitials}
              </div>
            )}
            {/* Plus badge on bottom-right of avatar */}
            <div
              style={{
                position: "absolute",
                bottom: -2,
                right: -2,
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: "#3A76F0",
                border: "2px solid var(--bg-sidebar)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                lineHeight: 1,
              }}
              onClick={e => {
                e.stopPropagation();
                onAddStoryClick();
              }}
              title="Add story"
            >
              +
            </div>
          </div>

          <div className="conv-content">
            <div className="conv-name-row">
              <span className="conv-name">My Story</span>
            </div>
            <div className="conv-preview-row">
              <span className="conv-preview" style={{ color: "var(--text-muted)" }}>
                {userStories.length > 0
                  ? `${userStories.length} ${userStories.length === 1 ? "story" : "stories"}`
                  : "Add a story"}
              </span>
            </div>
          </div>
        </button>

        {/* 2. Official Aura Story */}
        <button
          className={`conv-item ${activeStoryId === "aura-official" ? "active" : ""}`}
          onClick={() => setActiveStoryId("aura-official")}
        >
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div
              className="avatar"
              style={{
                width: 44, height: 44,
                background: "#3A76F0",
                fontSize: 16,
                borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <svg width="22" height="22" viewBox="0 0 80 80" fill="none">
                <circle cx="40" cy="40" r="38" fill="#3A76F0" />
                <path d="M40 17C26.2 17 15 27.4 15 40.2c0 5.8 2.2 11.1 5.8 15.2l-3.8 9.6 10.5-3.7C31 63.3 35.4 64.8 40 64.8c13.8 0 25-10.4 25-24.6C65 27.4 53.8 17 40 17z" fill="white" />
              </svg>
            </div>
          </div>

          <div className="conv-content">
            <div className="conv-name-row" style={{ gap: 4 }}>
              <span className="conv-name">Aura</span>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="6" fill="#3A76F0" />
                <path d="M4 7l2 2 4-4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="conv-preview-row">
              <span className="conv-preview">Official updates</span>
            </div>
          </div>

          {/* Thumbnail image on right side */}
          <div style={{
            width: 38,
            height: 38,
            borderRadius: 6,
            background: "linear-gradient(135deg, #3A76F0 0%, #60A5FA 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            flexShrink: 0,
            overflow: "hidden",
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
          }}>
            ✨
          </div>
        </button>
      </div>
    </>
  );
}

function StoriesRightPane({
  activeStoryId,
  currentUser,
  userStories,
  onAddStoryClick,
  onClose,
}: {
  activeStoryId: string | null;
  currentUser: UserType | null;
  userStories: MyStoryItem[];
  onAddStoryClick: () => void;
  onClose: () => void;
}) {
  if (!activeStoryId) {
    return (
      <div className="chat-pane" style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 56,
            height: 56,
            borderRadius: 12,
            border: "2px solid var(--text-muted)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: 0.5,
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M4 16V6a2 2 0 0 1 2-2h10" />
            </svg>
          </div>
          <div style={{ fontSize: 14, color: "var(--text-muted)", fontWeight: 500 }}>
            Click to view a story
          </div>
        </div>
      </div>
    );
  }

  const isMyStory = activeStoryId === "my-story";
  const name = isMyStory ? (currentUser?.display_name ?? "My Story") : "Aura";
  const initialsText = initials(name);
  const currentStory = isMyStory ? userStories[0] : null;

  return (
    <div className="chat-pane" style={{ background: "#111", color: "#fff", position: "relative" }}>
      {/* Top progress bar */}
      <div style={{ position: "absolute", top: 12, left: 16, right: 16, height: 3, background: "rgba(255,255,255,0.2)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: "100%", background: "#fff", borderRadius: 2 }} />
      </div>

      {/* Header */}
      <div style={{ position: "absolute", top: 24, left: 16, right: 16, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: "50%", background: isMyStory ? avatarColor(name) : "#3A76F0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: "#fff" }}>
            {isMyStory ? initialsText : "A"}
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#fff", display: "flex", alignItems: "center", gap: 4 }}>
              {name}
              {!isMyStory && (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <circle cx="7" cy="7" r="6" fill="#3A76F0" />
                  <path d="M4 7l2 2 4-4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)" }}>
              {isMyStory ? (currentStory ? "Just now" : "Add a story") : "2h ago"}
            </div>
          </div>
        </div>
        <button onClick={onClose} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
          <X size={20} />
        </button>
      </div>

      {/* Story content display */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <div style={{
          width: "100%",
          maxWidth: 360,
          aspectRatio: "9/16",
          maxHeight: "70vh",
          background: isMyStory
            ? (currentStory?.gradient ?? "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)")
            : "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)",
          borderRadius: 16,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          textAlign: "center",
          boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
          border: "1px solid rgba(255,255,255,0.1)",
          overflow: "hidden",
          position: "relative",
        }}>
          {isMyStory ? (
            currentStory ? (
              currentStory.type === "photo" && currentStory.mediaUrl ? (
                <img
                  src={currentStory.mediaUrl}
                  alt="Story"
                  style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 12 }}
                />
              ) : currentStory.type === "video" && currentStory.mediaUrl ? (
                <video
                  src={currentStory.mediaUrl}
                  autoPlay
                  loop
                  controls
                  style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 12 }}
                />
              ) : (
                <div style={{ fontSize: 22, fontWeight: 700, padding: 16, color: "#fff", lineHeight: 1.4 }}>
                  {currentStory.text}
                </div>
              )
            ) : (
              <>
                <div
                  style={{
                    width: 64, height: 64, borderRadius: "50%",
                    background: "rgba(255,255,255,0.15)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    marginBottom: 16, cursor: "pointer",
                  }}
                  onClick={onAddStoryClick}
                >
                  <Plus size={32} color="#fff" />
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>Create your Story</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", marginBottom: 16 }}>
                  Share photos, videos or text that disappear after 24 hours
                </div>
                <button
                  onClick={onAddStoryClick}
                  style={{
                    padding: "8px 18px", borderRadius: 20,
                    background: "#3A76F0", color: "#fff",
                    fontSize: 14, fontWeight: 600, border: "none",
                    cursor: "pointer", fontFamily: "var(--font)",
                  }}
                >
                  Add to Story
                </button>
              </>
            )
          ) : (
            <>
              <div style={{ fontSize: 36, marginBottom: 16 }}>✨</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Welcome to Aura Stories</div>
              <div style={{ fontSize: 14, color: "rgba(255,255,255,0.85)", lineHeight: 1.5 }}>
                Private, end-to-end encrypted stories for your close friends and groups.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CreateStoryChoiceModal({
  onSelectPhotoVideo,
  onSelectText,
  onClose,
}: {
  onSelectPhotoVideo: () => void;
  onSelectText: () => void;
  onClose: () => void;
}) {
  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 600,
        background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--bg-sidebar)",
          borderRadius: 16,
          padding: 24,
          width: "100%",
          maxWidth: 380,
          boxShadow: "var(--shadow-dropdown)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>Add to Story</span>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Photo / Video Option */}
          <button
            style={{
              display: "flex", alignItems: "center", gap: 14,
              padding: "14px 16px", borderRadius: 12,
              border: "1.5px solid var(--border)",
              background: "var(--bg-list-hover)",
              cursor: "pointer", textAlign: "left",
              fontFamily: "var(--font)", transition: "border-color 0.15s",
            }}
            onClick={onSelectPhotoVideo}
          >
            <div style={{
              width: 42, height: 42, borderRadius: "50%",
              background: "var(--accent-light)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "var(--accent)", flexShrink: 0,
            }}>
              <Camera size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>Photo or Video Story</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>Upload a photo or video from your desktop</div>
            </div>
          </button>

          {/* Text Option */}
          <button
            style={{
              display: "flex", alignItems: "center", gap: 14,
              padding: "14px 16px", borderRadius: 12,
              border: "1.5px solid var(--border)",
              background: "var(--bg-list-hover)",
              cursor: "pointer", textAlign: "left",
              fontFamily: "var(--font)", transition: "border-color 0.15s",
            }}
            onClick={onSelectText}
          >
            <div style={{
              width: 42, height: 42, borderRadius: "50%",
              background: "rgba(155, 91, 224, 0.12)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#9B5BE0", flexShrink: 0,
            }}>
              <FileText size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>Text Story</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>Type custom text with colorful backgrounds</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

function TextStoryEditorModal({
  onAddTextStory,
  onClose,
}: {
  onAddTextStory: (text: string, gradient: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const GRADIENTS = [
    { id: "blue", label: "Blue", bg: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)" },
    { id: "sunset", label: "Sunset", bg: "linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)" },
    { id: "emerald", label: "Emerald", bg: "linear-gradient(135deg, #10B981 0%, #059669 100%)" },
    { id: "purple", label: "Purple", bg: "linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)" },
    { id: "midnight", label: "Midnight", bg: "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)" },
  ];
  const [selectedGrad, setSelectedGrad] = useState(GRADIENTS[0].bg);

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 650,
        background: "rgba(0,0,0,0.75)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--bg-sidebar)",
          borderRadius: 16,
          padding: 24,
          width: "100%",
          maxWidth: 420,
          boxShadow: "var(--shadow-dropdown)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>Create Text Story</span>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {/* Story Card Preview */}
        <div style={{
          width: "100%",
          height: 240,
          borderRadius: 14,
          background: selectedGrad,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          color: "#fff",
          textAlign: "center",
          fontSize: 18,
          fontWeight: 600,
          overflow: "hidden",
        }}>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Type your story..."
            style={{
              width: "100%",
              height: "100%",
              background: "transparent",
              border: "none",
              outline: "none",
              color: "#fff",
              textAlign: "center",
              fontSize: 18,
              fontWeight: 600,
              resize: "none",
              fontFamily: "var(--font)",
            }}
            autoFocus
          />
        </div>

        {/* Background color selectors */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8 }}>Background Color</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {GRADIENTS.map(g => (
              <button
                key={g.id}
                onClick={() => setSelectedGrad(g.bg)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  background: g.bg,
                  border: selectedGrad === g.bg ? "3px solid var(--accent)" : "2px solid transparent",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>
        </div>

        {/* Share Button */}
        <button
          disabled={!text.trim()}
          onClick={() => onAddTextStory(text.trim(), selectedGrad)}
          style={{
            height: 44,
            borderRadius: 10,
            background: text.trim() ? "var(--accent)" : "var(--border)",
            color: "#fff",
            fontSize: 15,
            fontWeight: 600,
            border: "none",
            cursor: text.trim() ? "pointer" : "not-allowed",
            fontFamily: "var(--font)",
          }}
        >
          Share to Story
        </button>
      </div>
    </div>
  );
}



// ─────────────────────────────────────────────────────────────────────────────
// Settings content pane (right side)
// ─────────────────────────────────────────────────────────────────────────────
function SettingsContentPane({ tab }: { tab: string }) {
  const { currentUser, theme, setTheme } = useStore();
  const [checked, setChecked] = useState(new Set(["spell","formatting","link","emoticon","updates","login","minimize","notify","notifycalls","read","typing"]));
  const toggle = (k: string) => setChecked(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const TITLE: Record<string, string> = {
    profile: "Profile", general: "General", appearance: "Appearance",
    chats: "Chats", calls: "Calls", notifications: "Notifications",
    privacy: "Privacy", data: "Data usage", backups: "Backups", donate: "Donate to Aura",
  };



  return (
    <>
      <div className="settings-content-title">{TITLE[tab] ?? tab}</div>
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
              <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8, fontStyle: "italic" }}>"{currentUser.status_message}"</div>
            )}
          </div>
        )}

        {tab === "appearance" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            <div className="settings-row">
              <span className="settings-row-label">Theme</span>
              <div style={{ display: "flex", gap: 8 }}>
                {(["light", "dark"] as const).map(t => (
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
              { k: "login", l: "Open at computer login" },
              { k: "minimize", l: "Minimize to system tray" },
              { k: "updates", l: "Automatically download updates" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
          </div>
        )}

        {tab === "chats" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "spell", l: "Spell check" },
              { k: "formatting", l: "Show text formatting" },
              { k: "link", l: "Generate link previews" },
              { k: "emoticon", l: "Convert emoticons to emoji" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row">
                <span className="settings-row-label">{l}</span>
                <div className={`sig-checkbox ${checked.has(k) ? "checked" : ""}`} onClick={() => toggle(k)} />
              </div>
            ))}
          </div>
        )}

        {tab === "notifications" && (
          <div className="settings-section" style={{ margin: "0 16px 16px" }}>
            {[
              { k: "notify", l: "Enable notifications" },
              { k: "notifycalls", l: "Show notifications for calls" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row">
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
              { k: "read", l: "Read receipts" },
              { k: "typing", l: "Typing indicators" },
            ].map(({ k, l }) => (
              <div key={k} className="settings-row">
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
