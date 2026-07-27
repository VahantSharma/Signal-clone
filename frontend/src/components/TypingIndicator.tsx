"use client";

// ═══════════════════════════════════════════════════════════════════════════
// TypingIndicator — animated 3-dot bubble shown when other user is typing
// ═══════════════════════════════════════════════════════════════════════════

export default function TypingIndicator({ names }: { names: string[] }) {
  if (names.length === 0) return null;

  const label = names.length === 1
    ? `${names[0]} is typing`
    : names.length === 2
    ? `${names[0]} and ${names[1]} are typing`
    : "Several people are typing";

  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 8, padding: "2px 16px 4px" }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "8px 12px",
        background: "var(--bubble-in-bg)",
        borderRadius: "18px 18px 18px 4px",
        border: "1px solid var(--bubble-in-border)",
        boxShadow: "var(--shadow-bubble-in)",
      }}>
        {[0, 1, 2].map(i => (
          <div
            key={i}
            className="typing-dot"
            style={{
              width: 6, height: 6, borderRadius: "50%",
              background: "var(--text-muted)",
              animationDelay: `${i * 0.2}s`,
            }}
          />
        ))}
      </div>
      <span style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
        {label}
      </span>
    </div>
  );
}
