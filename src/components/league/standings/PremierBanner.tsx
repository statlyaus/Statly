import { Trophy } from 'lucide-react';

/** The team that won a season, with an optional line on how. */
export function PremierBanner({
  teamName,
  note,
  role,
}: {
  teamName: string;
  note?: string;
  /** `status` where the result can arrive while the page is open. */
  role?: 'status';
}): React.JSX.Element {
  return (
    <div
      role={role}
      className="flex items-center gap-3 border-2 border-product-ring bg-card px-4 py-3 text-foreground"
    >
      <Trophy className="size-6 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          League Premier
        </p>
        <p className="break-words font-display text-xl font-bold text-foreground">{teamName}</p>
        {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      </div>
    </div>
  );
}
