"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DateSeparator — "Today", "Yesterday", "March 15" between message groups
// Signal style: thin horizontal lines with label centered
// ═══════════════════════════════════════════════════════════════════════════

export default function DateSeparator({ date }: { date: string }) {
  return (
    <div className="date-sep">
      <span>{date}</span>
    </div>
  );
}
