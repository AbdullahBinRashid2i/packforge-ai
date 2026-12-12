"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import StatusMessage from "../../components/ui/StatusMessage";
import AuthShell from "../../components/site/AuthShell";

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
      setMessage("Login is not set up yet. Add the Supabase URL and key to the environment settings.");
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
    <AuthShell title="Create your account" subtitle="Free. Save and reopen every packaging design.">
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Field id="signup-email" label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <Field id="signup-password" label="Password" hint="Use at least 6 characters." required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          {message && <StatusMessage tone={success ? "success" : "error"}>{message}</StatusMessage>}
          <Button type="submit" disabled={busy} className="pf-cta w-full !bg-transparent">{busy ? "Creating…" : "Create account"}</Button>
        </form>
        <p className="mt-5 text-sm text-ink/65">Already registered? <Link href="/login" className="font-semibold text-primary hover:underline">Log in</Link></p>
    </AuthShell>
  );
}
