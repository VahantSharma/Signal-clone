"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Stories — left-panel list and right-pane viewer + story creation modals.
// Self-contained placeholder feature; does not touch backend.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useRef } from "react";
import { Search, MoreHorizontal, Plus, X, Camera, FileText } from "lucide-react";
import { initials, avatarColor } from "./AppShell";
import type { User } from "@/lib/types";

export interface StoryItem {
  id: string;
  type: "photo" | "video" | "text";
  mediaUrl?: string;
  text?: string;
  gradient?: string;
  createdAt: string;
}

// ── Hook: manages story state ──────────────────────────────────────────────

export function useStories() {
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [userStories, setUserStories] = useState<StoryItem[]>([]);
  const [showStoryChoiceModal, setShowStoryChoiceModal] = useState(false);
  const [showTextStoryModal, setShowTextStoryModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const isVideo = file.type.startsWith("video");
    setUserStories((prev) => [
      {
        id: `story-${Date.now()}`,
        type: isVideo ? "video" : "photo",
        mediaUrl: objectUrl,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setActiveStoryId("my-story");
    setShowStoryChoiceModal(false);
    e.target.value = "";
  };

  const handleAddTextStory = (text: string, gradient: string) => {
    setUserStories((prev) => [
      {
        id: `story-${Date.now()}`,
        type: "text",
        text,
        gradient,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setActiveStoryId("my-story");
    setShowTextStoryModal(false);
    setShowStoryChoiceModal(false);
  };

  return {
    activeStoryId,
    setActiveStoryId,
    userStories,
    showStoryChoiceModal,
    setShowStoryChoiceModal,
    showTextStoryModal,
    setShowTextStoryModal,
    fileInputRef,
    handleFileChange,
    handleAddTextStory,
  };
}

// ── StoriesPanel — left sidebar list ──────────────────────────────────────

export function StoriesPanel({
  currentUser,
  activeStoryId,
  setActiveStoryId,
  userStories,
  onAddStoryClick,
}: {
  currentUser: User | null;
  activeStoryId: string | null;
  setActiveStoryId: (id: string | null) => void;
  userStories: StoryItem[];
  onAddStoryClick: () => void;
}) {
  const [search, setSearch] = useState("");
  const name = currentUser?.display_name ?? "User";
  const userInitials = initials(name);
  const color = avatarColor(name);
  const latestStory = userStories[0];

  return (
    <>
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

      <div className="search-row">
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            className="search-input"
            placeholder="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="conv-list">
        {/* My Story */}
        <button
          className={`conv-item ${activeStoryId === "my-story" ? "active" : ""}`}
          onClick={() => {
            if (userStories.length > 0) setActiveStoryId("my-story");
            else onAddStoryClick();
          }}
        >
          <div style={{ position: "relative", flexShrink: 0 }}>
            {latestStory && latestStory.type === "photo" && latestStory.mediaUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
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
            <div
              style={{
                position: "absolute", bottom: -2, right: -2,
                width: 18, height: 18, borderRadius: "50%",
                background: "#3A76F0", border: "2px solid var(--bg-sidebar)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#fff", fontSize: 12, fontWeight: 700, lineHeight: 1,
                cursor: "pointer",
              }}
              onClick={(e) => { e.stopPropagation(); onAddStoryClick(); }}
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

        {/* Official story placeholder */}
        <button
          className={`conv-item ${activeStoryId === "app-official" ? "active" : ""}`}
          onClick={() => setActiveStoryId("app-official")}
        >
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div
              className="avatar"
              style={{
                width: 44, height: 44, background: "#3A76F0", fontSize: 16,
                borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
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
              <span className="conv-name">Relay</span>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="6" fill="#3A76F0" />
                <path d="M4 7l2 2 4-4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="conv-preview-row">
              <span className="conv-preview">Official updates</span>
            </div>
          </div>
          <div style={{
            width: 38, height: 38, borderRadius: 6,
            background: "linear-gradient(135deg, #3A76F0 0%, #60A5FA 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", fontSize: 14, fontWeight: 700, flexShrink: 0,
            overflow: "hidden", boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
          }}>
            ✨
          </div>
        </button>
      </div>
    </>
  );
}

// ── StoriesRightPane ─────────────────────────────────────────────────────

export function StoriesRightPane({
  activeStoryId,
  currentUser,
  userStories,
  onAddStoryClick,
  onClose,
}: {
  activeStoryId: string | null;
  currentUser: User | null;
  userStories: StoryItem[];
  onAddStoryClick: () => void;
  onClose: () => void;
}) {
  if (!activeStoryId) {
    return (
      <div className="chat-pane" style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 56, height: 56, borderRadius: 12,
            border: "2px solid var(--text-muted)",
            display: "flex", alignItems: "center", justifyContent: "center",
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
  const name = isMyStory ? (currentUser?.display_name ?? "My Story") : "Relay";
  const initialsText = initials(name);
  const currentStory = isMyStory ? userStories[0] : null;

  return (
    <div className="chat-pane" style={{ background: "#111", color: "#fff", position: "relative" }}>
      {/* Progress bar */}
      <div style={{ position: "absolute", top: 12, left: 16, right: 16, height: 3, background: "rgba(255,255,255,0.2)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: "100%", background: "#fff", borderRadius: 2 }} />
      </div>

      {/* Header */}
      <div style={{ position: "absolute", top: 24, left: 16, right: 16, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: "50%", background: isMyStory ? avatarColor(name) : "#3A76F0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: "#fff" }}>
            {isMyStory ? initialsText : "S"}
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

      {/* Content */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <div style={{
          width: "100%", maxWidth: 360, aspectRatio: "9/16", maxHeight: "70vh",
          background: isMyStory
            ? (currentStory?.gradient ?? "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)")
            : "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)",
          borderRadius: 16, display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center",
          padding: 16, textAlign: "center",
          boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
          border: "1px solid rgba(255,255,255,0.1)",
          overflow: "hidden", position: "relative",
        }}>
          {isMyStory ? (
            currentStory ? (
              currentStory.type === "photo" && currentStory.mediaUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={currentStory.mediaUrl} alt="Story" style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 12 }} />
              ) : currentStory.type === "video" && currentStory.mediaUrl ? (
                <video src={currentStory.mediaUrl} autoPlay loop controls style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 12 }} />
              ) : (
                <div style={{ fontSize: 22, fontWeight: 700, padding: 16, color: "#fff", lineHeight: 1.4 }}>
                  {currentStory.text}
                </div>
              )
            ) : (
              <>
                <div
                  style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16, cursor: "pointer" }}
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
                  style={{ padding: "8px 18px", borderRadius: 20, background: "#3A76F0", color: "#fff", fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: "var(--font)" }}
                >
                  Add to Story
                </button>
              </>
            )
          ) : (
            <>
              <div style={{ fontSize: 36, marginBottom: 16 }}>✨</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Welcome to Stories</div>
              <div style={{ fontSize: 14, color: "rgba(255,255,255,0.85)", lineHeight: 1.5 }}>
                Private story placeholders for your close friends and groups (encryption mocked).
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── CreateStoryChoiceModal ────────────────────────────────────────────────

export function CreateStoryChoiceModal({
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
      style={{ position: "fixed", inset: 0, zIndex: 600, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={onClose}
    >
      <div
        style={{ background: "var(--bg-sidebar)", borderRadius: 16, padding: 24, width: "100%", maxWidth: 380, boxShadow: "var(--shadow-dropdown)", display: "flex", flexDirection: "column", gap: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>Add to Story</span>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 12, border: "1.5px solid var(--border)", background: "var(--bg-list-hover)", cursor: "pointer", textAlign: "left", fontFamily: "var(--font)" }}
            onClick={onSelectPhotoVideo}
          >
            <div style={{ width: 42, height: 42, borderRadius: "50%", background: "var(--accent-light)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--accent)", flexShrink: 0 }}>
              <Camera size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>Photo or Video Story</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>Upload a photo or video from your desktop</div>
            </div>
          </button>
          <button
            style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 12, border: "1.5px solid var(--border)", background: "var(--bg-list-hover)", cursor: "pointer", textAlign: "left", fontFamily: "var(--font)" }}
            onClick={onSelectText}
          >
            <div style={{ width: 42, height: 42, borderRadius: "50%", background: "rgba(155, 91, 224, 0.12)", display: "flex", alignItems: "center", justifyContent: "center", color: "#9B5BE0", flexShrink: 0 }}>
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

// ── TextStoryEditorModal ──────────────────────────────────────────────────

export function TextStoryEditorModal({
  onAddTextStory,
  onClose,
}: {
  onAddTextStory: (text: string, gradient: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const GRADIENTS = [
    { id: "blue",     bg: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)" },
    { id: "sunset",   bg: "linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)" },
    { id: "emerald",  bg: "linear-gradient(135deg, #10B981 0%, #059669 100%)" },
    { id: "purple",   bg: "linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)" },
    { id: "midnight", bg: "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)" },
  ];
  const [selectedGrad, setSelectedGrad] = useState(GRADIENTS[0].bg);

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 650, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={onClose}
    >
      <div
        style={{ background: "var(--bg-sidebar)", borderRadius: 16, padding: 24, width: "100%", maxWidth: 420, boxShadow: "var(--shadow-dropdown)", display: "flex", flexDirection: "column", gap: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>Create Text Story</span>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div style={{ width: "100%", height: 240, borderRadius: 14, background: selectedGrad, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, color: "#fff", textAlign: "center", fontSize: 18, fontWeight: 600, overflow: "hidden" }}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type your story..."
            style={{ width: "100%", height: "100%", background: "transparent", border: "none", outline: "none", color: "#fff", textAlign: "center", fontSize: 18, fontWeight: 600, resize: "none", fontFamily: "var(--font)" }}
            autoFocus
          />
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8 }}>Background Color</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {GRADIENTS.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedGrad(g.bg)}
                style={{ width: 32, height: 32, borderRadius: "50%", background: g.bg, border: selectedGrad === g.bg ? "3px solid var(--accent)" : "2px solid transparent", cursor: "pointer" }}
              />
            ))}
          </div>
        </div>

        <button
          disabled={!text.trim()}
          onClick={() => onAddTextStory(text.trim(), selectedGrad)}
          style={{ height: 44, borderRadius: 10, background: text.trim() ? "var(--accent)" : "var(--border)", color: "#fff", fontSize: 15, fontWeight: 600, border: "none", cursor: text.trim() ? "pointer" : "not-allowed", fontFamily: "var(--font)" }}
        >
          Share to Story
        </button>
      </div>
    </div>
  );
}
