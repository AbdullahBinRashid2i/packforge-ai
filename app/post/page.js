"use client";

// Post: pick a saved project, check the caption, then post now or schedule.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import StatusMessage from "../../components/ui/StatusMessage";
import SiteHeader from "../../components/site/SiteHeader";
import FacebookPost from "../../components/FacebookPost";

// The picture as a JPEG small enough to upload, on white where it is see-through
async function toJpeg(src) {
  const failed = "Could not prepare the picture. Open the project in the editor and save it again.";
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => { throw new Error(failed); });
  const k = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
  if (!blob) throw new Error(failed);
  return blob;
}

export default function PostPage() {
  const router = useRouter();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [pickedId, setPickedId] = useState("");
  const [poster, setPoster] = useState(null); // { id, image } of the picked project

  useEffect(() => {
    (async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) { setMessage("Saving projects is not set up yet."); setLoading(false); return; }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace("/login"); return; }
      // posterCaption is null when the project has no saved poster
      const { data, error } = await supabase.from("projects").select("id,name,thumbnail,posterCaption:canvas_json->poster->>caption").order("updated_at", { ascending: false });
      if (error) setMessage(error.message || "Could not load projects.");
      const asked = new URLSearchParams(window.location.search).get("project");
      setProjects(data || []);
      setPickedId((data?.find((p) => p.id === asked) || data?.[0])?.id || "");
      setLoading(false);
    })();
  }, [router]);

  const picked = projects.find((p) => p.id === pickedId);
  const hasPoster = picked?.posterCaption != null;

  // Posters are big, so only the picked one is loaded
  useEffect(() => {
    if (!hasPoster) return;
    let active = true;
    setMessage("");
    getSupabaseBrowserClient().from("projects").select("image:canvas_json->poster->>image").eq("id", pickedId).single().then(({ data, error }) => {
      if (!active) return;
      if (error || !data?.image) setMessage("Could not load the poster. Please refresh the page.");
      else setPoster({ id: pickedId, image: data.image });
    });
    return () => { active = false; };
  }, [pickedId, hasPoster]);

  const image = hasPoster ? (poster?.id === pickedId ? poster.image : null) : picked?.thumbnail;

  return (
    <main className="min-h-screen bg-bg text-ink">
      <SiteHeader />
      <section className="mx-auto max-w-7xl px-5 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold sm:text-4xl">Post</h1>
            <p className="mt-2 text-ink/60">Pick a product, make a poster for it, check the caption, then post it to your Facebook Page or schedule it.</p>
          </div>
          <Link href="/create" className="inline-flex min-h-11 items-center rounded-full border border-primary/20 bg-white px-5 text-sm font-bold text-primary hover:bg-primary/5">+ New design</Link>
        </div>
        {message && <StatusMessage className="mt-5">{message}</StatusMessage>}
        {loading ? (
          <div className="mt-8 h-72 animate-pulse rounded-[20px] border border-primary/10 bg-white" aria-label="Loading projects" />
        ) : !picked ? (
          <div className="mt-8 rounded-3xl border border-dashed border-primary/25 bg-white p-12 text-center">
            <p className="text-lg font-bold">No saved projects yet</p>
            <p className="mt-2 text-sm text-ink/60">Save a design first, then come back here to post it.</p>
            <Link href="/create" className="pf-cta mt-6 inline-flex min-h-11 items-center rounded-full px-6 text-sm font-bold">Create your first design</Link>
          </div>
        ) : (
          <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_1fr_360px]">
            <div>
              <h2 className="mb-3 font-bold">1. Which product?</h2>
              <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto p-1">
                {projects.map((p) => (
                  <button key={p.id} type="button" aria-pressed={p.id === pickedId} onClick={() => setPickedId(p.id)} className={`overflow-hidden rounded-2xl border-2 bg-white text-start cursor-pointer ${p.id === pickedId ? "border-primary" : "border-primary/10 hover:border-primary/40"}`}>
                    {p.thumbnail ? <img src={p.thumbnail} alt="" className="pf-stage h-28 w-full object-contain p-2" /> : <span className="pf-stage flex h-28 items-center justify-center text-xs text-ink/45">No preview yet</span>}
                    <span className="block truncate px-3 pt-2 text-sm font-bold" translate="no">{p.name}</span>
                    <span className="block px-3 pb-2 text-xs text-ink/55">{p.posterCaption != null ? "Poster ready" : "No poster yet"}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="mb-3 font-bold">2. Your picture</h2>
              <div className="pf-card overflow-hidden">
                {image ? <img src={image} alt={`Picture to post for ${picked.name}`} className="max-h-[60vh] w-full object-contain" /> : <p className="p-12 text-center text-sm text-ink/55">{hasPoster ? "Loading the poster…" : "This project has no picture yet."}</p>}
              </div>
              <Link href={`/editor?project=${picked.id}&poster=1`} className="pf-cta mt-4 inline-flex min-h-11 items-center rounded-full px-6 text-sm font-bold">
                {hasPoster ? "Make a new post picture" : "Create post"}
              </Link>
              {!hasPoster && <p className="mt-2 text-sm text-ink/65">This is the flat box design. “Create post” turns it into a poster of the real box, ready to post.</p>}
            </div>
            <div className="pf-card p-5">
              <FacebookPost getImage={() => toJpeg(image)} posterKey={picked.id} draft={picked.posterCaption || picked.name} ready={Boolean(image)} />
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
