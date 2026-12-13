// Checks the Facebook route without posting anything: node scripts/test-facebook.mjs
// Supabase and Meta are faked, except the wrong-token check, which asks the real Meta server.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "next/server" || spec === "./request" || /lib\/security\/(request|subscription)$/.test(spec)) spec += ".js";
    return next(spec, ctx);
  },
});

const TOKEN = "fake-token-for-tests";
Object.assign(process.env, {
  NODE_ENV: "production",
  SKIP_API_AUTH: "true", // an old debug switch that must do nothing
  NEXT_PUBLIC_SUPABASE_URL: "https://fake.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fake",
  META_PAGE_ID: "123",
  META_PAGE_ACCESS_TOKEN: TOKEN,
});

const plan = (user) => {
  if (user === "dbDown") return Response.json({ code: "PGRST202", message: "no function" }, { status: 404 });
  const id = ["free", "admin"].includes(user) ? user : "premium";
  return Response.json({ id, can_post: id !== "free" });
};

const realFetch = globalThis.fetch;
let meta; // how the fake Meta answers
let calls = [];
let saved = []; // rows written to scheduled_posts
globalThis.fetch = async (url, init) => {
  if (String(url).includes("supabase.co")) {
    const user = new Headers(init.headers).get("authorization").slice(7);
    if (String(url).includes("/rest/v1/rpc/my_plan")) return plan(user);
    if (String(url).includes("/rest/v1/rpc/use_ai")) return Response.json(user !== "usedUp");
    if (String(url).includes("/rest/v1/scheduled_posts")) {
      saved.push(...JSON.parse(init.body));
      return new Response(null, { status: 201 });
    }
    return Response.json({ id: user, email: `${user}@test.com`, aud: "authenticated" });
  }
  calls.push({ url: String(url), init });
  return meta(url, init);
};

const seen = []; // everything that leaves the route: replies and logs
for (const k of ["log", "warn", "error"]) console[k] = (...a) => seen.push(a.join(" "));
const say = (s) => process.stdout.write(s + "\n");

const { GET, POST } = await import("../app/api/social/facebook/route.js");
const { checkLimits } = await import("../lib/security/subscription.js");
const API = "http://localhost/api/social/facebook";
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], { type: "image/jpeg" });
async function run(handler, { user, owner = user, query = "", image = jpeg(), caption = "Hello", ...extra } = {}) {
  process.env.META_PAGE_OWNER_EMAIL = `${owner}@Test.com`;
  const init = { headers: user ? { Authorization: `Bearer ${user}` } : {} };
  if (handler === POST) {
    init.method = "POST";
    init.body = new FormData();
    init.body.append("image", image, "p.jpg");
    init.body.append("caption", caption);
    for (const [k, v] of Object.entries(extra)) init.body.append(k, v);
  }
  const res = await handler(new Request(API + query, init));
  const text = await res.text();
  seen.push(text, JSON.stringify([...res.headers]));
  return { status: res.status, ...JSON.parse(text) };
}
const fails = (code, error_subcode) => () => Response.json({ error: { code, error_subcode, message: TOKEN } }, { status: 400 });
const posts = () => Response.json({ id: "9", post_id: "123_9" });

const inMin = (m) => Math.floor(Date.now() / 1000) + m * 60;
const limitsOf = async (user, name) => (await checkLimits(new Request(API, { headers: { Authorization: `Bearer ${user}` } }), { id: user }, name, 2, true))?.status;

const tests = {
  "schedule: 3 daily posts go to Facebook's queue and the user's list": async () => {
    meta = (url) => Response.json({ id: String(url).includes("/photos") ? "77" : "123_1" });
    saved = [];
    const at = inMin(60);
    assert.equal((await run(POST, { user: "s", at, days: 3 })).scheduled, 3);
    const feed = calls.filter((c) => c.url.endsWith("/123/feed")).map((c) => c.init.body);
    assert.deepEqual(feed.map((b) => Number(b.get("scheduled_publish_time"))), [at, at + 86400, at + 2 * 86400]);
    assert.ok(feed.every((b) => b.get("published") === "false" && b.get("attached_media[0]") === '{"media_fbid":"77"}'));
    const photos = calls.filter((c) => c.url.endsWith("/123/photos"));
    assert.ok(photos.length === 3 && photos.every((c) => c.init.body.get("published") === "false"));
    assert.equal(saved.length, 3);
  },
  "schedule: a bad time never reaches Facebook": async () => {
    meta = posts;
    for (const bad of [{ at: inMin(5) }, { at: inMin(31 * 1440) }, { at: "soon" }, { at: "" }, { at: inMin(60), days: 8 }, { at: inMin(28 * 1440), days: 7 }])
      assert.equal((await run(POST, { user: "s2", ...bad })).status, 400, JSON.stringify(bad));
    assert.equal(calls.length, 0);
  },
  "schedule: Facebook refusing is reported, nothing is listed": async () => {
    meta = fails(200);
    saved = [];
    assert.match((await run(POST, { user: "s3", at: inMin(60) })).error, /permission is missing/);
    assert.equal(saved.length, 0);
  },
  "limits: used-up day is refused, per-minute limit holds, Admin skips it": async () => {
    assert.equal(await limitsOf("usedUp", "t1"), 429);
    assert.deepEqual([await limitsOf("a", "t2"), await limitsOf("a", "t2"), await limitsOf("a", "t2")], [undefined, undefined, 429]);
    assert.deepEqual([await limitsOf("admin", "t3"), await limitsOf("admin", "t3"), await limitsOf("admin", "t3")], [undefined, undefined, undefined]);
  },
  "login required, the old SKIP_API_AUTH switch does nothing": async () => {
    meta = posts;
    assert.equal((await run(GET)).status, 401);
    assert.equal((await run(POST)).status, 401);
    assert.equal(calls.length, 0);
  },
  "not set up: button flag is false and posting is refused": async () => {
    delete process.env.META_PAGE_ID;
    assert.equal((await run(GET, { user: "a" })).configured, false);
    assert.equal((await run(POST, { user: "a" })).status, 503);
    process.env.META_PAGE_ID = "123";
    assert.equal((await run(GET, { user: "a" })).configured, true);
    assert.equal(calls.length, 0);
  },
  "only the Page owner may post: Free, Premium and Admin are refused, nothing reaches Facebook": async () => {
    meta = posts;
    for (const user of ["free", "a", "admin"]) {
      assert.match((await run(GET, { user, owner: "own" })).locked, /Only the owner/);
      assert.equal((await run(GET, { user, owner: "own", query: "?test=1" })).status, 403);
      assert.equal((await run(POST, { user, owner: "own" })).status, 403);
      assert.equal((await run(POST, { user, owner: "own", at: inMin(60) })).status, 403);
    }
    assert.equal(calls.length, 0);
    assert.equal((await run(GET, { user: "own" })).locked, null);
    assert.equal((await run(POST, { user: "own" })).status, 200);
  },
  "an owner on a Free account may not post, schedule or test, and nothing reaches Facebook": async () => {
    meta = posts;
    assert.match((await run(GET, { user: "free" })).locked, /Premium and Pro/);
    assert.equal((await run(GET, { user: "free", query: "?test=1" })).status, 403);
    assert.equal((await run(POST, { user: "free" })).status, 403);
    assert.equal((await run(POST, { user: "free", at: inMin(60) })).status, 403);
    assert.equal((await run(POST, { user: "dbDown" })).status, 503);
    assert.equal(calls.length, 0);
    assert.equal((await run(GET, { user: "a" })).locked, null);
  },
  "test connection shows the Page name (fake Meta)": async () => {
    meta = () => Response.json({ name: "Demo Page", id: "123" });
    assert.equal((await run(GET, { user: "a", query: "?test=1" })).name, "Demo Page");
    assert.match(calls[0].url, /\/v27\.0\/me\?fields=id,name$/);
    meta = () => Response.json({ name: "A Person", id: "456" }); // what Meta answers for a user token
    assert.match((await run(GET, { user: "a", query: "?test=1" })).error, /not the token of your Page/);
  },
  "post sends image and caption, returns the link (fake Meta)": async () => {
    meta = posts;
    const r = await run(POST, { user: "a", caption: "Eid offer" });
    assert.deepEqual([r.postId, r.url], ["123_9", "https://www.facebook.com/123_9"]);
    const { url, init } = calls[0];
    assert.match(url, /\/v27\.0\/123\/photos$/);
    assert.equal(init.body.get("caption"), "Eid offer");
    assert.equal(init.body.get("source").type, "image/jpeg");
  },
  "a file that is not a JPEG is refused": async () => {
    assert.equal((await run(POST, { user: "a", image: new Blob(["<svg>"], { type: "image/jpeg" }) })).status, 400);
    assert.equal(calls.length, 0);
  },
  "expired token, missing permission and network errors are friendly": async () => {
    meta = fails(190, 463);
    assert.match((await run(POST, { user: "b" })).error, /expired/);
    meta = fails(200);
    assert.match((await run(POST, { user: "b" })).error, /permission is missing/);
    meta = () => { throw new TypeError("fetch failed"); };
    assert.match((await run(GET, { user: "b", query: "?test=1" })).error, /Could not reach Facebook/);
    assert.match((await run(POST, { user: "b" })).error, /check your Page/);
  },
  "5 posts per hour per user, refused posts not counted": async () => {
    meta = fails(190);
    for (let i = 0; i < 6; i++) assert.equal((await run(POST, { user: "c" })).status, 502);
    meta = posts;
    for (let i = 0; i < 5; i++) assert.equal((await run(POST, { user: "c" })).status, 200);
    assert.equal((await run(POST, { user: "c" })).status, 429);
    assert.equal((await run(POST, { user: "d" })).status, 200);
    for (let i = 0; i < 6; i++) assert.equal((await run(POST, { user: "admin" })).status, 200);
  },
  "wrong token gives a friendly error (real Meta server)": async () => {
    meta = realFetch;
    assert.match((await run(GET, { user: "a", query: "?test=1" })).error, /did not accept the access token/);
    assert.match((await run(POST, { user: "e" })).error, /did not accept the access token/);
  },
  "the token is in no reply, header, log or URL": async () => {
    assert.ok(seen.length > 20);
    assert.ok(!seen.join("\n").includes(TOKEN));
  },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  calls = [];
  try {
    await test();
    assert.ok(!calls.some((c) => c.url.includes(TOKEN)));
    say(`PASS  ${name}`);
  } catch (err) {
    failed++;
    say(`FAIL  ${name}\n      ${err.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
