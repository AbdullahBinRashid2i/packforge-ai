import Link from "next/link";
import { LogoMark } from "./Logo";

export default function SiteFooter() {
  return (
    <footer className="border-t border-primary/10 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-ink/60 sm:flex-row">
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-6 w-auto" />
          <span>PackForge AI · University Web Technologies Project</span>
        </div>
        <nav aria-label="Footer" className="flex gap-5">
          <Link href="/create" className="hover:text-primary">Create</Link>
          <Link href="/editor" className="hover:text-primary">Editor</Link>
          <Link href="/projects" className="hover:text-primary">My projects</Link>
        </nav>
      </div>
    </footer>
  );
}
