export default function Loading() {
  return (
    <div className="mx-auto max-w-[var(--app-shell-max-width)] px-4 py-6 sm:px-6 lg:px-8">
      <div role="status" aria-busy="true" className="space-y-4">
        <p className="text-sm text-muted-foreground">Loading waivers…</p>
        <div className="animate-pulse motion-reduce:animate-none space-y-4">
          <div className="h-8 w-48 bg-muted" />
          <div className="h-24 bg-muted" />
          <div className="space-y-2">
            <div className="h-14 bg-muted" />
            <div className="h-14 bg-muted" />
            <div className="h-14 bg-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}
