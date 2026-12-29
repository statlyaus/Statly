import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import { alertStyles, badgeStyles, buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { TeamCategoryProfile } from '@/server/leagues/teamCategoryProfile';
import { formatCategoryValue } from '@/types/fantasyCategories';

/** Where the viewer's team wins and loses categories, per round, against the rest of the league. */
export function TeamCategoryProfileTable({
  leagueId,
  profile,
}: {
  leagueId: string;
  profile: TeamCategoryProfile;
}) {
  const rosterHref = `/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(profile.memberId)}`;

  if (profile.categories.length === 0) {
    return (
      <EmptyState
        title={profile.teamName}
        headingLevel={2}
        message="Your category profile appears after your first completed round."
        action={
          <Link href={rosterHref} className={buttonStyles()}>
            View your roster
          </Link>
        }
        className="border border-border bg-background"
      />
    );
  }

  const ranked = [...profile.categories].sort((a, b) => a.rank - b.rank);
  const strongest = ranked[0];
  const weakest = ranked[ranked.length - 1];
  const rankSummary =
    strongest.rank === weakest.rank
      ? `Ranked ${ordinal(strongest.rank)} of ${profile.teamCount} in every category.`
      : `Strongest: ${strongest.label} (${ordinal(strongest.rank)}). Weakest: ${weakest.label} (${ordinal(weakest.rank)}).`;

  return (
    <section aria-labelledby="team-profile-heading" className="border border-border bg-background">
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="team-profile-heading" className="heading-card text-foreground">
              {profile.teamName}
            </h2>
            {profile.provisional ? (
              <span className={badgeStyles({ tone: 'brand' })}>Provisional</span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {profile.provisional ? (
              <>Prior-season squad averages. {rankSummary}</>
            ) : (
              <>
                Per-round averages over {profile.roundsPlayed} completed{' '}
                {profile.roundsPlayed === 1 ? 'round' : 'rounds'}. {rankSummary}
              </>
            )}
          </p>
        </div>
        <Link
          href={rosterHref}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-md border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View your roster
        </Link>
      </div>
      {profile.provisional ? (
        <p
          className={cn(
            alertStyles({ tone: 'info' }),
            'border-b border-border px-4 py-2.5 text-sm'
          )}
        >
          Provisional preseason ranks based on drafted squads&apos; prior-season averages. Replaces
          automatically after Round 1.
        </p>
      ) : null}
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label={`${profile.teamName} category averages table`}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <table className={tableStyles.table}>
          <caption className="sr-only">
            {profile.teamName} category averages and league rank
          </caption>
          <thead>
            <tr className={tableStyles.headRow}>
              <th scope="col" className={tableStyles.th}>
                Category
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                You
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                League avg
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                Rank
              </th>
            </tr>
          </thead>
          <tbody>
            {profile.categories.map((category) => (
              <tr key={category.key} className={tableStyles.row}>
                <th scope="row" className={cn(tableStyles.td, 'font-semibold text-foreground')}>
                  {category.label}
                  {category.lowWins ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      Lower wins
                    </span>
                  ) : null}
                </th>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'font-semibold text-foreground'
                  )}
                >
                  {formatCategoryValue(category.average, category.key)}
                </td>
                <td className={cn(tableStyles.td, tableStyles.number, 'text-muted-foreground')}>
                  {formatCategoryValue(category.leagueAverage, category.key)}
                </td>
                <td className={cn(tableStyles.td, tableStyles.number, 'text-foreground')}>
                  {ordinal(category.rank)}
                  <span className="text-muted-foreground"> of {profile.teamCount}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
