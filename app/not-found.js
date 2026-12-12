import Link from "next/link";
import SiteHeader from "../components/site/SiteHeader";

// Shown for any address that does not exist (404)
export default function NotFound() {
  return (
    <div className="min-h-screen bg-bg">
      <SiteHeader />
      <main className="flex items-center justify-center px-5 py-20">
        <section className="pf-card w-full max-w-lg p-10 text-center">
          <p className="pf-gradient-text-dark text-7xl font-extrabold">404</p>
          <h1 className="mt-4 text-2xl font-extrabold">Page not found</h1>
          <p className="mt-3 leading-7 text-ink/60">
            This address does not exist. Start a new box or open your saved designs.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/create" className="pf-cta inline-flex min-h-11 items-center justify-center rounded-full px-6 text-sm font-bold">
              Create a box
            </Link>
            <Link href="/projects" className="inline-flex min-h-11 items-center justify-center rounded-full border border-primary/15 px-5 text-sm font-semibold text-primary hover:bg-primary/5">
              My projects
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
