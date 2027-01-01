import Link from 'next/link';

import { ClubGuernsey } from '@/components/aflFixture/ClubGuernsey';
import { focusInset } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import type { RankingsWorkbenchRow } from './rankingsWorkbenchModel';

/** The first three players for the position and stat in view, in their clubs' drawn guernseys. */
export function RankingsLeaders({
  title,
  leaders,
}: {
  title: string;
  leaders: readonly { row: RankingsWorkbenchRow; value: string }[];
}): React.JSX.Element {
  return (
    <section aria-label={title} className="print:hidden">
      <p className="mb-3 text-sm font-semibold text-muted-foreground">{title}</p>
      <ol className="grid grid-cols-3 gap-x-3 md:gap-x-6">
        {leaders.map(({ row: { player }, value }, index) => (
          <li key={player.playerId}>
            <Link
              href={`/players/${encodeURIComponent(player.playerId)}`}
              className={cn('group flex gap-x-3 max-md:flex-col max-md:gap-y-2', focusInset)}
            >
              <span className="flex items-start">
                <span className="w-7 text-4xl font-black leading-none tracking-[-0.05em] tabular-nums md:w-11 md:text-6xl">
                  {index + 1}
                </span>
                {/* The pale edge keeps navy and black clubs clear of the cobalt. */}
                <ClubGuernsey
                  club={player.team}
                  className="w-16 [filter:drop-shadow(0_0_1px_var(--foreground))] md:w-24"
                />
              </span>
              <span className="flex min-w-0 flex-col justify-end md:pb-1">
                <span className="text-sm font-bold leading-tight underline-offset-4 group-hover:underline md:text-lg">
                  {player.playerName}
                </span>
                <span className="text-xs text-muted-foreground md:text-sm">
                  {getTeamAbbreviation(player.team)} {player.position}
                </span>
                <span className="mt-1 text-2xl font-black leading-none tracking-[-0.05em] tabular-nums md:text-4xl">
                  {value}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
