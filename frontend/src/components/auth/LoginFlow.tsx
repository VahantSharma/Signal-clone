"use client";

// ═══════════════════════════════════════════════════════════════════════════
// LoginFlow — Signal-style multi-step auth
//
// Steps:
//   1. phone    — enter phone number
//   2. register — enter name + username (new users only)
//   3. otp      — enter 6-digit OTP
//
// Mock OTP is always 123456.
// Seeded demo users: phone 1234 (alice), 2345 (bob).
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useRef, useCallback } from "react";
import { useStore } from "@/lib/store";
import { authApi, ApiError } from "@/lib/api";

type Step = "phone" | "register" | "otp";

// ── Signal logo SVG ────────────────────────────────────────────────────────
function SignalLogo({ size = 72 }: { size?: number }) {
  return (
    <svg className="auth-mark" width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="72" height="72" rx="22" fill="#3777F0" />
      <path d="M24 28.5C24 25.46 26.46 23 29.5 23h21C53.54 23 56 25.46 56 28.5v18C56 49.54 53.54 52 50.5 52H39l-9.5 7v-7h0c-3.04 0-5.5-2.46-5.5-5.5v-18Z" fill="white" opacity=".96" />
      <path d="M32 35h16M32 42h10" stroke="#3777F0" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ── OTP input — 6 individual digit boxes ──────────────────────────────────
function OtpInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const inputsRef = useRef<HTMLInputElement[]>([]);

  const handleKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !value[i] && i > 0) {
      inputsRef.current[i - 1]?.focus();
    }
  };

  const handleChange = (i: number, v: string) => {
    const digit = v.replace(/\D/g, "").slice(-1);
    const chars = value.split("");
    chars[i] = digit;
    const next = chars.join("").padEnd(6, "").slice(0, 6);
    onChange(next);
    if (digit && i < 5) {
      inputsRef.current[i + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    onChange(pasted.padEnd(6, "").slice(0, 6));
    if (pasted.length > 0) {
      inputsRef.current[Math.min(pasted.length - 1, 5)]?.focus();
    }
    e.preventDefault();
  };

  return (
    <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <input
          key={i}
          ref={el => { if (el) inputsRef.current[i] = el; }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[i] ?? ""}
          onChange={e => handleChange(i, e.target.value)}
          onKeyDown={e => handleKey(i, e)}
          onPaste={handlePaste}
          style={{
            width: 44, height: 52,
            textAlign: "center",
            fontSize: 24, fontWeight: 600,
            borderRadius: 10,
            border: `2px solid ${value[i] ? "var(--accent)" : "var(--border)"}`,
            background: "var(--bg-sidebar)",
            color: "var(--text-primary)",
            outline: "none",
            transition: "border-color 0.15s",
            caretColor: "var(--accent)",
          }}
          onFocus={e => e.target.select()}
        />
      ))}
    </div>
  );
}

// ── Main LoginFlow component ──────────────────────────────────────────────
export default function LoginFlow() {
  const { setAuth } = useStore();

  const [step, setStep]         = useState<Step>("phone");
  const [phone, setPhone]       = useState("");
  const [name, setName]         = useState("");
  const [username, setUsername] = useState("");
  const [otp, setOtp]           = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [isNew, setIsNew]       = useState(false);

  const clearError = () => setError("");

  // ── Step 1: Phone ─────────────────────────────────────────────────────
  const handlePhoneContinue = useCallback(async () => {
    if (!phone.trim()) return;
    setLoading(true);
    setError("");

    try {
      // Try requesting OTP (existing user)
      await authApi.requestOtp(phone.trim());
      setIsNew(false);
      setStep("otp");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // New user — show registration form
        setIsNew(true);
        setStep("register");
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      setLoading(false);
    }
  }, [phone]);

  // ── Step 2: Register ──────────────────────────────────────────────────
  const handleRegister = useCallback(async () => {
    if (!name.trim() || !username.trim()) return;
    setLoading(true);
    setError("");

    try {
      await authApi.register({
        phone_number: phone.trim(),
        username: username.trim().toLowerCase().replace(/\s/g, "_"),
        display_name: name.trim(),
      });
      await authApi.requestOtp(phone.trim());
      setStep("otp");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // If phone/username is already registered, automatically switch to requesting OTP
        try {
          await authApi.requestOtp(phone.trim());
          setIsNew(false);
          setStep("otp");
          return;
        } catch {
          setError("Already registered. Please log in with your phone number.");
        }
      } else {
        setError(err instanceof Error ? err.message : "Registration failed");
      }
    } finally {
      setLoading(false);
    }
  }, [phone, name, username]);

  // ── Step 3: OTP verify ────────────────────────────────────────────────
  const handleVerifyOtp = useCallback(async () => {
    if (otp.replace(/\D/g, "").length < 6) return;
    setLoading(true);
    setError("");

    try {
      const { access_token, user } = await authApi.verifyOtp(phone.trim(), otp.trim());
      setAuth(access_token, user);
    } catch {
      setError("Invalid code. Try again.");
      setOtp("");
    } finally {
      setLoading(false);
    }
  }, [phone, otp, setAuth]);

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="auth-shell" style={{
      height: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "var(--bg-chat)",
      padding: 16,
    }}>
      <div className="auth-aside">
        <div className="auth-aside-mark"><SignalLogo size={54} /></div>
        <div className="auth-kicker">A quieter way to stay in touch</div>
        <h1>Keep the important conversations close.</h1>
        <p>Simple, focused messaging for the people and groups you care about.</p>
        <div className="auth-aside-rule" />
        <span>Demo workspace · verification is mocked</span>
      </div>
      <div className="auth-card" style={{
        background: "var(--bg-sidebar)",
        borderRadius: 16,
        padding: "40px 36px",
        width: "100%",
        maxWidth: 400,
        boxShadow: "var(--shadow-dropdown)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 0,
      }}>
        {/* Logo */}
        <SignalLogo />
        <div style={{ marginTop: 16, marginBottom: 4, fontSize: 22, fontWeight: 700, color: "var(--text-primary)" }}>
          Relay
        </div>
        <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 32, textAlign: "center" }}>
          {step === "phone" && "Enter your phone number to get started"}
          {step === "register" && "Create your profile"}
          {step === "otp" && `Enter the code sent to ${phone}`}
        </div>



        {/* ── Step: Phone ── */}
        {step === "phone" && (
          <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
            <input
              className="auth-input"
              type="tel"
              placeholder="e.g. 1234 or 2345"
              value={phone}
              onChange={e => { setPhone(e.target.value); clearError(); }}
              onKeyDown={e => e.key === "Enter" && handlePhoneContinue()}
              autoFocus
              style={inputStyle}
            />
            <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
              Try demo numbers <strong>1234</strong> or <strong>2345</strong>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            <button onClick={handlePhoneContinue} disabled={loading || !phone.trim()} style={btnStyle(loading)}>
              {loading ? "Checking…" : "Continue"}
            </button>
          </div>
        )}

        {/* ── Step: Register ── */}
        {step === "register" && (
          <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
            <button onClick={() => setStep("phone")} style={backBtnStyle}>← Back</button>
            <input
              style={inputStyle}
              type="text"
              placeholder="Your name"
              value={name}
              onChange={e => { setName(e.target.value); clearError(); }}
              autoFocus
            />
            <input
              style={inputStyle}
              type="text"
              placeholder="Username (e.g. alice_smith)"
              value={username}
              onChange={e => { setUsername(e.target.value); clearError(); }}
              onKeyDown={e => e.key === "Enter" && handleRegister()}
            />
            {error && <div style={errorStyle}>{error}</div>}
            <button onClick={handleRegister} disabled={loading || !name.trim() || !username.trim()} style={btnStyle(loading)}>
              {loading ? "Creating account…" : "Create Account & Continue"}
            </button>
          </div>
        )}

        {/* ── Step: OTP ── */}
        {step === "otp" && (
          <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 16, alignItems: "center" }}>
            <button onClick={() => { setStep(isNew ? "register" : "phone"); setOtp(""); }} style={backBtnStyle}>← Back</button>
            <OtpInput value={otp} onChange={v => { setOtp(v); clearError(); }} />
            <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
              Mock code: <strong>123456</strong>
            </div>
            {error && <div style={errorStyle}>{error}</div>}
            <button
              onClick={handleVerifyOtp}
              disabled={loading || otp.replace(/\D/g, "").length < 6}
              style={{ ...btnStyle(loading), width: "100%" }}
            >
              {loading ? "Verifying…" : "Verify Code"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Shared styles ──────────────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 46,
  padding: "0 14px",
  borderRadius: 10,
  border: "1.5px solid var(--border)",
  background: "var(--bg-list-hover)",
  color: "var(--text-primary)",
  fontSize: 15,
  outline: "none",
  fontFamily: "var(--font)",
  transition: "border-color 0.15s",
  boxSizing: "border-box",
};

const btnStyle = (loading: boolean): React.CSSProperties => ({
  width: "100%",
  height: 46,
  borderRadius: 10,
  background: loading ? "var(--border)" : "var(--accent)",
  color: "#fff",
  fontSize: 15,
  fontWeight: 600,
  border: "none",
  cursor: loading ? "not-allowed" : "pointer",
  fontFamily: "var(--font)",
  transition: "background 0.15s",
  opacity: loading ? 0.7 : 1,
});

const errorStyle: React.CSSProperties = {
  padding: "8px 12px",
  background: "rgba(255,59,48,0.08)",
  border: "1px solid rgba(255,59,48,0.2)",
  borderRadius: 8,
  color: "#FF3B30",
  fontSize: 13,
  textAlign: "center",
};

const backBtnStyle: React.CSSProperties = {
  alignSelf: "flex-start",
  background: "none",
  border: "none",
  color: "var(--accent)",
  fontSize: 13,
  cursor: "pointer",
  fontFamily: "var(--font)",
  padding: 0,
  marginBottom: 4,
};
