import { createClient } from "@supabase/supabase-js";

const buckets = new Map();

export function rejectOversizedRequest(request, maxBytes = 8 * 1024 * 1024) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes) {
    return { error: "Request is too large.", status: 413 };
  }
  return null;
}

export async function requireApiUser(request) {
  // LOCAL DEV ONLY: lets you test API routes without logging in.
  // Works only when NODE_ENV is "development" AND SKIP_API_AUTH=true in .env.local.
  // Review/remove this before pushing.
  if (process.env.NODE_ENV === "development" && process.env.SKIP_API_AUTH === "true") {
    console.warn("[security] SKIP_API_AUTH is ON: API login checks are being skipped (development only).");
    return { user: { id: "local-dev-user" } };
  }

  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!token || !url || !key) {
    return { error: "Please log in to use the AI and die-cut tools.", status: 401 };
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return { error: "Please log in to use the AI and die-cut tools.", status: 401 };
  return { user: data.user };
}

// Counted per account, so changing network does not reset it and people who
// share one network (a campus) do not block each other.
// shortcut: kept in memory, so each Vercel instance counts on its own. The
// daily AI limit is exact because the database counts it.
export function rateLimit(userId, name, limit, windowMs = 60_000) {
  if (buckets.size > 5000) {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }
  const key = `${name}:${userId}`;
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (current.count >= limit) {
    return { error: "Too many requests. Please wait a minute and try again.", status: 429 };
  }
  current.count += 1;
  return null;
}

export function isDataUrl(value, maxLength = 6 * 1024 * 1024) {
  return typeof value === "string" && value.length <= maxLength && /^data:image\/(png|jpeg|jpg|svg\+xml);base64,/.test(value);
}

export function safeText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
