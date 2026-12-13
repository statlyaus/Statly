export default function LeagueLoading() {
  return (
    <div className="mx-auto max-w-[var(--app-shell-max-width)] px-4 py-6 sm:px-6 lg:px-8">
      <div role="status" aria-busy="true" className="space-y-5">
        <p className="text-sm text-muted-foreground">Loading league…</p>
        <div className="animate-pulse motion-reduce:animate-none space-y-5">
          <div className="h-10 w-64 bg-muted" />
          <div className="flex gap-2">
            <div className="h-10 w-24 bg-muted" />
            <div className="h-10 w-24 bg-muted" />
            <div className="h-10 w-24 bg-muted" />
            <div className="h-10 w-24 bg-muted" />
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="h-64 bg-muted" />
            <div className="h-64 bg-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}
