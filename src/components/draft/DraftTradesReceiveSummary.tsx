import type { ReactNode } from 'react';

import { formatReceiveSummary, type ClubReceiveSummary } from './draftTradesExplorerHelpers';

/** One line per club naming what it received, or a short note when the split is unknown. */
export function renderReceiveSummary(
  summary: ClubReceiveSummary[] | undefined,
  keyPrefix: string
): ReactNode {
  if (summary === undefined) {
    return <p className="text-xs text-muted-foreground">Open details to load receive split</p>;
  }
  if (summary.length === 0) {
    return <p className="text-xs text-muted-foreground">No received assets recorded</p>;
  }
  return summary.map((entry) => (
    <p key={`${keyPrefix}-${entry.clubName}`} className="text-xs leading-snug text-foreground/85">
      <span className="font-semibold">{entry.clubName}</span>
      <span>{` receives ${formatReceiveSummary(entry)}`}</span>
    </p>
  ));
}
