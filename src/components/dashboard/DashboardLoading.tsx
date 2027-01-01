/** The league cards' places, as tall as the cards that replace them. */
export function LeagueCardsSkeleton() {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {['first', 'second', 'third'].map((place) => (
        <div
          key={place}
          className="h-72 animate-pulse rounded-cut bg-card motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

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
          <LeagueCardsSkeleton />
        </div>
      </main>
    </div>
  );
}
