"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/supabase/browser";

// Home page following the PackForge AI design brief
export default function HomePage() {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    await getSupabaseBrowserClient()?.auth.signOut();
    setUser(null);
  }

  const steps = [
    {
      number: "1",
      title: "Pick a box",
      description:
        "Choose a box shape or enter your own box size in millimeters.",
    },
    {
      number: "2",
      title: "Describe your design",
      description:
        "Type what you want, pick a style, and add your own text or logo.",
    },
    {
      number: "3",
      title: "Download",
      description:
        "Preview your design on a box and download a print-ready file.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      {/* Header */}
      <header className="w-full border-b border-primary/10 bg-bg/90">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-primary"
            style={{ fontFamily: "var(--font-poppins)" }}
          >
            PackForge AI
          </Link>

          <nav className="flex flex-wrap items-center justify-end gap-3 sm:gap-6 text-sm font-medium">
            <Link
              href="/"
              className="text-primary font-semibold hover:opacity-80 transition"
            >
              Home
            </Link>
            <Link
              href="/create"
              className="text-ink/80 hover:text-primary transition"
            >
              New Design
            </Link>
            <Link
              href="/editor"
              className="text-ink/80 hover:text-primary transition"
            >
              Studio Editor
            </Link>
            {user ? (
              <>
                <Link href="/projects" className="rounded-xl bg-panel px-3 py-2 text-primary font-semibold">
                  Projects
                </Link>
                <button type="button" onClick={handleLogout} className="rounded-xl bg-white border border-primary/15 px-3 py-2 text-primary font-semibold">
                  Log out
                </button>
                <span className="hidden xl:inline max-w-44 truncate text-xs text-ink/60" title={user.email}>
                  {user.email}
                </span>
              </>
            ) : (
              <>
                <Link href="/login" className="rounded-xl bg-white border border-primary/15 px-3 py-2 text-primary font-semibold">
                  Log in
                </Link>
                <Link href="/signup" className="rounded-xl bg-primary px-3 py-2 text-white font-semibold">
                  Sign up
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-6 py-20 text-center">
          <span className="inline-block px-4 py-1.5 mb-6 text-xs font-semibold tracking-wide uppercase rounded-full bg-panel text-primary">
            Made for home bakers &amp; small shops
          </span>

          <h1 className="text-4xl sm:text-5xl font-bold text-primary leading-tight max-w-2xl mx-auto">
            Design print-ready packaging in minutes
          </h1>

          <p className="mt-5 text-base sm:text-lg text-ink/75 max-w-xl mx-auto">
            Create custom biscuit boxes, gift sleeves, and product packaging
            with AI artwork—no design skills needed.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/create"
              className="inline-block px-8 py-4 rounded-[12px] bg-accent text-white font-semibold text-base shadow-sm hover:opacity-90 transition"
            >
              Start designing
            </Link>
            <Link
              href="/editor"
              className="inline-block px-6 py-4 rounded-[12px] bg-panel text-primary font-semibold text-base border border-primary/15 hover:border-primary transition"
            >
              Open studio editor
            </Link>
          </div>
        </section>

        {/* 3 Simple Steps */}
        <section className="max-w-5xl mx-auto px-6 pb-20">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {steps.map((step) => (
              <div
                key={step.number}
                className="bg-panel rounded-[12px] p-6 shadow-sm border border-primary/10 text-left"
              >
                <div className="w-9 h-9 rounded-full bg-primary text-white font-bold flex items-center justify-center text-sm mb-4">
                  {step.number}
                </div>
                <h2 className="text-lg font-semibold text-primary mb-2">
                  {step.title}
                </h2>
                <p className="text-sm text-ink/75 leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-primary/10 py-6 text-center text-sm text-ink/60">
        PackForge AI &mdash; University Web Technologies Project
      </footer>
    </div>
  );
}
