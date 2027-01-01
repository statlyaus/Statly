import Link from 'next/link';

import { ClubGuernsey } from '@/components/aflFixture/ClubGuernsey';
import { focusInset } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import type { RankingsWorkbenchRow } from './rankingsWorkbenchModel';

/**
 * The first three players for the position and stat in view, in their clubs' drawn guernseys. Their
 * numbers are left to the table below, where a heading says what each one is.
 */
export function RankingsLeaders({
  title,
  leaders,
}: {
  title: string;
  leaders: readonly RankingsWorkbenchRow[];
}): React.JSX.Element {
  return (
    <section aria-label={title} className="print:hidden">
      <p className="mb-3 text-sm font-semibold text-muted-foreground">{title}</p>
      <ol className="grid grid-cols-3 gap-x-3 md:gap-x-6">
        {leaders.map(({ player }) => (
          <li key={player.playerId}>
            <Link
              href={`/players/${encodeURIComponent(player.playerId)}`}
              className={cn(
                'group flex gap-x-4 max-md:flex-col max-md:gap-y-2 md:items-center',
                focusInset
              )}
            >
              {/* The pale edge keeps navy and black clubs clear of the cobalt. */}
              <ClubGuernsey
                club={player.team}
                className="w-20 [filter:drop-shadow(0_0_1px_var(--foreground))] md:w-28"
              />
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-tight underline-offset-4 group-hover:underline md:text-xl">
                  {player.playerName}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground md:text-sm">
                  {getTeamAbbreviation(player.team)} {player.position}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
