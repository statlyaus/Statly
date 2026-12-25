export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-muted">
      {/* As tall as the Ink product bar (45px) and the white app header (4rem) that replace it. */}
      <div className="ground-ink h-[45px] w-full" aria-hidden="true" />
      <div className="ground-white h-16 w-full border-b border-border" aria-hidden="true" />
      <main
        className="mx-auto flex max-w-[var(--app-shell-max-width)] flex-col gap-5 px-4 pb-12 pt-6 sm:px-6 lg:px-8 2xl:px-10"
        role="main"
        aria-busy="true"
      >
        <div role="status" className="space-y-5">
          <span className="sr-only">Loading your leagues</span>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="h-9 w-48 animate-pulse motion-reduce:animate-none bg-card" />
            <div className="flex gap-2">
              <div className="h-11 w-28 animate-pulse motion-reduce:animate-none bg-card" />
              <div className="h-11 w-32 animate-pulse motion-reduce:animate-none bg-card" />
            </div>
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="grid items-start gap-5 xl:grid-cols-2">
              <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
                <div className="h-5 w-2/5 bg-muted" />
                <div className="mt-4 h-4 w-3/5 bg-muted" />
                <div className="mt-6 h-20 w-full bg-muted" />
              </div>
              <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
                <div className="h-5 w-2/5 bg-muted" />
                <div className="mt-4 h-4 w-3/5 bg-muted" />
                <div className="mt-6 h-20 w-full bg-muted" />
              </div>
            </div>
            <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
              <div className="h-5 w-1/2 bg-muted" />
              <div className="mt-4 space-y-3">
                <div className="h-10 w-full bg-muted" />
                <div className="h-10 w-full bg-muted" />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
