'use client';

import { useState } from 'react';

import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

import { shownCategories } from './dashboardModel';
import { LeagueRow } from './LeagueRow';

/** Every league in one white list. The first live matchup opens with its categories showing. */
export function LeagueList({ leagues, now }: { leagues: ManagerHomeLeague[]; now: Date }) {
  const [openId, setOpenId] = useState<string | null>(
    () =>
      leagues.find(
        (league) => league.matchup?.status === 'live' && shownCategories(league).length > 0
      )?.leagueId ?? null
  );
  return (
    <ul className="divide-y divide-border border-border bg-card max-sm:border-b sm:border">
      {leagues.map((league) => (
        <li key={league.leagueId}>
          <LeagueRow
            league={league}
            now={now}
            open={openId === league.leagueId}
            onToggle={() =>
              setOpenId((current) => (current === league.leagueId ? null : league.leagueId))
            }
          />
        </li>
      ))}
    </ul>
  );
}
