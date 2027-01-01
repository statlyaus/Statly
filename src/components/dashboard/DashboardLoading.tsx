import { LeaguesBand, pageEdge } from './LeaguesBand';

/** The leagues' places, as tall as the rows that replace them. */
export function LeagueListSkeleton() {
  return (
    <div className="divide-y divide-border border-border bg-card max-sm:border-b sm:border">
      {['first', 'second', 'third'].map((place) => (
        <div key={place} className="h-56 px-4 py-7 md:px-6 lg:h-[8.5rem]">
          <div className="size-full animate-pulse bg-muted motion-reduce:animate-none" />
        </div>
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
      <main role="main" aria-busy="true">
        <LeaguesBand />
        <div role="status" className={`${pageEdge} pb-12 max-sm:px-0 sm:pt-6`}>
          <span className="sr-only">Loading your leagues</span>
          <LeagueListSkeleton />
        </div>
      </main>
    </div>
  );
}
