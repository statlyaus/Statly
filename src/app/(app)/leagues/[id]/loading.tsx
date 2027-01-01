import { LEAGUE_PAGE_WIDTH } from '@/components/league/LeagueHeader';

/** The league page's band, tabs and first cards, at the heights they arrive at. */
export default function LeagueLoading() {
  return (
    <div role="status" aria-busy="true" className="min-h-screen bg-muted">
      <div className="ground-cobalt">
        <p
          className={`${LEAGUE_PAGE_WIDTH} min-h-64 py-5 text-sm font-semibold md:min-h-72 md:py-9`}
        >
          Loading league…
        </p>
      </div>
      <div className="h-12 border-b border-border bg-card max-md:hidden" />
      <div
        className={`${LEAGUE_PAGE_WIDTH} grid animate-pulse gap-6 py-4 motion-reduce:animate-none md:py-7 xl:grid-cols-[minmax(0,1fr)_19.5rem]`}
      >
        <div className="h-96 rounded-cut-float border border-border bg-card" />
        <div className="h-64 rounded-cut-float border border-border bg-card" />
      </div>
    </div>
  );
}
