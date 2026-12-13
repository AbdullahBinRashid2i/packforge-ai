// The three plans, in one place. The pricing page, the plan badge and the
// limit messages all read this list. Prices are placeholders: change them here.
// The real limits are kept in Supabase (table "plans", supabase/credits.sql):
// keep the credit numbers below the same as the ones there.

// What one AI credit costs us (an estimate, change it when the bill says so):
// one design = one image from the OpenAI image model (medium quality,
// 1024 x 1536) plus a short text prompt. 1 credit = 1 AI design, poster or photo enhancement.
export const AI_COST_PER_CREDIT = 0.06; // US dollars

export const PLANS = [
  {
    id: "free",
    name: "Free",
    price: 0,
    credits: 5,
    period: "once", // 5 credits in total, they do not come back
    blurb: "Try PackForge on a real product.",
    features: [
      { text: "5 AI designs in total", on: true },
      { text: "All box, can, bottle and jar die-cuts", on: true },
      { text: "Editor and print-ready PDF", on: true },
      { text: "Up to 5 saved designs", on: true },
      { text: "Posters and social posts", on: false },
      { text: "AI product photo enhancement", on: false },
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: 12,
    credits: 120,
    period: "month",
    blurb: "Everything PackForge can do.",
    popular: true,
    features: [
      { text: "120 AI credits every month", on: true },
      { text: "All box, can, bottle and jar die-cuts", on: true },
      { text: "Editor and print-ready PDF", on: true },
      { text: "Unlimited saved designs", on: true },
      { text: "Posters and social posts", on: true },
      { text: "AI product photo enhancement", on: true },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: 29,
    credits: 300,
    period: "month",
    blurb: "Premium with more credits, for busy brands.",
    features: [
      { text: "300 AI credits every month", on: true },
      { text: "Everything in Premium", on: true },
      { text: "Unlimited saved designs", on: true },
      { text: "Posters and social posts", on: true },
      { text: "AI product photo enhancement", on: true },
      { text: "Priority when the AI is busy", on: true },
    ],
  },
];

export const planById = (id) => PLANS.find((p) => p.id === id) || null;

// Our cost and margin for a paid plan, if every credit is used
export function planMargin(plan) {
  const cost = plan.credits * AI_COST_PER_CREDIT;
  return { cost, margin: plan.price ? (plan.price - cost) / plan.price : 0, perCredit: plan.price ? plan.price / plan.credits : 0 };
}

export function money(v) {
  if (v === 0) return "$0";
  const r = Math.round(v * 1000) / 1000;
  const digits = Math.round(r * 100) === r * 100 ? 2 : 3;
  return `$${r.toFixed(digits).replace(/\.00$/, "")}`;
}
