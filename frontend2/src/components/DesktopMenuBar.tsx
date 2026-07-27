"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DesktopMenuBar — top application menu bar (File, Edit, View, Window, Help)
// Matches real Signal / Aura Desktop app menu bar shown in reference photos.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef } from "react";

interface Props {
  onOpenSettings?: () => void;
  onLogout?: () => void;
}

type MenuKey = "file" | "edit" | "view" | "window" | "help" | null;

export default function DesktopMenuBar({ onOpenSettings, onLogout }: Props) {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close menu on click outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", handler);
    return () => window.removeEventListener("mousedown", handler);
  }, []);

  const toggleMenu = (key: MenuKey) => {
    setOpenMenu(prev => (prev === key ? null : key));
  };

  const handleAction = (action: () => void) => {
    setOpenMenu(null);
    action();
  };

  return (
    <div
      ref={containerRef}
      style={{
        height: 30,
        background: "var(--bg-sidebar)",
        borderBottom: "1px solid var(--divider)",
        display: "flex",
        alignItems: "center",
        padding: "0 8px",
        fontSize: 13,
        userSelect: "none",
        zIndex: 500,
        flexShrink: 0,
      }}
    >
      {/* App Icon + Name */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginRight: 12, paddingLeft: 4 }}>
        <svg width="14" height="14" viewBox="0 0 80 80" fill="none">
          <circle cx="40" cy="40" r="38" fill="#3A76F0" />
          <path d="M40 17C26.2 17 15 27.4 15 40.2c0 5.8 2.2 11.1 5.8 15.2l-3.8 9.6 10.5-3.7C31 63.3 35.4 64.8 40 64.8c13.8 0 25-10.4 25-24.6C65 27.4 53.8 17 40 17z" fill="white" />
        </svg>
        <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)" }}>Aura</span>
      </div>

      {/* Menu items list */}
      <div style={{ display: "flex", gap: 2 }}>
        {/* 1. File Menu */}
        <div style={{ position: "relative" }}>
          <button
            className={`desktop-menu-btn ${openMenu === "file" ? "active" : ""}`}
            onClick={() => toggleMenu("file")}
            onMouseEnter={() => openMenu && setOpenMenu("file")}
          >
            File
          </button>
          {openMenu === "file" && (
            <div className="desktop-dropdown">
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Sticker pack creator coming soon!"))}>
                Create/upload sticker pack
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => onOpenSettings?.())}>
                <span>Preferences...</span>
                <span className="shortcut">Ctrl+,</span>
              </div>
              <div className="desktop-dropdown-divider" />
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => onLogout?.())}>
                Quit Aura
              </div>
            </div>
          )}
        </div>

        {/* 2. Edit Menu */}
        <div style={{ position: "relative" }}>
          <button
            className={`desktop-menu-btn ${openMenu === "edit" ? "active" : ""}`}
            onClick={() => toggleMenu("edit")}
            onMouseEnter={() => openMenu && setOpenMenu("edit")}
          >
            Edit
          </button>
          {openMenu === "edit" && (
            <div className="desktop-dropdown">
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("undo"))}>
                <span>Undo</span>
                <span className="shortcut">Ctrl+Z</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("redo"))}>
                <span>Redo</span>
                <span className="shortcut">Ctrl+Y</span>
              </div>
              <div className="desktop-dropdown-divider" />
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("cut"))}>
                <span>Cut</span>
                <span className="shortcut">Ctrl+X</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("copy"))}>
                <span>Copy</span>
                <span className="shortcut">Ctrl+C</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("paste"))}>
                <span>Paste</span>
                <span className="shortcut">Ctrl+V</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("paste"))}>
                <span>Paste and Match Style</span>
                <span className="shortcut">Ctrl+Shift+V</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("delete"))}>
                <span>Delete</span>
              </div>
              <div className="desktop-dropdown-divider" />
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => document.execCommand("selectAll"))}>
                <span>Select All</span>
                <span className="shortcut">Ctrl+A</span>
              </div>
            </div>
          )}
        </div>

        {/* 3. View Menu */}
        <div style={{ position: "relative" }}>
          <button
            className={`desktop-menu-btn ${openMenu === "view" ? "active" : ""}`}
            onClick={() => toggleMenu("view")}
            onMouseEnter={() => openMenu && setOpenMenu("view")}
          >
            View
          </button>
          {openMenu === "view" && (
            <div className="desktop-dropdown">
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Zoomed in"))}>
                <span>Zoom In</span>
                <span className="shortcut">Ctrl++</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Zoomed out"))}>
                <span>Zoom Out</span>
                <span className="shortcut">Ctrl+-</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Reset zoom"))}>
                <span>Actual Size</span>
                <span className="shortcut">Ctrl+0</span>
              </div>
              <div className="desktop-dropdown-divider" />
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => {
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen();
                } else {
                  document.exitFullscreen();
                }
              })}>
                <span>Toggle Full Screen</span>
                <span className="shortcut">F11</span>
              </div>
            </div>
          )}
        </div>

        {/* 4. Window Menu */}
        <div style={{ position: "relative" }}>
          <button
            className={`desktop-menu-btn ${openMenu === "window" ? "active" : ""}`}
            onClick={() => toggleMenu("window")}
            onMouseEnter={() => openMenu && setOpenMenu("window")}
          >
            Window
          </button>
          {openMenu === "window" && (
            <div className="desktop-dropdown">
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Window minimized"))}>
                <span>Minimize</span>
                <span className="shortcut">Ctrl+M</span>
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Window closed"))}>
                <span>Close</span>
                <span className="shortcut">Ctrl+W</span>
              </div>
            </div>
          )}
        </div>

        {/* 5. Help Menu */}
        <div style={{ position: "relative" }}>
          <button
            className={`desktop-menu-btn ${openMenu === "help" ? "active" : ""}`}
            onClick={() => toggleMenu("help")}
            onMouseEnter={() => openMenu && setOpenMenu("help")}
          >
            Help
          </button>
          {openMenu === "help" && (
            <div className="desktop-dropdown">
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => window.open("https://support.signal.org", "_blank"))}>
                Support
              </div>
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Keyboard shortcuts:\nCtrl+K: Search\nEnter: Send message\nShift+Enter: Newline\nEsc: Close panels"))}>
                <span>Keyboard Shortcuts</span>
                <span className="shortcut">Ctrl+/</span>
              </div>
              <div className="desktop-dropdown-divider" />
              <div className="desktop-dropdown-item" onClick={() => handleAction(() => alert("Aura Desktop v1.0.0\nPrivate & Encrypted Messenger"))}>
                About Aura
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
