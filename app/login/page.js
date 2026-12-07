"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";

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
        <button type="button" onClick={handleGoogleLogin} disabled={busy} className="mt-6 w-full rounded-xl border border-primary/20 bg-white px-4 py-3 font-semibold text-primary disabled:opacity-60">
          Continue with Google
        </button>
        <div className="my-5 flex items-center gap-3 text-xs text-ink/45"><span className="h-px flex-1 bg-primary/10" />or use email<span className="h-px flex-1 bg-primary/10" /></div>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-ink">Email
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-primary/20 px-3 py-2.5 focus:outline-none focus:border-primary" />
          </label>
          <label className="block text-sm font-medium text-ink">Password
            <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-primary/20 px-3 py-2.5 focus:outline-none focus:border-primary" />
          </label>
          {message && <p className="rounded-xl bg-error/10 px-3 py-2 text-sm text-error">{message}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Logging in..." : "Log in"}</button>
        </form>
        <p className="mt-5 text-sm text-ink/65">New here? <Link href="/signup" className="font-semibold text-primary">Create an account</Link></p>
      </div>
    </main>
  );
}
