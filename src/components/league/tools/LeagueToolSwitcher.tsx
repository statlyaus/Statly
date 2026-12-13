'use client';

import { useRouter } from 'next/navigation';

import { fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { MemberLeagueOption } from '@/server/leagues/memberLeagueOptions';

export function LeagueToolSwitcher({
  path,
  leagues,
  selectedLeagueId,
}: {
  path: string;
  leagues: MemberLeagueOption[];
  selectedLeagueId: string;
}) {
  const router = useRouter();

  return (
    <label className="block text-sm font-semibold text-foreground">
      League
      <select
        value={selectedLeagueId}
        onChange={(event) =>
          router.push(`${path}?league=${encodeURIComponent(event.target.value)}`)
        }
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
