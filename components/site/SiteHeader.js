"use client";

// One top menu for every page outside the editor, so the links never change
// between pages. A floating bar of warm glass; the current page is highlighted.
// Logged in: the plan badge (plan + credits left) sits on the right.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSafeSession, getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Logo from "./Logo";
import PlanBadge from "./PlanBadge";
import LanguageSwitcher from "../i18n/LanguageSwitcher";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/create", label: "Create" },
  { href: "/editor", label: "Editor" },
  { href: "/post", label: "Posts" },
  { href: "/pricing", label: "Pricing" },
];

// dark is kept for old callers; the glass bar reads well on every background
export default function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    getSafeSession().then((session) => setUser(session?.user || null));
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user || null));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function logout() {
    await getSupabaseBrowserClient()?.auth.signOut();
    setUser(null);
    router.replace("/");
  }

  const links = user ? [...LINKS, { href: "/projects", label: "My projects" }] : LINKS;
  const isActive = (href) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));
  const linkCls = (active) =>
    `rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
      active ? "bg-primary text-white" : "text-ink/75 hover:text-ink hover:bg-white/60"
    }`;

  return (
    <header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-5">
      <div className="pf-glass-warm mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 rounded-full pl-4 pr-2 sm:pl-5">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={isActive(l.href) ? "page" : undefined} className={linkCls(isActive(l.href))}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {user ? (
            <PlanBadge user={user} onLogout={logout} compact />
          ) : (
            <>
              <Link href="/login" className="hidden min-h-10 items-center rounded-full px-4 text-sm font-semibold text-ink/80 hover:bg-white/60 sm:inline-flex">
                Log in
              </Link>
              <Link href="/signup" className="pf-btn-warm hidden min-h-10 items-center rounded-full px-5 text-sm font-bold sm:inline-flex">
                Start free
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Open menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-white/60 lg:hidden cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav aria-label="Main mobile" className="pf-glass-warm pf-pop-in mx-auto mt-2 max-w-7xl rounded-3xl p-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className={linkCls(isActive(l.href))}>
                {l.label}
              </Link>
            ))}
            {!user && (
              <>
                <Link href="/login" className={linkCls(pathname === "/login")}>Log in</Link>
                <Link href="/signup" className={linkCls(pathname === "/signup")}>Start free</Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
