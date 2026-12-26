export default function PlayersLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[var(--app-shell-max-width)] flex-col gap-4 px-4 py-6 max-md:py-4 sm:px-6 lg:px-8">
      <div role="status" aria-busy="true" className="space-y-4">
        <p className="text-sm text-muted-foreground">Loading players…</p>
        <div className="animate-pulse motion-reduce:animate-none space-y-4">
          <div className="h-8 w-40 bg-muted" />
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_150px_140px]">
            <div className="h-11 bg-muted" />
            <div className="h-11 bg-muted max-md:hidden" />
            <div className="h-11 bg-muted max-md:hidden" />
            <div className="h-11 bg-muted max-md:hidden" />
          </div>
          <div className="space-y-2">
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}
