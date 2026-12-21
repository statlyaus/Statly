'use client';

import { useId } from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldStyles,
  focusInset,
} from '@/components/ui/controlStyles';
import type { FantasyWeekRange } from '@/lib/basketball/fantasyWeeks';
import type { BasketballLeagueDetail } from '@/server/basketball/leagues/basketballLeagueDto';

import { basketballLeagueHref, formatWeekLabel } from '../shell/basketballFormat';
import { OpponentPicker } from './OpponentPicker';
import { OtherTeamsSection } from './OtherTeamsSection';
import { PasteImport } from './PasteImport';
import { PlayerSearchAdd } from './PlayerSearchAdd';
import { RosterChecklist } from './RosterChecklist';
import { TeamRosterList } from './TeamRosterList';
import { rosterHeadingId, useBasketballRosterCommands } from './useBasketballRosterCommands';

/**
 * The Roster page: this week's opponent, adding players by search or paste, and every team's
 * players with move, injured-list, held-since and remove controls. One change runs at a time; the
 * page shows what the server saved (each command returns the league read back after commit).
 */
export function BasketballRosterManager({
  initialLeague,
  week,
}: {
  initialLeague: BasketballLeagueDetail;
  week: FantasyWeekRange;
}): React.JSX.Element {
  const targetId = useId();
  const {
    league,
    busy,
    disabled,
    notice,
    error,
    target,
    setTarget,
    targetLabel,
    opponentTeamId,
    groups,
    destinations,
    addTargets,
    actions,
    checklist,
    rosteredOn,
    addFromSearch,
    addPlayers,
    clearTaken,
    saveOpponent,
  } = useBasketballRosterCommands(initialLeague, week);

  return (
    <div className="flex flex-col gap-6">
      <RosterChecklist steps={checklist} />
      <div aria-live="polite" className="empty:hidden">
        {notice ? (
          <div
            className={alertStyles({
              tone: 'success',
              className: 'flex min-h-11 items-center justify-between gap-3 px-3 py-1.5',
            })}
          >
            <p className="text-sm font-medium text-foreground">{notice.message}</p>
            {notice.undo ? (
              <button
                type="button"
                onClick={notice.undo.run}
                disabled={disabled}
                aria-label={notice.undo.label}
                className={buttonStyles({ variant: 'outline', size: 'sm', className: 'shrink-0' })}
              >
                Undo
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? (
        <p
          role="alert"
          className={alertStyles({ tone: 'error', className: 'px-3 py-2 text-sm font-medium' })}
        >
          {error}
        </p>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <section
          id="opponent"
          aria-labelledby="bb-opponent-title"
          className="scroll-mt-24 border border-border bg-card p-4"
        >
          <h2
            id="bb-opponent-title"
            className="mb-3 font-display text-lg font-bold text-foreground"
          >
            This week&apos;s opponent
          </h2>
          <OpponentPicker
            key={opponentTeamId ?? 'none'}
            weekLabel={formatWeekLabel(week)}
            opponentTeamId={opponentTeamId}
            teams={league.teams.filter((team) => !team.isMine)}
            settingsHref={basketballLeagueHref(league.id, 'settings')}
            disabled={disabled}
            onSave={saveOpponent}
          />
        </section>

        <section
          id="add-players"
          aria-labelledby="bb-add-title"
          className="scroll-mt-24 border border-border bg-card p-4"
        >
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <h2 id="bb-add-title" className="font-display text-lg font-bold text-foreground">
              Add players
            </h2>
            <div className="flex items-center gap-2">
              <label
                htmlFor={targetId}
                className="whitespace-nowrap text-sm font-semibold text-foreground"
              >
                Add to
              </label>
              <select
                id={targetId}
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                className={fieldStyles({ size: 'sm', className: 'w-48 pr-7' })}
              >
                {addTargets.map((destination) => (
                  <option key={destination.value} value={destination.value}>
                    {destination.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <PlayerSearchAdd
            targetLabel={targetLabel}
            rosteredOn={rosteredOn}
            disabled={disabled}
            onAdd={addFromSearch}
          />
          <details className="group mt-2 border border-border">
            <summary
              className={`flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-foreground ${focusInset}`}
            >
              Paste a roster instead
            </summary>
            <div className="border-t border-border p-3">
              <PasteImport
                leagueId={league.id}
                targetTeamId={target}
                targetLabel={targetLabel}
                disabled={disabled}
                onConfirm={addPlayers(target)}
              />
            </div>
          </details>
        </section>
      </div>

      {groups.map((group) =>
        group.teamId === null ? (
          <OtherTeamsSection
            key={group.key}
            leagueId={league.id}
            headingId={rosterHeadingId(group.key)}
            spots={group.spots}
            destinations={destinations}
            busyPlayerId={busy?.playerId ?? null}
            disabled={disabled}
            actions={actions}
            onPasteConfirm={addPlayers(null)}
            onClear={clearTaken}
          />
        ) : (
          <section
            key={group.key}
            aria-labelledby={rosterHeadingId(group.key)}
            className="flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2
                id={rosterHeadingId(group.key)}
                tabIndex={-1}
                className="font-display text-lg font-bold text-foreground outline-none"
              >
                {group.name}
              </h2>
              {group.tag ? (
                <span
                  className={badgeStyles({
                    tone: group.tag === 'Your team' ? 'brand' : 'neutral',
                    size: 'xs',
                  })}
                >
                  {group.tag}
                </span>
              ) : null}
              <span className="text-sm tabular-nums text-muted-foreground">
                {group.spots.length} {group.spots.length === 1 ? 'player' : 'players'}
              </span>
            </div>
            {group.spots.length === 0 ? (
              <p className="border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
                No players yet. Choose &ldquo;{group.name}&rdquo; under Add to, then search or
                paste.
              </p>
            ) : (
              <TeamRosterList
                label={group.name}
                spots={group.spots}
                destinations={destinations}
                busyPlayerId={busy?.playerId ?? null}
                disabled={disabled}
                actions={actions}
              />
            )}
          </section>
        )
      )}
    </div>
  );
}
