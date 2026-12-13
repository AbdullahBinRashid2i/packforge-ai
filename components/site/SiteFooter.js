import Link from "next/link";
import { LogoMark } from "./Logo";

// Warm glass footer: a last nudge to start, then the links in three groups.
const GROUPS = [
  { title: "Make", links: [["Create a design", "/create"], ["Open the editor", "/editor"], ["Posters and posts", "/post"]] },
  { title: "Plans", links: [["Pricing", "/pricing"], ["Free plan", "/signup"], ["Compare Premium and Pro", "/pricing#compare"]] },
  { title: "Account", links: [["Log in", "/login"], ["Sign up", "/signup"], ["My projects", "/projects"]] },
];

export default function SiteFooter() {
  return (
    <footer className="px-3 pb-4 pt-10 sm:px-5">
      <div className="pf-glass-warm mx-auto max-w-7xl rounded-[32px] p-6 sm:p-10">
        <div className="grid gap-10 md:grid-cols-[1.3fr_2fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <LogoMark className="h-8 w-auto" />
              <span className="text-lg font-extrabold">PackForge<span className="text-primary"> AI</span></span>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink/65">
              Print-ready packaging for small food brands. Describe your product, and the AI designs every side of the box, can, bottle or jar.
            </p>
            <Link href="/create" className="pf-btn-warm mt-5 inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-sm font-bold">
              Start designing free
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </Link>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <p className="text-xs font-bold uppercase tracking-widest text-primary">{g.title}</p>
                <ul className="mt-3 space-y-2">
                  {g.links.map(([label, href]) => (
                    <li key={href}>
                      <Link href={href} className="text-sm text-ink/70 hover:text-primary">{label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-ink/10 pt-5 text-xs text-ink/50 sm:flex-row sm:items-center">
          <span>PackForge AI · University Web Technologies Project</span>
          <span>Made with warm light and real die-cuts.</span>
        </div>
      </div>
    </footer>
  );
}
