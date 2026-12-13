import Link from "next/link";
import SiteHeader from "../components/site/SiteHeader";
import SiteFooter from "../components/site/SiteFooter";
import StartLink from "../components/site/StartLink";
import HeroBox from "../components/HeroBox";
import { BOX_SHAPES } from "../lib/boxShapes";

// Home page: dark hero with a real die-cut folding into a 3D box,
// then how it works, the box types, and a final call to action.
const STEPS = [
  {
    title: "Pick your box",
    text: "Choose a real die-cut and drag the sliders to your exact size. The 3D box changes as you go.",
    icon: <path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6zM4 7.4l8 4.6 8-4.6M12 12v9.2" />,
  },
  {
    title: "Describe it",
    text: "Write one line about your product, pick a style and colour. Add your logo and product photo if you like.",
    icon: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />,
  },
  {
    title: "AI designs every side",
    text: "Front, back, sides and flaps are designed for you. Choose from 3 fronts and edit anything.",
    icon: <path d="M4 5h16v14H4zM4 9h16M9 9v10" />,
  },
  {
    title: "Download for print",
    text: "Turn the finished box around in 3D, then download a print-ready PDF at real size.",
    icon: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      {/* Dark hero */}
      <div className="pf-night relative overflow-hidden">
        <SiteHeader dark />
        <section className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-20">
          <div className="text-center lg:text-left">
            <span className="pf-fade-up pf-glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide text-white/90">
              <span className="h-2 w-2 rounded-full bg-fuchsia-400 shadow-[0_0_10px_2px_rgba(232,121,249,0.7)]" />
              AI packaging studio for small brands
            </span>
            <h1 className="pf-fade-up pf-delay-1 mt-6 text-4xl font-extrabold leading-[1.05] text-white sm:text-6xl">
              Design boxes that
              <br />
              <span className="pf-gradient-text">sell themselves.</span>
            </h1>
            <p className="pf-fade-up pf-delay-2 mx-auto mt-6 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg lg:mx-0">
              Pick a real die-cut, describe your product in one line, and PackForge designs every side of the box.
              See it fold in 3D, then download a print-ready PDF.
            </p>
            <div className="pf-fade-up pf-delay-3 mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
              <StartLink className="pf-cta inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-8 py-3.5 text-base font-bold">
                Start designing free
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </StartLink>
              <Link href="/editor" className="inline-flex min-h-13 items-center justify-center rounded-full border border-white/20 px-7 py-3.5 text-base font-semibold text-white/90 transition hover:bg-white/10">
                Open blank editor
              </Link>
            </div>
            <dl className="pf-fade-up pf-delay-3 mt-12 grid max-w-md grid-cols-3 gap-6 text-left mx-auto lg:mx-0">
              {[
                ["5", "real die-cuts"],
                ["3", "fronts per idea"],
                ["PDF", "print-ready"],
              ].map(([v, l]) => (
                <div key={l}>
                  <dt className="sr-only">{l}</dt>
                  <dd className="text-2xl font-extrabold text-white">{v}</dd>
                  <dd className="text-xs text-white/55">{l}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Big 3D box on a glowing stage */}
          <div className="pf-fade-up pf-delay-2 relative mx-auto w-full max-w-[560px]">
            <div className="pf-glow-pulse absolute inset-6 rounded-full bg-gradient-to-tr from-violet-600/40 via-fuchsia-500/30 to-orange-300/20 blur-3xl" aria-hidden="true" />
            <div className="pf-glass relative rounded-[28px] p-3">
              <div className="rounded-[22px] bg-gradient-to-b from-white to-[#ECE7FB]">
                <HeroBox height={460} />
              </div>
              <div className="flex items-center justify-between px-3 pb-1 pt-3 text-xs text-white/70">
                <span>Reverse Tuck End Box · 80 × 40 × 130 mm</span>
                <span className="hidden sm:inline">Drag to turn</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <main className="flex-1">
        {/* How it works */}
        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-accent">How it works</p>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">From idea to printable box in four steps</h2>
          </div>
          <ol className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="pf-card pf-lift relative p-6">
                <span className="absolute right-5 top-5 text-4xl font-extrabold text-primary/10">0{i + 1}</span>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-accent text-white shadow-lg shadow-primary/25">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{s.icon}</svg>
                </span>
                <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/65">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Box types */}
        <section className="border-y border-primary/10 bg-white">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-sm font-bold uppercase tracking-widest text-accent">Real die-cuts</p>
                <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Boxes printers can actually cut</h2>
                <p className="mt-3 max-w-xl text-ink/65">Every box has true cut and fold lines, and you can set any size in millimetres.</p>
              </div>
              <Link href="/create" className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary hover:bg-primary/15">
                Choose a box <span aria-hidden="true">→</span>
              </Link>
            </div>
            <ul className="mt-10 flex snap-x gap-4 overflow-x-auto pb-2">
              {BOX_SHAPES.map((s) => (
                <li key={s.id} className="snap-start shrink-0 w-64">
                  <Link href={`/create?box=${s.id}`} className="pf-lift block rounded-3xl border border-primary/10 bg-bg p-4 hover:border-primary/40">
                    <div className="pf-stage flex h-40 items-center justify-center rounded-2xl p-4">
                      <img src={s.svgUrl} alt="" className="max-h-full max-w-full object-contain" />
                    </div>
                    <p className="mt-4 font-bold">{s.name.replace(" (real die-cut)", "")}</p>
                    <p className="mt-1 text-xs text-ink/60">{s.subtitle}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-6">
          <div className="pf-night relative overflow-hidden rounded-[32px] px-8 py-14 text-center sm:px-16">
            <h2 className="text-3xl font-extrabold text-white sm:text-4xl">Your next box is one sentence away.</h2>
            <p className="mx-auto mt-4 max-w-lg text-white/70">No design skills needed. Try it now, no account required.</p>
            <StartLink className="pf-cta mt-8 inline-flex min-h-12 items-center rounded-full px-8 py-3 text-base font-bold">
              Start designing
            </StartLink>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
