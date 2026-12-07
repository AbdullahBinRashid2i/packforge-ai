"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import StatusMessage from "../../components/ui/StatusMessage";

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
      setMessage("Supabase settings are missing in .env.local.");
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
      setMessage("Supabase settings are missing in .env.local.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/projects` },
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
        <Button type="button" variant="secondary" onClick={handleGoogleLogin} disabled={busy} className="mt-6 w-full">
          Continue with Google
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
