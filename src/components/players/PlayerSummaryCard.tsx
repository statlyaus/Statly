// src/components/players/PlayerSummaryCard.tsx
'use client';

import React from 'react';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { capitalizeWords } from '@/lib/utils';
import type { Player } from '@/types/players';
import { badgeStyles } from '@/components/ui/controlStyles';

type Props = {
  player: Player;
};

const PlayerSummaryCard: React.FC<Props> = ({ player }) => {
  const { name, team, position, injury, games } = player;
  const displayName = capitalizeWords(name) || 'Unknown player';
  const displayPosition = position ? String(position) : '-';

  return (
    <section className="overflow-hidden border border-border bg-card">
      <div className="ground-ink px-5 py-6 sm:px-7">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="flex min-w-0 gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Player profile
              </p>
              <h1 className="heading-page mt-2 break-words">{displayName}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {team && (
                  <span className={badgeStyles({ size: 'md', caps: false })}>
                    <ClubSquare club={team} />
                  </span>
                )}
                {position && (
                  <span className={badgeStyles({ size: 'md', caps: false })}>{position}</span>
                )}
                {injury && (
                  <span className={badgeStyles({ tone: 'warning', size: 'md', caps: false })}>
                    Injured
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-3 sm:min-w-56">
            <div className="border border-border p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Games
              </div>
              <div className="mt-1 text-2xl font-bold leading-tight tabular-nums">
                {games ?? '-'}
              </div>
            </div>
            <div className="border border-border p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Position
              </div>
              <div className="mt-1 text-2xl font-bold leading-tight">{displayPosition}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PlayerSummaryCard;
