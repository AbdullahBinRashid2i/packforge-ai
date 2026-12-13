import { NextResponse } from "next/server";
import { rejectOversizedRequest, requireApiUser, safeText } from "../../../../lib/security/request";
import { checkLimits, userClient } from "../../../../lib/security/subscription";

// Posts a finished poster to ONE Facebook Page (the Page in META_PAGE_ID).
// Only the Page owner's account may post or test, not even Admin. Which account
// that is lives in the Supabase table facebook_owner (supabase/switch-facebook-account.sql),
// or META_PAGE_OWNER_EMAIL when that table has no row. Checked here, not in the browser.
// The owner may post on any plan: it is their own Page.
// GET          -> { configured, owner, locked } where locked says why this user may not post
// GET ?test=1  -> { name } of the Page, to check the token before a demo
// POST         -> form data: image (JPEG) + caption, returns { postId, url }
//   with "at" (Unix seconds) and "days" (1 to 7) it schedules the post once a
//   day instead, returns { scheduled }. Facebook keeps and publishes these.
// The token only travels from this server to Meta, in a header, so it is
// never in a URL, a log line or a reply to the browser.
export const maxDuration = 60;

const GRAPH = "https://graph.facebook.com/v27.0";
const MAX_IMAGE = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB
const POSTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;
const DAY_S = 24 * 60 * 60;

// shortcut: counted in memory, so each Vercel instance counts on its own and a
// restart resets it. Move to a Supabase table if the limit must be exact.
const postTimes = new Map(); // user id -> times of posts in the last hour

const reply = (error, status) => NextResponse.json({ error }, { status });

function settings() {
  const pageId = process.env.META_PAGE_ID?.trim();
  const token = process.env.META_PAGE_ACCESS_TOKEN?.trim();
  const owner = process.env.META_PAGE_OWNER_EMAIL?.trim().toLowerCase();
  return pageId && token ? { pageId: encodeURIComponent(pageId), token, owner } : null;
}

// user comes from Supabase (requireApiUser), so the email cannot be faked by the browser
async function requireOwner(request, user, meta) {
  const { data, error } = await userClient(request).rpc("is_facebook_owner");
  if (error) console.warn("[facebook] could not read facebook_owner:", error.code);
  const owner = typeof data === "boolean" ? data : Boolean(meta.owner) && user.email?.toLowerCase() === meta.owner;
  if (!owner) return { error: "Posting is locked. Only the owner of the connected Facebook Page can post.", status: 403 };
  return { plan: { id: "owner" } };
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

// Meta's flow for a scheduled photo: upload it hidden, then attach it to a scheduled post.
async function schedulePost(meta, jpeg, caption, at) {
  const photo = new FormData();
  photo.append("source", jpeg, "poster.jpg");
  photo.append("published", "false");
  photo.append("temporary", "true");
  const upload = await callMeta(`${meta.pageId}/photos`, meta.token, { method: "POST", body: photo });
  if (!upload.data?.id) return { error: upload.error || "Could not send the poster to Facebook. Please try again." };
  const post = new FormData();
  post.append("message", caption);
  post.append("attached_media[0]", JSON.stringify({ media_fbid: upload.data.id }));
  post.append("published", "false");
  post.append("scheduled_publish_time", String(at));
  post.append("unpublished_content_type", "SCHEDULED");
  const { data, error } = await callMeta(`${meta.pageId}/feed`, meta.token, { method: "POST", body: post });
  if (data?.id) return { at, id: data.id };
  return { error: error || "No clear answer from Facebook. Check the scheduled posts of your Page before you try again." };
}

export async function GET(request) {
  const auth = await requireApiUser(request);
  if (auth.error) return reply("Please log in to post to Facebook.", auth.status);
  const meta = settings();
  const access = meta ? await requireOwner(request, auth.user, meta) : {};
  if (!new URL(request.url).searchParams.has("test")) return NextResponse.json({ configured: Boolean(meta), owner: Boolean(meta && !access.error), locked: access.error || null });

  if (!meta) return reply("Facebook posting is not set up.", 503);
  if (access.error) return reply(access.error, access.status);
  const limited = await checkLimits(request, auth.user, "facebook-test", 10);
  if (limited) return reply(limited.error, limited.status);
  // "me" is the Page itself only with a Page token. A user token can read the Page but not post to it.
  const { data, error } = await callMeta("me?fields=id,name", meta.token);
  if (!data?.name) return reply(error || "Could not reach Facebook. Check the internet connection and try again.", 502);
  if (data.id !== meta.pageId) return reply("This is not the token of your Page, so posting will not work. Put the Page token in META_PAGE_ACCESS_TOKEN.", 502);
  return NextResponse.json({ name: data.name });
}

export async function POST(request) {
  const tooBig = rejectOversizedRequest(request, MAX_IMAGE + 64 * 1024);
  if (tooBig) return reply("The poster image is too large to post.", tooBig.status);
  const auth = await requireApiUser(request);
  if (auth.error) return reply("Please log in to post to Facebook.", auth.status);
  const meta = settings();
  if (!meta) return reply("Facebook posting is not set up.", 503);
  const access = await requireOwner(request, auth.user, meta);
  if (access.error) return reply(access.error, access.status);

  const form = await request.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof Blob) || image.size > MAX_IMAGE) return reply("Please send a poster image under 4 MB.", 400);
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return reply("The poster must be a JPEG image.", 400);

  const caption = safeText(form.get("caption"), 2000);
  const now = Date.now();
  const at = form.has("at") ? Number(form.get("at")) : null;
  const days = Number(form.get("days") || 1);
  if (at !== null) {
    const ok = Number.isInteger(at) && Number.isInteger(days) && days >= 1 && days <= 7
      && at >= now / 1000 + 10 * 60 && at + (days - 1) * DAY_S <= now / 1000 + 30 * DAY_S;
    if (!ok) return reply("Pick a time between 10 minutes and 30 days from now.", 400);
  }

  const times = (postTimes.get(auth.user.id) || []).filter((t) => t > now - HOUR_MS);
  if (times.length >= POSTS_PER_HOUR && access.plan.id !== "admin") {
    const minutes = Math.ceil((times[0] + HOUR_MS - now) / 60_000);
    return reply(`You can post ${POSTS_PER_HOUR} times per hour. Try again in about ${minutes} min.`, 429);
  }
  times.push(now);
  postTimes.set(auth.user.id, times);

  const jpeg = new Blob([bytes], { type: "image/jpeg" });
  if (at !== null) {
    const results = await Promise.all(Array.from({ length: days }, (_, i) => schedulePost(meta, jpeg, caption, at + i * DAY_S)));
    const done = results.filter((r) => r.id);
    const problem = results.find((r) => r.error)?.error;
    if (!done.length) return reply(problem, 502);
    const { error: listError } = await userClient(request).from("scheduled_posts").insert(
      done.map((r) => ({ facebook_post_id: r.id, caption, post_at: new Date(r.at * 1000).toISOString() }))
    );
    if (listError) console.warn("[facebook] scheduled, but not saved to the list:", listError.code);
    return NextResponse.json({ scheduled: done.length, warning: problem && `Only ${done.length} of ${days} posts were scheduled. ${problem}` });
  }

  const body = new FormData();
  body.append("source", jpeg, "poster.jpg");
  // Meta renamed "message" to "caption" for photos; "message" is deprecated.
  body.append("caption", caption);
  const { data, error } = await callMeta(`${meta.pageId}/photos`, meta.token, { method: "POST", body });
  if (error) {
    times.splice(times.indexOf(now), 1); // Meta refused, so nothing was posted: do not count it
    return reply(error, 502);
  }
  const postId = data?.post_id || data?.id;
  if (!postId) return reply("No clear answer from Facebook. The poster may already be posted, so check your Page before you try again.", 502);
  return NextResponse.json({ postId, url: `https://www.facebook.com/${postId}` });
}
