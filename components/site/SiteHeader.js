"use client";

// One top menu for every page outside the editor, so the links never change
// between pages. The current page is highlighted.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Logo from "./Logo";
import LanguageSwitcher from "../i18n/LanguageSwitcher";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/create", label: "Create" },
  { href: "/editor", label: "Editor" },
  { href: "/post", label: "Post" },
];

export default function SiteHeader({ dark = false }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user || null));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function logout() {
    await getSupabaseBrowserClient()?.auth.signOut();
    setUser(null);
    router.replace("/");
  }

  const links = user ? [...LINKS, { href: "/projects", label: "My projects" }] : LINKS;
  const linkCls = (active) =>
    `rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
      dark
        ? active ? "bg-white/15 text-white" : "text-white/70 hover:text-white hover:bg-white/10"
        : active ? "bg-primary/10 text-primary" : "text-ink/70 hover:text-primary hover:bg-primary/5"
    }`;

  return (
    <header
      className={`sticky top-0 z-40 w-full backdrop-blur-xl ${
        dark ? "bg-night/70 border-b border-white/10" : "bg-white/80 border-b border-primary/10"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo dark={dark} />

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {links.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname?.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className={linkCls(active)}>
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher dark={dark} />
          {user ? (
            <button
              type="button"
              onClick={logout}
              className={`hidden min-h-10 items-center rounded-full px-4 text-sm font-semibold sm:inline-flex cursor-pointer ${
                dark ? "border border-white/20 text-white hover:bg-white/10" : "border border-primary/15 text-primary hover:bg-primary/5"
              }`}
            >
              Log out
            </button>
          ) : (
            <>
              <Link
                href="/login"
                className={`hidden min-h-10 items-center rounded-full px-4 text-sm font-semibold sm:inline-flex ${
                  dark ? "text-white/85 hover:text-white" : "text-ink/75 hover:text-primary"
                }`}
              >
                Log in
              </Link>
              <Link href="/signup" className="pf-cta hidden min-h-10 items-center rounded-full px-5 text-sm font-semibold sm:inline-flex">
                Sign up free
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Open menu"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full md:hidden cursor-pointer ${dark ? "text-white hover:bg-white/10" : "text-ink hover:bg-primary/5"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav aria-label="Main mobile" className={`md:hidden border-t px-4 py-3 ${dark ? "border-white/10 bg-night" : "border-primary/10 bg-white"}`}>
          <div className="flex flex-col gap-1">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className={linkCls(pathname === l.href)}>
                {l.label}
              </Link>
            ))}
            {user ? (
              <button type="button" onClick={logout} className={`${linkCls(false)} text-start cursor-pointer`}>Log out</button>
            ) : (
              <>
                <Link href="/login" className={linkCls(pathname === "/login")}>Log in</Link>
                <Link href="/signup" className={linkCls(pathname === "/signup")}>Sign up free</Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
