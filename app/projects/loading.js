export default function ProjectsLoading() {
  return (
    <main className="min-h-screen bg-bg px-5 py-10" aria-busy="true" aria-label="Loading projects">
      <div className="mx-auto max-w-6xl">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-panel" />
        <div className="mt-3 h-4 w-72 animate-pulse rounded bg-panel" />
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-64 animate-pulse rounded-2xl border border-primary/10 bg-white" />)}
        </div>
      </div>
    </main>
  );
}
