import Link from "next/link";
import SiteHeader from "../components/site/SiteHeader";
import SiteFooter from "../components/site/SiteFooter";
import StartLink from "../components/site/StartLink";
import HomeScene from "../components/home/HomeScene";
import { PLANS } from "../lib/plans";

// Home page: a sunlit kitchen with a shelf of cans, bottles and jars and a
// counter of boxes (components/home/KitchenShelf.js). Every product can be
// picked up and turned; scrolling opens the boxes. Below: how it works, what
// you can pack, the plans, and one last nudge to start.
const STEPS = [
  { title: "Pick your pack", text: "A box, a can, a bottle or a jar. Every one is a real die-cut you can set to any size." },
  { title: "Say what it is", text: "One line about your product. Add your logo and photo, or let the AI make them." },
  { title: "The AI designs it", text: "Front, back, sides and flaps, in about a minute. Choose from three fronts." },
  { title: "Print it", text: "Turn it round in 3D, change anything, then download a print-ready PDF." },
];

const PACKS = [
  { title: "Boxes", text: "Tuck boxes, cereal boxes, hanging boxes", href: "/create?box=reverse-tuck", img: "/home/box-cookie.webp" },
  { title: "Cans", text: "Wrap-around labels for drink cans", href: "/create?box=can-wrap", img: "/home/can-sola.webp" },
  { title: "Bottles", text: "Labels for juice, oil and sauces", href: "/create?box=bottle-label", img: "/home/bottle-terra.webp" },
  { title: "Jars", text: "Labels for honey, jam and spreads", href: "/create?box=jar-label", img: "/home/jar-honey.webp" },
];

const Arrow = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

export default function HomePage() {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <div className="fixed inset-x-0 top-0 z-40">
        <SiteHeader />
      </div>

      {/* The kitchen: stays on screen while the boxes open with the scroll */}
      <HomeScene>
        <div className="pointer-events-none absolute inset-0 z-10 mx-auto flex max-w-7xl flex-col px-5 pt-28 sm:px-8 min-[900px]:justify-center min-[900px]:pt-16">
          <div className="pf-glass-warm pf-fade-up pointer-events-auto max-w-md rounded-[28px] p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-primary">AI packaging for food brands</p>
            <h1 className="mt-3 text-3xl font-extrabold leading-[1.08] sm:text-5xl">Packaging good enough to eat.</h1>
            <p className="mt-4 text-base leading-relaxed text-ink/70">
              Describe your product in one line. PackForge designs every side of the box, can, bottle or jar, ready to print.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <StartLink className="pf-btn-warm inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-base font-bold">
                Start designing free <Arrow />
              </StartLink>
              <Link href="/pricing" className="inline-flex min-h-12 items-center rounded-full border border-ink/15 bg-white/50 px-5 text-sm font-semibold hover:bg-white/80">
                See plans
              </Link>
            </div>
            <p className="mt-5 hidden text-xs text-ink/55 sm:block">Hover a product · click to look closer · drag a box · scroll to open them</p>
          </div>
        </div>
      </HomeScene>

      <main className="relative z-10 bg-bg">
        {/* How it works */}
        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-widest text-primary">How it works</p>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">From one sentence to a box you can print</h2>
          </div>
          <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="pf-card pf-lift p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-extrabold text-primary">{i + 1}</span>
                <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/65">{s.text}</p>
              </li>
            ))}
          </ol>
          <StartLink className="mt-10 inline-flex items-center gap-2 font-bold text-primary hover:underline">
            Try it now, it takes a minute <Arrow />
          </StartLink>
        </section>

        {/* What you can pack */}
        <section className="bg-panel">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-widest text-primary">What will you pack?</p>
              <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Pick one and start designing</h2>
            </div>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PACKS.map((p) => (
                <li key={p.title}>
                  <Link href={p.href} className="pf-card pf-lift group block overflow-hidden">
                    <div className="h-44 overflow-hidden">
                      <img src={p.img} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                    </div>
                    <div className="flex items-center justify-between gap-3 p-5">
                      <div>
                        <p className="font-bold">{p.title}</p>
                        <p className="mt-1 text-sm text-ink/60">{p.text}</p>
                      </div>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white"><Arrow /></span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Plans teaser */}
        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-bold uppercase tracking-widest text-primary">Plans</p>
              <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Free to try. Simple when you grow.</h2>
            </div>
            <Link href="/pricing" className="inline-flex items-center gap-2 font-bold text-primary hover:underline">Compare plans <Arrow /></Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PLANS.map((p) => (
              <Link key={p.id} href="/pricing" className={`pf-card pf-lift block p-6 ${p.popular ? "ring-2 ring-primary" : ""}`}>
                <p className="font-extrabold">{p.name}</p>
                <p className="mt-2"><span className="text-4xl font-extrabold">${p.price}</span> <span className="text-sm text-ink/55">{p.price ? "/ month" : "forever"}</span></p>
                <p className="mt-2 text-sm text-ink/65">{p.credits} AI credits {p.period === "once" ? "in total" : "a month"} · {p.blurb}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* Last nudge */}
        <section className="mx-auto max-w-7xl px-5 pb-6 sm:px-6">
          <div className="pf-night overflow-hidden rounded-[32px] px-8 py-14 text-center sm:px-16">
            <h2 className="text-3xl font-extrabold text-white sm:text-4xl">Your next pack is one sentence away.</h2>
            <p className="mx-auto mt-4 max-w-lg text-white/70">No design skills needed. 5 free AI designs, no card.</p>
            <StartLink className="pf-btn-warm mt-8 inline-flex min-h-12 items-center gap-2 rounded-full px-8 text-base font-bold">
              Start designing <Arrow />
            </StartLink>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
