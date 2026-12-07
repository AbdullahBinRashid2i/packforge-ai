"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    setSuccess(false);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Supabase settings are missing in .env.local.");
      return;
    }

    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) {
      setMessage(error.message || "Could not create your account.");
      return;
    }
    if (data.session) {
      router.push("/projects");
      router.refresh();
      return;
    }
    setSuccess(true);
    setMessage("Account created. Check your email if confirmation is enabled.");
  }

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-primary/10 shadow-sm p-7">
        <Link href="/" className="text-xl font-bold text-primary">PackForge AI</Link>
        <h1 className="mt-8 text-2xl font-bold text-primary">Create account</h1>
        <p className="mt-2 text-sm text-ink/65">Save and reopen your packaging designs.</p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-ink">Email
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-primary/20 px-3 py-2.5 focus:outline-none focus:border-primary" />
          </label>
          <label className="block text-sm font-medium text-ink">Password
            <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-primary/20 px-3 py-2.5 focus:outline-none focus:border-primary" />
          </label>
          {message && <p className={`rounded-xl px-3 py-2 text-sm ${success ? "bg-success/10 text-success" : "bg-error/10 text-error"}`}>{message}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Creating..." : "Create account"}</button>
        </form>
        <p className="mt-5 text-sm text-ink/65">Already registered? <Link href="/login" className="font-semibold text-primary">Log in</Link></p>
      </div>
    </main>
  );
}
