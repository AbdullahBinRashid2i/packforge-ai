"use client";

// Caption, "Post now" and "Schedule" on the Post page.
// Posts or schedules only after a second "Yes" click.
import { useEffect, useState } from "react";
import { getSupabaseAuthHeaders, getSupabaseBrowserClient } from "../lib/supabase/browser";

const API = "/api/social/facebook";

async function callApi(path, init) {
  let res;
  try {
    res = await fetch(path, { ...init, headers: await getSupabaseAuthHeaders() });
  } catch {
    throw new Error(
      init
        ? "The connection was lost. The poster may already be posted, so check your Page before you try again."
        : "Could not connect. Check your internet and try again."
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

// A Date as the local "YYYY-MM-DDTHH:MM" that a datetime-local input uses
const localInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

// getImage: returns the picture as a JPEG Blob. posterKey: the picked project.
// draft: the first caption for this project; the user can change it.
export default function FacebookPost({ getImage, posterKey, draft = "", ready }) {
  const [configured, setConfigured] = useState(null); // null while checking
  const [locked, setLocked] = useState(null); // why this account may not post
  const [caption, setCaption] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | confirm | confirm-schedule | posting | posted | scheduled
  const [postUrl, setPostUrl] = useState("");
  const [error, setError] = useState("");
  const [when, setWhen] = useState("");
  const [days, setDays] = useState(1);
  const [queue, setQueue] = useState([]);
  const [testing, setTesting] = useState(false);
  const [pageName, setPageName] = useState("");

  useEffect(() => {
    callApi(API).then((d) => {
      setConfigured(d.configured === true);
      setLocked(d.locked);
    }).catch((err) => setError(err.message));
    loadQueue();
  }, []);

  async function loadQueue() {
    const { data } = (await getSupabaseBrowserClient()?.from("scheduled_posts").select("id,caption,post_at").gt("post_at", new Date().toISOString()).order("post_at")) || {};
    if (data) setQueue(data);
  }

  // Another project brings its own caption and needs its own confirm
  useEffect(() => {
    setCaption(draft);
    setPhase((p) => (p === "posting" ? p : "idle"));
    setError("");
  }, [posterKey, draft]);

  if (configured === null && !error) {
    return <p className="text-[13px] text-ink/60" role="status">Checking Facebook…</p>;
  }
  // Every account but the Page owner's: no Facebook for them yet
  if (!configured || locked) {
    return (
      <section>
        <h2 className="mb-3 font-bold">3. What to say</h2>
        <button type="button" disabled className="w-full py-2.5 rounded-full bg-primary text-white text-sm font-bold opacity-60">🔒 Post now</button>
        <p className="mt-2 text-[13px] text-ink/60" role="status">{error || "Coming soon: Facebook posting will be connected to your account."}</p>
      </section>
    );
  }

  const post = async (schedule) => {
    setPhase("posting");
    setError("");
    try {
      const body = new FormData();
      body.append("image", await getImage(), "poster.jpg");
      body.append("caption", caption);
      if (schedule) {
        body.append("at", Math.floor(new Date(when).getTime() / 1000));
        body.append("days", days);
      }
      const data = await callApi(API, { method: "POST", body });
      if (schedule) loadQueue();
      else setPostUrl(data.url);
      setError(data.warning || "");
      setPhase(schedule ? "scheduled" : "posted");
    } catch (err) {
      setError(err.message);
      setPhase("idle");
    }
  };

  const test = async () => {
    setTesting(true);
    setError("");
    setPageName("");
    try {
      setPageName((await callApi(`${API}?test=1`)).name);
    } catch (err) {
      setError(err.message);
    }
    setTesting(false);
  };

  const quiet = "py-2 rounded-full border border-primary/15 text-primary text-xs font-semibold hover:bg-primary/5 disabled:opacity-60 cursor-pointer";

  return (
    <section>
      <h2 className="mb-3 font-bold">3. What to say</h2>
      <p className="mb-2 rounded-xl bg-primary/5 px-3 py-2 text-[12px] text-primary font-semibold">✓ Your account is connected to the Facebook Page. You can post and schedule.</p>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        disabled={phase === "posting"}
        rows={6}
        maxLength={2000}
        aria-label="Facebook caption"
        placeholder="Write a caption for your post"
        className="block w-full rounded-xl border border-primary/15 px-3 py-2 text-[13px] focus:outline-none focus:border-primary"
      />
      {phase === "confirm" || phase === "confirm-schedule" ? (
        <div className="mt-2 rounded-xl bg-primary/5 p-3" role="group" aria-label="Confirm post">
          <p className="text-[13px] font-semibold text-primary mb-2">
            {phase === "confirm" ? "Post this to your Page?" : `Post this to your Page on ${new Date(when).toLocaleString()}${days > 1 ? `, then every day, ${days} days in total` : ""}?`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => post(phase === "confirm-schedule")} className="py-2 rounded-full bg-primary text-white text-xs font-semibold cursor-pointer">{phase === "confirm" ? "Yes, post" : "Yes, schedule"}</button>
            <button type="button" autoFocus onClick={() => setPhase("idle")} className={quiet}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <button type="button" onClick={() => setPhase("confirm")} disabled={!ready || phase === "posting"} className="w-full mt-2 py-2.5 rounded-full bg-primary text-white text-sm font-bold disabled:opacity-60 cursor-pointer">
            {phase === "posting" ? "Sending…" : "Post now"}
          </button>
          <div className="mt-3 rounded-xl border border-primary/15 p-3 space-y-2">
            <p className="text-[13px] font-semibold text-primary">Or schedule it</p>
            <input
              type="datetime-local"
              value={when}
              min={localInput(Date.now() + 11 * 60_000)}
              max={localInput(Date.now() + 23 * 86_400_000)}
              onChange={(e) => setWhen(e.target.value)}
              aria-label="Date and time"
              className="block w-full rounded-xl border border-primary/15 px-3 py-2 text-[13px] focus:outline-none focus:border-primary"
            />
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Repeat" className="block w-full rounded-xl border border-primary/15 px-3 py-2 text-[13px] focus:outline-none focus:border-primary">
              <option value={1}>One time</option>
              <option value={3}>Every day for 3 days</option>
              <option value={7}>Every day for 7 days</option>
            </select>
            <button type="button" onClick={() => setPhase("confirm-schedule")} disabled={!ready || !when || phase === "posting"} className={`${quiet} w-full`}>
              Schedule post
            </button>
          </div>
        </>
      )}
      {!ready && <p className="text-[11px] text-ink/50 mt-1">Wait for the picture, or pick a project that has one.</p>}
      <button type="button" onClick={test} disabled={testing} className={`${quiet} w-full mt-2`}>
        {testing ? "Testing…" : "Test connection"}
      </button>
      <div aria-live="polite" className="text-[12px] mt-2 space-y-1">
        {pageName && <p className="text-primary">Connected to <b translate="no">{pageName}</b></p>}
        {phase === "posted" && (
          <p className="text-primary font-semibold">
            Posted. <a href={postUrl} target="_blank" rel="noopener noreferrer" className="underline">View post</a>
          </p>
        )}
        {phase === "scheduled" && <p className="text-primary font-semibold">Scheduled. Facebook will publish it for you.</p>}
        {error && <p className="rounded-xl bg-accent/10 text-accent px-3 py-2">{error}</p>}
      </div>
      {queue.length > 0 && (
        <div className="mt-3">
          <p className="text-[13px] font-semibold text-primary">Scheduled posts</p>
          <ul className="mt-1 space-y-1">
            {queue.map((q) => (
              <li key={q.id} className="rounded-xl bg-primary/5 px-3 py-2 text-[12px]">
                <b>{new Date(q.post_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</b>
                <span className="block truncate text-ink/60">{q.caption || "No caption"}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-ink/50 mt-1">To change or cancel a post, open your Page's scheduled posts on Facebook.</p>
        </div>
      )}
    </section>
  );
}
