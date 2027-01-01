export default function RankingsLoading() {
  return (
    <div role="status" aria-busy="true" className="min-h-screen bg-muted">
      <span className="sr-only">Loading rankings</span>
      <div className="ground-cobalt h-80 xl:h-60" />
      <div className="mx-auto w-full max-w-7xl py-6 max-md:py-0 sm:px-6 lg:px-8">
        <div className="animate-pulse border-border bg-card motion-reduce:animate-none md:border">
          <div className="h-28 border-b border-border" />
          {[...Array(10)].map((_, i) => (
            <div key={i} className="h-[88px] border-b border-border md:h-[54px]" />
          ))}
        </div>
      </div>
    </div>
  );
}
