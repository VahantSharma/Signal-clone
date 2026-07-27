"use client";

// ═══════════════════════════════════════════════════════════════════════════
// AppShell — main application layout, fully wired to backend
//
// Layout: NavRail | LeftPanel | ChatPane (| GroupInfoPanel)
//
// Responsibilities:
//   - Connects WebSocket on mount (via useWebSocket hook)
//   - Loads conversation list from API
//   - Loads messages when conversation is selected (via useMessageLoader)
//   - Handles message send (optimistic + WS confirmation)
//   - Typing indicators (via useTypingIndicator hook)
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
  Search, MoreHorizontal, X,
  PhoneCall, Link2,
  Smile, Paperclip, Mic2,
  LogOut, Wifi, WifiOff, Menu,
} from "lucide-react";

import { useStore } from "@/lib/store";
import { conversationsApi, contactsApi, authApi } from "@/lib/api";
import { wsClient } from "@/lib/ws";
import useWebSocket from "@/hooks/useWebSocket";
import useMessageLoader from "@/hooks/useMessageLoader";
import useTypingIndicator from "@/hooks/useTypingIndicator";
import type { Conversation, Message } from "@/lib/types";

import ConversationListItem from "./ConversationListItem";
import ChatHeader from "./ChatHeader";
import MessageBubble from "./MessageBubble";
import DateSeparator from "./DateSeparator";
import SettingsPanel from "./SettingsPanel";
import TypingIndicator from "./TypingIndicator";
import ToastContainer from "./ToastContainer";
import GroupInfoPanel from "./GroupInfoPanel";
import NewGroupModal from "./NewGroupModal";
import ComposePanel from "./ComposePanel";
import SettingsContentPane from "./SettingsContentPane";
import {
  StoriesPanel, StoriesRightPane,
  CreateStoryChoiceModal, TextStoryEditorModal,
  useStories,
} from "./Stories";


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

// ═════════════════════════════════════════════════════════════════════════════
// Main AppShell
// ═════════════════════════════════════════════════════════════════════════════
export default function AppShell() {
  // ── Global state ─────────────────────────────────────────────────────────
  const {
    token, currentUser, clearAuth,
    conversations, setConversations, setActiveConv,
    activeConvId,
    messages,
    typingUsers,
    setContacts,
    theme, setTheme,
    showNewGroup, setShowNewGroup,
    showGroupInfo, setShowGroupInfo,
    wsConnected,
    appendMessage,
    addToast,
  } = useStore();

  // ── Local UI state ────────────────────────────────────────────────────────
  const [activeNav, setActiveNav]     = useState("chats");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isComposing, setIsComposing] = useState(false);
  const [searchQ, setSearchQ]         = useState("");
  const [msgInput, setMsgInput]       = useState("");
  const [settingsTab, setSettingsTab] = useState("profile");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageAreaRef = useRef<HTMLDivElement>(null);
  const textareaRef    = useRef<HTMLTextAreaElement>(null);

  // ── Stories state (self-contained hook) ───────────────────────────────────
  const {
    activeStoryId, setActiveStoryId,
    userStories,
    showStoryChoiceModal, setShowStoryChoiceModal,
    showTextStoryModal, setShowTextStoryModal,
    fileInputRef, handleFileChange, handleAddTextStory,
  } = useStories();

  // ── Connect WebSocket ────────────────────────────────────────────────────
  useWebSocket();

  // ── Load conversations & contacts on mount ───────────────────────────────
  useEffect(() => {
    if (!token) return;
    conversationsApi.list(token).then(setConversations).catch(console.error);
    contactsApi.list(token).then(setContacts).catch(console.error);
  }, [token, setConversations, setContacts]);

  // ── Message loading (extracted hook) ────────────────────────────────────
  const { loadingMsgs, loadingOlderMsgs, handleScroll: handleAreaScroll } = useMessageLoader();

  // ── Typing indicator (extracted hook) ───────────────────────────────────
  const { onInputChange: notifyTyping, stopTyping, isTypingRef } = useTypingIndicator(activeConvId);

  // ── Scroll to bottom on new messages ─────────────────────────────────────
  const activeMessageCount = activeConvId ? (messages[activeConvId] ?? []).length : 0;
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessageCount]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showNewGroup) { setShowNewGroup(false); return; }
        if (isComposing) { setIsComposing(false); return; }
        if (showGroupInfo) { setShowGroupInfo(false); return; }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        document.getElementById("main-search")?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [showNewGroup, isComposing, showGroupInfo, setShowNewGroup, setShowGroupInfo]);

  // ── Derived data ─────────────────────────────────────────────────────────
  const activeConv = conversations.find((c) => c.id === activeConvId);

  const filteredConvs = useMemo(
    () =>
      conversations.filter((c) => {
        const q = searchQ.toLowerCase();
        const name = getConvName(c);
        return name.toLowerCase().includes(q) || c.last_message?.content.toLowerCase().includes(q);
      }),
    [conversations, searchQ],
  );

  const activeMessages = useMemo(
    () => (activeConvId ? (messages[activeConvId] ?? []) : []),
    [messages, activeConvId],
  );

  const messagesWithMeta = useMemo(
    () =>
      activeMessages.map((msg, idx) => {
        const prev = activeMessages[idx - 1];
        const next = activeMessages[idx + 1];
        const isFirst = !prev || prev.sender_id !== msg.sender_id || !isSameDay(prev.created_at, msg.created_at);
        const isLast  = !next || next.sender_id !== msg.sender_id || !isSameDay(next.created_at, msg.created_at);
        const showDate = !prev || !isSameDay(prev.created_at, msg.created_at);
        return { msg, isFirst, isLast, showDate };
      }),
    [activeMessages],
  );

  const typingSet = activeConvId ? (typingUsers[activeConvId] ?? new Set()) : new Set<number>();
  const typingNames = Array.from(typingSet).map((uid) => uid === activeConv?.peer_user?.id ? activeConv.peer_user.display_name : activeConv?.type === "group" ? "Someone" : "Contact");

  // ── Send message ──────────────────────────────────────────────────────────
  const sendMessage = useCallback(() => {
    const content = msgInput.trim();
    if (!content || !activeConvId || !currentUser) return;

    const tempId = `${Date.now()}-${Math.random()}`;
    const optimistic: Message = {
      id: -Date.now(),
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
    stopTyping();

    wsClient.send({
      type: "message:send",
      conversation_id: activeConvId,
      content,
      client_temp_id: tempId,
    });

    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [msgInput, activeConvId, currentUser, appendMessage, stopTyping]);

  // ── Handle input change ────────────────────────────────────────────────────
  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setMsgInput(e.target.value);
      e.target.style.height = "auto";
      e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
      notifyTyping(e.target.value);
    },
    [notifyTyping],
  );

  // ── Conversation display helpers ─────────────────────────────────────────
  function getConvName(conv: Conversation): string {
    if (conv.type === "group") return conv.name ?? "Group";
    return conv.peer_user?.display_name ?? "Unknown";
  }

  function getConvInitials(conv: Conversation): string {
    return initials(getConvName(conv));
  }

  function getConvSubtitle(conv: Conversation): string {
    if (conv.type === "group") return "Group";
    if (conv.peer_user?.is_online) return "Online";
    if (conv.peer_user?.last_seen_at) return `Last seen ${timeAgo(conv.peer_user.last_seen_at)}`;
    return "Offline";
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Render: Left panel content
  // ─────────────────────────────────────────────────────────────────────────
  const renderLeftPanel = () => {
    if (activeNav === "calls") return <CallsPanel onUnavailable={() => addToast({ type: "info", title: "Calls aren’t available yet", body: "Voice and video calling are outside this demo." })} />;
    if (activeNav === "stories") return (
      <StoriesPanel
        currentUser={currentUser}
        activeStoryId={activeStoryId}
        setActiveStoryId={setActiveStoryId}
        userStories={userStories}
        onAddStoryClick={() => setShowStoryChoiceModal(true)}
      />
    );
    if (activeNav === "settings") return (
      <SettingsPanel activeTab={settingsTab} setActiveTab={setSettingsTab} theme={theme} setTheme={setTheme} />
    );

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
              onChange={(e) => setSearchQ(e.target.value)}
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
            filteredConvs.map((conv) => (
              <ConversationListItem
                key={conv.id}
                conversation={conv}
                displayName={getConvName(conv)}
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

    const convName = getConvName(activeConv);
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
          onUnavailable={(feature) => addToast({ type: "info", title: `${feature} isn’t available yet`, body: "This demo keeps the conversation flow focused." })}
        />

        {/* Messages */}
        <div
          ref={messageAreaRef}
          className="message-area"
          onScroll={() => handleAreaScroll(messageAreaRef.current)}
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

          {typingSet.size > 0 && <TypingIndicator names={typingNames} />}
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
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              onBlur={() => {
                if (activeConvId && isTypingRef.current) {
                  wsClient.send({ type: "typing:stop", conversation_id: activeConvId });
                  isTypingRef.current = false;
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
      <div className={`app-shell ${activeConvId && activeNav === "chats" ? "has-active-chat" : ""}`} style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden", background: "var(--bg-app)" }}>
        {/* Desktop Application Menu Bar */}
        {/* Main 3-Pane Body */}
        <div style={{ display: "flex", flex: 1, width: "100%", overflow: "hidden" }}>
          {/* Nav Rail */}
          <nav className="nav-rail">
            <div className="nav-rail-top">
              <button
                className="hamburger-btn"
                onClick={() => setSidebarOpen((prev) => !prev)}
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
                onClick={() => { authApi.logout(token!).catch(() => {}); clearAuth(); }}
              >
                <LogOut />
              </button>
            </div>
          </nav>

          {/* Left Panel (Conversation List) */}
          {sidebarOpen && (
            <div className="left-panel" style={{ position: "relative", overflow: "hidden" }}>
              {renderLeftPanel()}
              {isComposing && activeNav === "chats" && (
                <ComposePanel onClose={() => setIsComposing(false)} />
              )}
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
// Sub-panels (small/stateless — kept inline)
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
          <div className="empty-state-title">Your conversations, in one place</div>
          <div className="empty-state-subtitle">Choose a chat from the left to pick up where you left off.</div>
        </div>
      </div>
      <div className="nonprofit-note">Relay — private messaging demo · verification mocked</div>
    </div>
  );
}

function CallsPanel({ onUnavailable }: { onUnavailable?: () => void }) {
  return (
    <>
      <div className="panel-header">
        <span className="panel-title">Calls</span>
        <div className="panel-header-actions">
          <button className="icon-btn" aria-label="Start a call" title="Calls unavailable" onClick={onUnavailable}><PhoneCall size={20} strokeWidth={1.75} /></button>
          <button className="icon-btn"><MoreHorizontal size={20} strokeWidth={1.75} /></button>
        </div>
      </div>
      <div className="search-row">
        <div className="search-input-wrap"><Search size={14} /><input className="search-input" placeholder="Search" /></div>
      </div>
      <button className="calls-create-link" onClick={onUnavailable}>
        <div className="calls-create-icon"><Link2 /></div>
        <span className="calls-create-label">Create a Call Link</span>
      </button>
      <div className="no-chats" style={{ flex: 1 }}>
        <div className="no-chats-title">No calls</div>
        <div className="no-chats-sub">Voice &amp; video calls coming soon</div>
      </div>
    </>
  );
}
