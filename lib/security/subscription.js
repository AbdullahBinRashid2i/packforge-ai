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

// { plan } when this account may post to Facebook, otherwise { error, status }.
export async function requireSubscriber(request) {
  const { data: plan, ...failed } = await ask(request, "my_plan");
  if (!plan) return failed;
  return plan.can_post === true ? { plan } : { error: "Posting to Facebook is only for Premium and Pro accounts.", status: 403 };
}

// Per-minute limit for a tool, which Admin skips. With countAi it also uses up
// one of today's AI designs. Returns null when the request may go on.
// shortcut: an AI design that fails still counts. Give it back if users complain.
export async function checkLimits(request, user, name, perMinute, countAi = false) {
  const busy = rateLimit(user.id, name, perMinute);
  if (user.id === "local-dev-user") return busy; // only exists with SKIP_API_AUTH in development
  if (busy && (await ask(request, "my_plan")).data?.id !== "admin") return busy;
  if (!countAi) return null;
  const { data: allowed, ...failed } = await ask(request, "use_ai");
  if (allowed === undefined) return failed;
  return allowed ? null : { error: "You have used all AI designs of your account for today. You can still design with your own images and text.", status: 429 };
}
