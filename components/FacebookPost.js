"use client";

// "Post to Facebook Page" part of the Poster studio. Shows nothing unless the
// server has the Page settings. Posts only after "Post" and then "Yes, post".
import { useEffect, useState } from "react";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";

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

// getImage: returns the finished poster as a JPEG Blob. posterKey: changes with the poster.
export default function FacebookPost({ getImage, posterKey, ready }) {
  const [configured, setConfigured] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [caption, setCaption] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | confirm | posting | posted
  const [postUrl, setPostUrl] = useState("");
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [pageName, setPageName] = useState("");

  useEffect(() => {
    callApi(API).then((d) => {
      setConfigured(d.configured === true);
      setSubscribed(d.subscribed === true);
    }).catch(() => {});
  }, []);

  // A new or changed poster needs its own confirm
  useEffect(() => {
    setPhase((p) => (p === "posting" ? p : "idle"));
    setError("");
  }, [posterKey, ready]);

  if (!configured) return null;
  if (!subscribed) {
    return (
      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">6. Post to Facebook</h3>
        <p className="text-[13px] text-ink/60">Posting to Facebook is only for subscribed users.</p>
      </section>
    );
  }

  const post = async () => {
    setPhase("posting");
    setError("");
    try {
      const body = new FormData();
      body.append("image", await getImage(), "poster.jpg");
      body.append("caption", caption);
      const data = await callApi(API, { method: "POST", body });
      setPostUrl(data.url);
      setPhase("posted");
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
      <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">6. Post to Facebook</h3>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        disabled={phase === "posting"}
        rows={3}
        maxLength={2000}
        aria-label="Facebook caption"
        placeholder="Write a caption for your post"
        className="block w-full rounded-xl border border-primary/15 px-3 py-2 text-[13px] focus:outline-none focus:border-primary"
      />
      {phase === "confirm" ? (
        <div className="mt-2 rounded-xl bg-primary/5 p-3" role="group" aria-label="Confirm post">
          <p className="text-[13px] font-semibold text-primary mb-2">Post this to your Page?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={post} className="py-2 rounded-full bg-primary text-white text-xs font-semibold cursor-pointer">Yes, post</button>
            <button type="button" autoFocus onClick={() => setPhase("idle")} className={quiet}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setPhase("confirm")} disabled={!ready || phase === "posting"} className="w-full mt-2 py-2.5 rounded-full bg-primary text-white text-sm font-bold disabled:opacity-60 cursor-pointer">
          {phase === "posting" ? "Posting…" : "Post to Facebook Page"}
        </button>
      )}
      {!ready && <p className="text-[11px] text-ink/50 mt-1">Generate the poster first.</p>}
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
        {error && <p className="rounded-xl bg-accent/10 text-accent px-3 py-2">{error}</p>}
      </div>
    </section>
  );
}
