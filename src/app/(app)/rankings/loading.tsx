export default function RankingsLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div
        role="status"
        aria-busy="true"
        className="animate-pulse motion-reduce:animate-none space-y-4"
      >
        <span className="sr-only">Loading rankings</span>
        <div className="h-8 bg-muted w-1/4"></div>
        <div className="h-16 bg-muted"></div>
        <div className="space-y-2">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="h-16 bg-muted"></div>
          ))}
        </div>
      </div>
    </div>
  );
}
