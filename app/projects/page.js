"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadProjects() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMessage("Supabase settings are missing in .env.local."); setLoading(false); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.replace("/login"); return; }
    const { data, error } = await supabase.from("projects").select("id,name,thumbnail,created_at,updated_at").order("updated_at", { ascending: false });
    if (error) setMessage(error.message || "Could not load projects.");
    setProjects(data || []);
    setLoading(false);
  }

  useEffect(() => { loadProjects(); }, []);

  async function logout() {
    await getSupabaseBrowserClient()?.auth.signOut();
    router.replace("/");
  }

  async function renameProject(project) {
    const name = window.prompt("Project name", project.name);
    if (!name?.trim()) return;
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from("projects").update({ name: name.trim(), updated_at: new Date().toISOString() }).eq("id", project.id);
    if (error) setMessage(error.message || "Could not rename project."); else loadProjects();
  }

  async function deleteProject(project) {
    if (!window.confirm(`Delete ${project.name}?`)) return;
    const { error } = await getSupabaseBrowserClient().from("projects").delete().eq("id", project.id);
    if (error) setMessage(error.message || "Could not delete project."); else loadProjects();
  }

  return (
    <main className="min-h-screen bg-bg text-ink">
      <header className="border-b border-primary/10 bg-white/90 px-5 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link href="/" className="text-xl font-bold text-primary">PackForge AI</Link>
          <div className="flex items-center gap-2"><Link href="/editor" className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">New design</Link><button onClick={logout} className="rounded-xl bg-panel px-4 py-2 text-sm font-semibold text-primary">Log out</button></div>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="text-3xl font-bold text-primary">My projects</h1>
        <p className="mt-2 text-sm text-ink/65">Your saved packaging designs.</p>
        {message && <p className="mt-5 rounded-xl bg-error/10 px-4 py-3 text-sm text-error">{message}</p>}
        {loading ? <p className="mt-8 text-sm text-ink/65">Loading projects...</p> : projects.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-primary/20 bg-white p-10 text-center"><p className="text-ink/65">No saved projects yet.</p><Link href="/editor" className="mt-4 inline-block rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">Open editor</Link></div> : <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{projects.map((project) => <article key={project.id} className="overflow-hidden rounded-2xl border border-primary/10 bg-white shadow-sm">{project.thumbnail ? <img src={project.thumbnail} alt="" className="h-44 w-full object-cover bg-panel" /> : <div className="h-44 bg-panel" />}<div className="p-4"><h2 className="truncate font-semibold text-primary">{project.name}</h2><p className="mt-1 text-xs text-ink/55">Updated {new Date(project.updated_at).toLocaleDateString()}</p><div className="mt-4 flex gap-2"><Link href={`/editor?project=${project.id}`} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white">Open</Link><button onClick={() => renameProject(project)} className="rounded-lg bg-panel px-3 py-2 text-xs font-semibold text-primary">Rename</button><button onClick={() => deleteProject(project)} className="rounded-lg bg-error/10 px-3 py-2 text-xs font-semibold text-error">Delete</button></div></div></article>)}</div>}
      </section>
    </main>
  );
}
