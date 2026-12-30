'use client';

import { useRouter } from 'next/navigation';

import { fieldStyles } from '@/components/ui/controlStyles';
import { buildPreferenceCookie, LAST_LEAGUE_ID_COOKIE } from '@/lib/uiPreferences';
import { cn } from '@/lib/utils';
import type { MemberLeagueOption } from '@/server/leagues/memberLeagueOptions';

export function LeagueToolSwitcher({
  path,
  leagues,
  selectedLeagueId,
}: {
  /** The page to open the chosen league on. It may carry a query, but no league. */
  path: string;
  leagues: Array<Pick<MemberLeagueOption, 'id' | 'name'>>;
  selectedLeagueId: string;
}) {
  const router = useRouter();

  return (
    <label className="block text-sm font-semibold text-foreground">
      League
      <select
        value={selectedLeagueId}
        onChange={(event) => {
          // The other tool pages and the header's league menu open on the same league next.
          document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, event.target.value);
          router.push(
            `${path}${path.includes('?') ? '&' : '?'}league=${encodeURIComponent(event.target.value)}`
          );
        }}
        className={cn(fieldStyles(), 'mt-1 block sm:w-64')}
      >
        {leagues.map((league) => (
          <option key={league.id} value={league.id}>
            {league.name}
          </option>
        ))}
      </select>
    </label>
  );
}
