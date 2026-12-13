// Checks the Facebook route without posting anything: node scripts/test-facebook.mjs
// Supabase and Meta are faked, except the wrong-token check, which asks the real Meta server.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "next/server" || spec.endsWith("lib/security/request")) spec += ".js";
    return next(spec, ctx);
  },
});

const TOKEN = "fake-token-for-tests";
Object.assign(process.env, {
  NODE_ENV: "production",
  SKIP_API_AUTH: "true", // must be ignored in production
  NEXT_PUBLIC_SUPABASE_URL: "https://fake.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fake",
  META_PAGE_ID: "123",
  META_PAGE_ACCESS_TOKEN: TOKEN,
});

const realFetch = globalThis.fetch;
let meta; // how the fake Meta answers
let calls = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("supabase.co")) {
    const user = new Headers(init.headers).get("authorization").slice(7);
    return Response.json({ id: user, aud: "authenticated" });
  }
  calls.push({ url: String(url), init });
  return meta(url, init);
};

const seen = []; // everything that leaves the route: replies and logs
for (const k of ["log", "warn", "error"]) console[k] = (...a) => seen.push(a.join(" "));
const say = (s) => process.stdout.write(s + "\n");

const { GET, POST } = await import("../app/api/social/facebook/route.js");
const API = "http://localhost/api/social/facebook";
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], { type: "image/jpeg" });
async function run(handler, { user, query = "", image = jpeg(), caption = "Hello" } = {}) {
  const init = { headers: user ? { Authorization: `Bearer ${user}` } : {} };
  if (handler === POST) {
    init.method = "POST";
    init.body = new FormData();
    init.body.append("image", image, "p.jpg");
    init.body.append("caption", caption);
  }
  const res = await handler(new Request(API + query, init));
  const text = await res.text();
  seen.push(text, JSON.stringify([...res.headers]));
  return { status: res.status, ...JSON.parse(text) };
}
const fails = (code, error_subcode) => () => Response.json({ error: { code, error_subcode, message: TOKEN } }, { status: 400 });
const posts = () => Response.json({ id: "9", post_id: "123_9" });

const tests = {
  "login required, SKIP_API_AUTH ignored in production": async () => {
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
  "test connection shows the Page name (fake Meta)": async () => {
    meta = () => Response.json({ name: "Demo Page", id: "123" });
    assert.equal((await run(GET, { user: "a", query: "?test=1" })).name, "Demo Page");
    assert.match(calls[0].url, /\/v27\.0\/123\?fields=name$/);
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
