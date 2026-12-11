import { createBrowserClient } from "@supabase/ssr";

let browserClient;

export function getSupabaseBrowserClient() {
  if (browserClient) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) return null;

  browserClient = createBrowserClient(url, key);
  return browserClient;
}

// A saved login can go stale (for example after logging in somewhere else,
// a password change, or a reset Supabase project). Supabase then answers
// "Invalid Refresh Token: Refresh Token Not Found".
function isStaleSessionError(error) {
  if (!error) return false;
  const code = error.code || "";
  return (
    code === "refresh_token_not_found" ||
    code === "refresh_token_already_used" ||
    code === "session_not_found" ||
    /refresh token/i.test(error.message || "")
  );
}

// Forget the saved login in this browser only (no network call needed).
async function clearLocalSession(supabase) {
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Nothing else to do: the user is simply treated as logged out.
  }
}

// Returns the current session, or null. A stale or broken saved login is
// cleared quietly so the app shows the logged-out state instead of crashing.
export async function getSafeSession() {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      if (isStaleSessionError(error)) await clearLocalSession(supabase);
      return null;
    }
    return data.session || null;
  } catch (error) {
    if (isStaleSessionError(error)) await clearLocalSession(supabase);
    return null;
  }
}

export async function getSupabaseAuthHeaders() {
  const session = await getSafeSession();
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
}
