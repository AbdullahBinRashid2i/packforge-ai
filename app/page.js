"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/supabase/browser";
import Button from "../components/ui/Button";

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
      <header className="sticky top-0 z-40 w-full border-b border-primary/10 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-primary"
            style={{ fontFamily: "var(--font-poppins)" }}
          >
            PackForge AI
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-2 text-sm font-medium sm:gap-5">
            <Link
              href="/"
              className="hidden text-primary font-semibold transition hover:opacity-80 sm:inline"
            >
              Home
            </Link>
            <Link
              href="/create"
              className="hidden text-ink/80 transition hover:text-primary sm:inline"
            >
              New Design
            </Link>
            <Link
              href="/editor"
              className="hidden text-ink/80 transition hover:text-primary sm:inline"
            >
              Studio Editor
            </Link>
            {user ? (
              <>
                <Link href="/projects" className="hidden rounded-xl bg-panel px-3 py-2 font-semibold text-primary sm:inline-flex">
                  Projects
                </Link>
                <Button type="button" variant="secondary" size="sm" onClick={handleLogout} className="hidden sm:inline-flex">
                  Log out
                </Button>
                <span className="hidden xl:inline max-w-44 truncate text-xs text-ink/60" title={user.email}>
                  {user.email}
                </span>
              </>
            ) : (
              <>
                <Link href="/login" className="inline-flex min-h-10 items-center rounded-xl border border-primary/15 bg-white px-3 font-semibold text-primary">
                  Log in
                </Link>
                <Link href="/signup" className="hidden min-h-10 items-center rounded-xl bg-primary px-3 font-semibold text-white sm:inline-flex">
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
          <span className="mb-6 inline-block rounded-full bg-panel px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
            Made for home bakers &amp; small shops
          </span>

          <h1 className="mx-auto max-w-2xl text-4xl font-bold leading-tight text-primary sm:text-5xl">
            Design print-ready packaging in minutes
          </h1>

          <p className="mt-5 text-base sm:text-lg text-ink/75 max-w-xl mx-auto">
            Create custom biscuit boxes, gift sleeves, and product packaging
            with AI artwork—no design skills needed.
          </p>

          <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Link
              href="/create"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-accent px-8 text-base font-semibold text-white shadow-sm transition hover:opacity-90"
            >
              Start designing
            </Link>
            <Link
              href="/editor"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary/15 bg-panel px-6 text-base font-semibold text-primary transition hover:border-primary"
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
