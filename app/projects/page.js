"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import Button from "../../components/ui/Button";
import StatusMessage from "../../components/ui/StatusMessage";

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);

  async function loadProjects() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMessage("Saving projects is not set up yet. Add the Supabase URL and key to the environment settings."); setLoading(false); return; }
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
    const { error } = await getSupabaseBrowserClient().from("projects").delete().eq("id", project.id);
    if (error) setMessage(error.message || "Could not delete project."); else {
      setPendingDelete(null);
      loadProjects();
    }
  }

  const visibleProjects = projects.filter((project) => project.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <main className="min-h-screen bg-bg text-ink">
      <header className="border-b border-primary/10 bg-white/90 px-5 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link href="/" className="text-xl font-bold tracking-tight text-primary" style={{ fontFamily: "var(--font-poppins)" }}>PackForge AI</Link>
          <div className="flex items-center gap-2"><Link href="/editor" className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">New design</Link><Button variant="subtle" size="sm" onClick={logout}>Log out</Button></div>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="text-3xl font-bold text-primary">My projects</h1>
        <p className="mt-2 text-sm text-ink/65">Your saved packaging designs.</p>
        {message && <StatusMessage className="mt-5">{message}</StatusMessage>}
        {!loading && projects.length > 0 && <label className="mt-7 block max-w-md"><span className="text-sm font-semibold text-ink">Search projects</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by project name" className="mt-1.5 min-h-11 w-full rounded-xl border border-primary/20 bg-white px-3.5 outline-none focus:border-primary focus:ring-2 focus:ring-focus/20" /></label>}
        {loading ? <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-64 animate-pulse rounded-2xl border border-primary/10 bg-white" aria-label="Loading project" />)}</div> : projects.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-primary/20 bg-white p-10 text-center"><p className="font-semibold text-primary">No saved projects yet</p><p className="mt-2 text-sm text-ink/60">Start with a packaging template and your work will appear here.</p><Link href="/editor" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white">Create your first design</Link></div> : visibleProjects.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-primary/20 bg-white p-10 text-center text-sm text-ink/60">No projects match “{search}”.</div> : <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{visibleProjects.map((project) => <article key={project.id} className="overflow-hidden rounded-2xl border border-primary/10 bg-white shadow-sm">{project.thumbnail ? <img src={project.thumbnail} alt={`${project.name} preview`} className="h-44 w-full bg-panel object-cover" /> : <div className="flex h-44 items-center justify-center bg-panel text-sm text-ink/45">No preview yet</div>}<div className="p-4"><h2 className="truncate font-semibold text-primary">{project.name}</h2><p className="mt-1 text-xs text-ink/55">Updated {new Date(project.updated_at).toLocaleDateString()}</p><div className="mt-4 flex flex-wrap gap-2"><Link href={`/editor?project=${project.id}`} className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white">Open</Link><Button variant="subtle" size="sm" onClick={() => renameProject(project)}>Rename</Button><Button variant="danger" size="sm" onClick={() => setPendingDelete(project)}>Delete</Button></div></div></article>)}</div>}
        {pendingDelete && <div role="dialog" aria-modal="true" aria-labelledby="delete-title" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 px-5"><div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"><h2 id="delete-title" className="text-lg font-bold text-primary">Delete project?</h2><p className="mt-2 text-sm leading-6 text-ink/65">“{pendingDelete.name}” will be permanently removed from your projects.</p><div className="mt-6 flex justify-end gap-2"><Button variant="secondary" onClick={() => setPendingDelete(null)}>Keep project</Button><Button variant="danger" onClick={() => deleteProject(pendingDelete)}>Delete project</Button></div></div></div>}
      </section>
    </main>
  );
}
