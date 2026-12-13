import { NextResponse } from "next/server";
import { rateLimit, rejectOversizedRequest, requireApiUser, safeText } from "../../../../lib/security/request";
import { requireSubscriber } from "../../../../lib/security/subscription";

// Posts a finished poster to ONE Facebook Page (the Page in META_PAGE_ID).
// Only subscribed users may post or test (checked here, not in the browser).
// GET          -> { configured, subscribed } so the Poster Maker can hide the button
// GET ?test=1  -> { name } of the Page, to check the token before a demo
// POST         -> form data: image (JPEG) + caption, returns { postId, url }
// The token only travels from this server to Meta, in a header, so it is
// never in a URL, a log line or a reply to the browser.
export const maxDuration = 60;

const GRAPH = "https://graph.facebook.com/v27.0";
const MAX_IMAGE = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB
const POSTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

// shortcut: counted in memory, so each Vercel instance counts on its own and a
// restart resets it. Move to a Supabase table if the limit must be exact.
const postTimes = new Map(); // user id -> times of posts in the last hour

const reply = (error, status) => NextResponse.json({ error }, { status });

function settings() {
  const pageId = process.env.META_PAGE_ID?.trim();
  const token = process.env.META_PAGE_ACCESS_TOKEN?.trim();
  return pageId && token ? { pageId: encodeURIComponent(pageId), token } : null;
}

function friendlyError({ code, error_subcode: subcode } = {}) {
  if (code === 190) {
    return subcode === 463
      ? "The Facebook access token has expired. Create a new Page token and update META_PAGE_ACCESS_TOKEN."
      : "Facebook did not accept the access token. Create a new Page token and update META_PAGE_ACCESS_TOKEN.";
  }
  if (code === 10 || (code >= 200 && code <= 299)) {
    return "Facebook says a permission is missing. Use a Page token (not a user token) with pages_manage_posts and pages_read_engagement.";
  }
  if (code === 100) return "Facebook could not find or open this Page. Check that META_PAGE_ID and the token belong to the same Page.";
  if (code === 324) return "Facebook could not read the poster image. Generate the poster again and retry.";
  if ([4, 17, 32, 341].includes(code)) return "Facebook is getting too many requests. Please wait a while and try again.";
  if (code === 368) return "Facebook has blocked this action for now. Check your Page for a notice from Facebook.";
  return "Facebook could not do this right now. Please try again later.";
}

// Returns { data }, { error } when Meta refused, or { lost: true } when no clear answer came back.
async function callMeta(path, token, init) {
  let data;
  try {
    const res = await fetch(`${GRAPH}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    data = await res.json();
  } catch {
    return { lost: true };
  }
  if (data?.error) {
    console.warn("[facebook] Meta error code", data.error.code, "subcode", data.error.error_subcode);
    return { error: friendlyError(data.error) };
  }
  return { data };
}

export async function GET(request) {
  const auth = await requireApiUser(request);
  if (auth.error) return reply("Please log in to post to Facebook.", auth.status);
  const meta = settings();
  const notPaid = meta && (await requireSubscriber(request, auth.user));
  if (!new URL(request.url).searchParams.has("test")) return NextResponse.json({ configured: Boolean(meta), subscribed: Boolean(meta) && !notPaid });

  if (!meta) return reply("Facebook posting is not set up.", 503);
  if (notPaid) return reply(notPaid.error, notPaid.status);
  const limited = rateLimit(request, "facebook-test", 10);
  if (limited) return reply(limited.error, limited.status);
  const { data, error } = await callMeta(`${meta.pageId}?fields=name`, meta.token);
  if (!data?.name) return reply(error || "Could not reach Facebook. Check the internet connection and try again.", 502);
  return NextResponse.json({ name: data.name });
}

export async function POST(request) {
  const tooBig = rejectOversizedRequest(request, MAX_IMAGE + 64 * 1024);
  if (tooBig) return reply("The poster image is too large to post.", tooBig.status);
  const auth = await requireApiUser(request);
  if (auth.error) return reply("Please log in to post to Facebook.", auth.status);
  const meta = settings();
  if (!meta) return reply("Facebook posting is not set up.", 503);
  const notPaid = await requireSubscriber(request, auth.user);
  if (notPaid) return reply(notPaid.error, notPaid.status);

  const form = await request.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof Blob) || image.size > MAX_IMAGE) return reply("Please send a poster image under 4 MB.", 400);
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return reply("The poster must be a JPEG image.", 400);

  const now = Date.now();
  const times = (postTimes.get(auth.user.id) || []).filter((t) => t > now - HOUR_MS);
  if (times.length >= POSTS_PER_HOUR) {
    const minutes = Math.ceil((times[0] + HOUR_MS - now) / 60_000);
    return reply(`You can post ${POSTS_PER_HOUR} times per hour. Try again in about ${minutes} min.`, 429);
  }
  times.push(now);
  postTimes.set(auth.user.id, times);

  const body = new FormData();
  body.append("source", new Blob([bytes], { type: "image/jpeg" }), "poster.jpg");
  // Meta renamed "message" to "caption" for photos; "message" is deprecated.
  body.append("caption", safeText(form.get("caption"), 2000));
  const { data, error } = await callMeta(`${meta.pageId}/photos`, meta.token, { method: "POST", body });
  if (error) {
    times.splice(times.indexOf(now), 1); // Meta refused, so nothing was posted: do not count it
    return reply(error, 502);
  }
  const postId = data?.post_id || data?.id;
  if (!postId) return reply("No clear answer from Facebook. The poster may already be posted, so check your Page before you try again.", 502);
  return NextResponse.json({ postId, url: `https://www.facebook.com/${postId}` });
}
