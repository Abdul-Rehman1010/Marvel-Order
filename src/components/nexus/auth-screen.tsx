import { ArrowRight, Check, Eye, EyeOff, Fingerprint, Radio, ShieldCheck, Zap } from "lucide-react";
import { FormEvent, useState } from "react";

import { AuthPosterWall } from "@/components/nexus/auth-poster-wall";
import { DeveloperCarousel } from "@/components/nexus/developer-carousel";
import { RecoveryCodeDialog } from "@/components/nexus/recovery-code-dialog";
import type { NexusApiRequest } from "@/components/nexus/types";

type AuthMode = "signup" | "login" | "recover";

export function AuthScreen({ onAuthenticated, request, initialNotice = "" }: { onAuthenticated: (isNewAccount: boolean) => void; request: NexusApiRequest; initialNotice?: string }) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // A recovery code to show once (after sign-up or a reset) before entering the app.
  const [issued, setIssued] = useState<{ code: string; username: string; isNewAccount: boolean } | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const body = mode === "recover"
      ? { username: form.get("username"), recoveryCode: form.get("recoveryCode"), newPassword: form.get("password") }
      : { username: form.get("username"), password: form.get("password") };
    try {
      const response = await request(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Unable to open the archive.");
        return;
      }
      if (typeof payload.recoveryCode === "string") {
        setIssued({ code: payload.recoveryCode, username: payload.user?.username ?? String(form.get("username")), isNewAccount: mode === "signup" });
        return;
      }
      onAuthenticated(mode === "signup");
    } catch {
      setError("The local timeline vault could not be reached. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const heading = mode === "signup" ? "Create your archive" : mode === "recover" ? "Reset your password" : "Resume your mission";
  const intro = mode === "signup"
    ? "One local profile. No email or external identity required."
    : mode === "recover"
      ? "Enter your username, the recovery code you saved, and a new password."
      : "Enter your stored operator credentials.";

  return (
    <main className="auth-shell">
      <div className="auth-ambient auth-ambient-one" />
      <div className="auth-ambient auth-ambient-two" />
      <section className="auth-intro">
        <AuthPosterWall />
        <div className="auth-start">
          <div className="brand-lockup">
            <div className="brand-mark"><span>D</span></div>
            <div><strong>DOOM FLIX</strong><small>WATCH PROTOCOL</small></div>
          </div>
          <DeveloperCarousel />
        </div>
        <div className="auth-copy">
          <p className="eyebrow"><Radio size={14} /> MISSION // DOOMSDAY</p>
          <h1>Every story.<br /><em>In the right order.</em></h1>
          <p>Navigate the MCU and legacy mutant timeline without crossing a spoiler boundary. Your progress is sealed to your operator profile.</p>
          <div className="auth-readouts">
            <span><b>03</b> timelines</span>
            <span><b>01</b> nexus event</span>
            <span><b>∞</b> possibilities</span>
          </div>
        </div>
        <div className="auth-quote">“Part of the journey is the end.” <span>— T. STARK</span></div>
      </section>

      <section className="auth-panel-wrap">
        <div className="auth-panel glass-panel">
          <div className="panel-corners" />
          <p className="eyebrow"><Fingerprint size={15} /> OPERATOR IDENTIFICATION</p>
          <h2>{heading}</h2>
          <p className="muted">{intro}</p>
          {mode !== "recover" && (
            <div className="auth-switch">
              <span className={`auth-switch-track ${mode}`} aria-hidden="true" />
              <button type="button" className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Sign in</button>
              <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
            </div>
          )}
          {notice && <div className="auth-notice" role="status"><Check size={14} /> {notice}</div>}
          <form key={mode} onSubmit={submit}>
            <label>Operator name<input name="username" autoComplete="username" placeholder="e.g. watcher_616" required minLength={3} maxLength={24} /></label>
            {mode === "recover" && (
              <label>Recovery code<input name="recoveryCode" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" required maxLength={40} /></label>
            )}
            <label>{mode === "recover" ? "New password" : "Access key"}<span className="password-field"><input name="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? "Enter password" : "8 to 72 characters"} required minLength={mode === "login" ? 1 : 8} maxLength={72} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
            {error && <div className="form-error" role="alert"><Zap size={14} /> {error}</div>}
            <button className="primary-action" disabled={busy} type="submit">
              {busy ? "Establishing link…" : mode === "signup" ? "Initialize profile" : mode === "recover" ? "Reset password" : "Enter Doom Flix"}
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>
          {mode === "login" && (
            <p className="auth-mode-link">
              <button type="button" onClick={() => switchMode("recover")}>Forgot password?</button>
            </p>
          )}
          <p className="auth-mode-link">
            {mode === "login" ? "New to Doom Flix?" : mode === "recover" ? "Remembered it?" : "Already have an account?"}
            <button type="button" onClick={() => switchMode(mode === "login" ? "signup" : "login")}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <div className="security-note"><ShieldCheck size={15} /><span>Password protected. Progress stored in the local timeline vault.</span></div>
        </div>
      </section>
      {issued && (
        <RecoveryCodeDialog
          code={issued.code}
          username={issued.username}
          heading={issued.isNewAccount ? "Save your recovery code" : "Password changed. Save your new recovery code"}
          onDone={() => onAuthenticated(issued.isNewAccount)}
        />
      )}
    </main>
  );
}
