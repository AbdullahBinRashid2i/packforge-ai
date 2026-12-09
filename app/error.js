"use client";

import Link from "next/link";
import { useEffect } from "react";
import Button from "../components/ui/Button";

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-primary/10 bg-white p-7 text-center shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">Something went wrong</p>
        <h1 className="mt-3 text-2xl font-bold text-primary">We could not open this screen</h1>
        <p className="mt-3 text-sm leading-6 text-ink/65">Your saved work is safe. Try again, or return to PackForge home.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button type="button" onClick={() => reset()}>Try again</Button>
          <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-primary/15 px-4 text-sm font-semibold text-primary">Go home</Link>
        </div>
      </section>
    </main>
  );
}
