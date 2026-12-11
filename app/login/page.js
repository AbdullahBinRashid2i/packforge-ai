"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import StatusMessage from "../../components/ui/StatusMessage";

function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" role="img">
      <path fill="#4285F4" d="M21.35 12.23c0-.72-.06-1.42-.18-2.09H12v3.96h5.24a4.48 4.48 0 0 1-1.94 2.94v2.45h3.14c1.84-1.7 2.91-4.2 2.91-7.26Z" />
      <path fill="#34A853" d="M12 21.7c2.63 0 4.84-.87 6.45-2.35l-3.14-2.45c-.87.58-1.98.92-3.31.92-2.54 0-4.69-1.72-5.46-4.03H3.3v2.53A9.74 9.74 0 0 0 12 21.7Z" />
      <path fill="#FBBC05" d="M6.54 13.79a5.85 5.85 0 0 1 0-3.58V7.68H3.3a9.76 9.76 0 0 0 0 8.64l3.24-2.53Z" />
      <path fill="#EA4335" d="M12 6.18c1.43 0 2.71.49 3.72 1.46l2.79-2.79C16.84 3.28 14.63 2.3 12 2.3a9.74 9.74 0 0 0-8.7 5.38l3.24 2.53C7.31 7.9 9.46 6.18 12 6.18Z" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Login is not set up yet. Add the Supabase URL and key to the environment settings.");
      return;
    }

    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setMessage(error.message || "Could not log in. Check your details.");
      return;
    }
    router.push("/projects");
    router.refresh();
  }

  async function handleGoogleLogin() {
    setMessage("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Login is not set up yet. Add the Supabase URL and key to the environment settings.");
      return;
    }
    setBusy(true);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${siteUrl}/projects` },
    });
    if (error) {
      setBusy(false);
      setMessage(error.message || "Google login is not available right now.");
    }
  }

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-primary/10 shadow-sm p-7">
        <Link href="/" className="text-xl font-bold text-primary">PackForge AI</Link>
        <h1 className="mt-8 text-2xl font-bold text-primary">Log in</h1>
        <p className="mt-2 text-sm text-ink/65">Open your saved packaging projects.</p>
        <Button type="button" variant="secondary" onClick={handleGoogleLogin} disabled={busy} className="mt-6 w-full justify-center gap-3">
          <GoogleLogo />
          <span>{busy ? "Connecting…" : "Continue with Google"}</span>
        </Button>
        <div className="my-5 flex items-center gap-3 text-xs text-ink/45"><span className="h-px flex-1 bg-primary/10" />or use email<span className="h-px flex-1 bg-primary/10" /></div>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Field id="login-email" label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <Field id="login-password" label="Password" required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          {message && <StatusMessage>{message}</StatusMessage>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Logging in…" : "Log in"}</Button>
        </form>
        <p className="mt-5 text-sm text-ink/65">New here? <Link href="/signup" className="font-semibold text-primary">Create an account</Link></p>
      </div>
    </main>
  );
}

