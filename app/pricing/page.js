import Link from "next/link";
import SiteHeader from "../../components/site/SiteHeader";
import SiteFooter from "../../components/site/SiteFooter";
import { AI_COST_PER_CREDIT, PLANS, money, planMargin } from "../../lib/plans";

export const metadata = {
  title: "Pricing · PackForge AI",
  description: "Free, Premium and Pro plans for AI packaging design.",
};

const CREDIT_USES = [
  ["1 AI box or label design", "1 credit"],
  ["1 AI poster for social posts", "1 credit"],
  ["1 AI product photo enhancement", "1 credit"],
  ["Editing, 3D preview, PDF export, background removal", "Free, always"],
];

const COMPARE = [
  ["AI credits", "5 in total", "120 a month", "300 a month"],
  ["Box, can, bottle and jar die-cuts", true, true, true],
  ["Editor, 3D preview and print-ready PDF", true, true, true],
  ["Saved designs", "5", "Unlimited", "Unlimited"],
  ["Posters and social posts", false, true, true],
  ["AI product photo enhancement", false, true, true],
  ["Priority when the AI is busy", false, false, true],
];

const FAQ = [
  ["What is a credit?", "One credit is one thing the AI makes for you: a full pack design, a poster, or an enhanced product photo. Editing by hand, the 3D preview and downloading your PDF never use credits."],
  ["Do Free credits come back?", "No. Free gives you 5 AI designs to try PackForge on a real product. Premium and Pro credits renew on the first day of every month."],
  ["What is the difference between Premium and Pro?", "Only the number of credits. Both have every feature. Pro is for brands that design many products or post often."],
  ["Why do you show your costs?", "Every AI design costs us real money at the image model. We would rather show you the numbers than hide them: you can see what you pay for."],
];

const Check = ({ on }) =>
  on ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-primary" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-label="Included"><path d="M5 12l5 5 9-10" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-ink/25" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="Not included"><path d="M6 12h12" /></svg>
  );

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-7xl px-5 pb-6 pt-14 text-center sm:px-6">
          <p className="text-sm font-bold uppercase tracking-widest text-primary">Pricing</p>
          <h1 className="mx-auto mt-3 max-w-3xl text-4xl font-extrabold leading-tight sm:text-5xl">Start free. Pay only when your brand grows.</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-ink/65">Every plan has the real die-cuts, the editor and print-ready PDFs. Paid plans add monthly AI credits, posters and photo enhancement.</p>
        </section>

        {/* Plans */}
        <section className="mx-auto grid max-w-6xl gap-5 px-5 py-10 sm:px-6 md:grid-cols-3">
          {PLANS.map((p) => (
            <article key={p.id} className={`pf-card relative flex flex-col p-7 ${p.popular ? "ring-2 ring-primary md:-translate-y-2" : ""}`}>
              {p.popular && <span className="absolute -top-3 left-7 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">Most chosen</span>}
              <h2 className="text-xl font-extrabold">{p.name}</h2>
              <p className="mt-1 text-sm text-ink/60">{p.blurb}</p>
              <p className="mt-6 flex items-baseline gap-1">
                <span className="text-5xl font-extrabold tracking-tight">${p.price}</span>
                <span className="text-sm text-ink/55">{p.price ? "/ month" : "forever"}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-primary">
                {p.credits} AI credits {p.period === "once" ? "in total" : "every month"}
              </p>
              <ul className="mt-6 flex-1 space-y-3">
                {p.features.map((f) => (
                  <li key={f.text} className={`flex items-start gap-2.5 text-sm ${f.on ? "" : "text-ink/45"}`}>
                    <Check on={f.on} />
                    {f.text}
                  </li>
                ))}
              </ul>
              <Link
                href={p.id === "free" ? "/signup" : `/signup?plan=${p.id}`}
                className={`mt-8 inline-flex min-h-12 items-center justify-center rounded-full px-6 text-sm font-bold ${p.popular ? "pf-btn-warm" : "border border-primary/25 text-primary hover:bg-primary/5"}`}
              >
                {p.id === "free" ? "Start free" : `Choose ${p.name}`}
              </Link>
            </article>
          ))}
        </section>
        <p className="mx-auto max-w-2xl px-5 text-center text-xs text-ink/50">
          Prices are in US dollars and are placeholders while PackForge is a student project. Online payment opens soon; until then paid plans are switched on by hand.
        </p>

        {/* What a credit buys */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-6">
          <div className="grid gap-8 md:grid-cols-2 md:items-center">
            <div>
              <p className="text-sm font-bold uppercase tracking-widest text-primary">Credits</p>
              <h2 className="mt-2 text-3xl font-extrabold">One credit, one thing the AI makes</h2>
              <p className="mt-3 text-ink/65">You always see how many are left in the account button at the top of every page.</p>
            </div>
            <ul className="pf-card divide-y divide-ink/10">
              {CREDIT_USES.map(([what, cost]) => (
                <li key={what} className="flex items-center justify-between gap-4 px-5 py-4 text-sm">
                  <span>{what}</span>
                  <span className="shrink-0 font-bold text-primary">{cost}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Compare */}
        <section id="compare" className="mx-auto max-w-6xl scroll-mt-28 px-5 pb-16 sm:px-6">
          <h2 className="text-3xl font-extrabold">Compare plans</h2>
          <div className="pf-card mt-6 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-ink/10">
                  <th className="px-5 py-4 font-semibold text-ink/55">Feature</th>
                  {PLANS.map((p) => <th key={p.id} className="px-5 py-4 font-extrabold">{p.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([label, ...vals]) => (
                  <tr key={label} className="border-b border-ink/5 last:border-0">
                    <td className="px-5 py-3.5">{label}</td>
                    {vals.map((v, i) => (
                      <td key={i} className="px-5 py-3.5 font-semibold">{typeof v === "boolean" ? <Check on={v} /> : v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Costs and margin */}
        <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
          <div className="pf-card p-6 sm:p-8">
            <p className="text-sm font-bold uppercase tracking-widest text-primary">Open pricing</p>
            <h2 className="mt-2 text-3xl font-extrabold">What the AI costs us, and what we keep</h2>
            <p className="mt-3 max-w-2xl text-ink/65">
              One AI design is about {money(AI_COST_PER_CREDIT)} at the image model (one medium-quality image plus a short text prompt). If every credit in a plan is used, this is our cost and our margin. The margin pays for hosting, storage and building new features.
            </p>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-ink/10 text-ink/55">
                    <th className="py-3 pr-4 font-semibold">Plan</th>
                    <th className="py-3 pr-4 font-semibold">You pay</th>
                    <th className="py-3 pr-4 font-semibold">Price per credit</th>
                    <th className="py-3 pr-4 font-semibold">AI cost (all credits used)</th>
                    <th className="py-3 font-semibold">Our margin</th>
                  </tr>
                </thead>
                <tbody>
                  {PLANS.map((p) => {
                    const m = planMargin(p);
                    return (
                      <tr key={p.id} className="border-b border-ink/5 last:border-0">
                        <td className="py-3.5 pr-4 font-bold">{p.name}</td>
                        <td className="py-3.5 pr-4">{p.price ? `$${p.price} / month` : "$0"}</td>
                        <td className="py-3.5 pr-4">{p.price ? money(m.perCredit) : "—"}</td>
                        <td className="py-3.5 pr-4">{money(m.cost)}{p.period === "month" ? " / month" : " once"}</td>
                        <td className="py-3.5 font-semibold">
                          {p.price ? <span className="text-primary">{Math.round(m.margin * 100)}%</span> : <span className="text-ink/55">We pay this to let you try</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-ink/45">Estimates. Image model prices change; these numbers are updated when they do.</p>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-5 pb-10 sm:px-6">
          <h2 className="text-3xl font-extrabold">Questions</h2>
          <div className="mt-6 space-y-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group pf-card px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
                  {q}
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink/65">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
