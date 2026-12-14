import { createClient } from "@supabase/supabase-js";
import { rateLimit } from "./request";

// Account limits (Free, Premium, Pro, Admin). The numbers live in the Supabase
// table "plans" and the database does the counting (supabase/schema.sql). It is
// asked with the user's own login token, and users cannot change their account.
export function userClient(request) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: request.headers.get("authorization") || "" } },
  });
}

async function ask(request, fn) {
  const { data, error } = await userClient(request).rpc(fn);
  if (!error && data !== null) return { data };
  console.warn("[plan] could not check the account:", error?.code);
  return { error: "Could not check your account. Please try again.", status: 503 };
}

const FEATURE_LOCKED = {
  post: "Posters and social posts are part of Premium and Pro. Upgrade on the Pricing page to unlock them.",
  enhance: "AI product photo enhancement is part of Premium and Pro. Upgrade on the Pricing page to unlock it.",
};

// Per-minute limit for a tool, which Admin skips. With countAi it also uses up
// one AI credit (supabase/credits.sql). With feature ("post" or "enhance") the
// plan must include that feature (Free does not). Returns null when the
// request may go on.
// shortcut: an AI call that fails still uses its credit. refund_ai() in the
// database can give it back if users complain.
export async function checkLimits(request, user, name, perMinute, countAi = false, feature = null) {
  let plan = null;
  const busy = rateLimit(user.id, name, perMinute);
  if (busy || feature) plan = (await ask(request, "my_plan")).data || null;
  if (busy && plan?.id !== "admin") return busy;
  // A locked feature stays locked when the account cannot be checked
  if (feature && !plan) return { error: "Could not check your account. Please try again.", status: 503 };
  if (feature) {
    // can_enhance only exists once credits.sql has run; until then it stays open
    const flag = feature === "post" ? plan.can_post : plan.can_enhance;
    if (flag === false) return { error: FEATURE_LOCKED[feature], status: 403, code: "upgrade" };
  }
  if (!countAi) return null;
  const { data: allowed, ...failed } = await ask(request, "use_ai");
  if (allowed === undefined) return failed;
  return allowed
    ? null
    : { error: "You have used all the AI credits of your plan. Upgrade on the Pricing page for more, or keep designing with your own images and text.", status: 429, code: "upgrade" };
}
