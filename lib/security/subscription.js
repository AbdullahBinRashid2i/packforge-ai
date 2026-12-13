import { createClient } from "@supabase/supabase-js";

// Returns null when the user has a running paid plan, or { error, status }.
// Reads with the user's own login token. The database lets users read their
// plan but never change it (supabase/schema.sql), so the answer can be trusted.
export async function requireSubscriber(request, user) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: request.headers.get("authorization") || "" } },
  });
  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan,status,current_period_end")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.warn("[subscription] could not read the plan:", error.code);
    return { error: "Could not check your plan. Please try again.", status: 503 };
  }
  const paid = data?.plan === "paid" && data.status === "active" && Date.parse(data.current_period_end) > Date.now();
  return paid ? null : { error: "Posting to Facebook is only for subscribed users.", status: 403 };
}
