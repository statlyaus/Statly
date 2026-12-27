'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { SearchField } from '@/components/ui/SearchField';
import { useDebounce } from '@/hooks/useDebounce';
import { fetchApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { LeaguePlayerRow } from '@/server/players/leaguePlayers';
import type { RosterCorrectionOptions } from '@/server/rosters/rosterCorrection';

/** The choice that takes a player off their team. */
const WAIVERS = 'waivers';
const RESULTS = 6;

function whereabouts(player: LeaguePlayerRow): string {
  if (player.status.kind === 'owned') return player.status.teamName;
  if (player.status.kind === 'yours') return 'Your team';
  return player.status.kind === 'waivers' ? 'On waivers' : 'Free agent';
}

function whatChanges(name: string, from: string | null, to: string | null): string {
  return [
    from
      ? `${name} leaves ${from}${to ? ` for ${to}` : ' and goes on waivers'}, and comes out of any lineup that has not locked.`
      : `${name} joins ${to}, ahead of any waiver claim.`,
    from ? 'Trade offers for this player end. Points already scored stay.' : null,
    to ? 'Their new coach still has to put them in a lineup.' : null,
    'League activity shows the move and your reason.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** A commissioner moves one player on, off or between teams to put right a mistake. */
export function RosterCorrectionPanel({ leagueId }: { leagueId: string }): React.JSX.Element {
  const { confirm, dialog } = useConfirmDialog();
  const [options, setOptions] = useState<RosterCorrectionOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState('');
  const term = useDebounce(search.trim(), 250);
  const [found, setFound] = useState<{ term: string; players: LeaguePlayerRow[] | null }>();
  const [player, setPlayer] = useState<LeaguePlayerRow | null>(null);
  const [destination, setDestination] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let current = true;
    fetchApi(`leagues/${leagueId}/roster/correction`)
      .then((answer) => {
        if (!current) return;
        setOptions(answer.data);
        setLoadFailed(false);
      })
      .catch(() => current && setLoadFailed(true));
    return () => {
      current = false;
    };
  }, [leagueId, version]);

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    fetchApi(
      `leagues/${leagueId}/player-pool?search=${encodeURIComponent(term)}&limit=${RESULTS}&sort=name`
    )
      .then((answer) => current && setFound({ term, players: answer.data.players }))
      .catch(() => current && setFound({ term, players: null }));
    return () => {
      current = false;
    };
  }, [leagueId, term]);

  // Choosing a player swaps the search for the form, so the focus goes with it.
  const destinationRef = useRef<HTMLSelectElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (player ? destinationRef : searchRef).current?.focus();
  }, [player]);

  const from = player?.status.kind === 'owned' ? player.status : null;
  const results = term.length >= 2 && found?.term === term ? found : null;

  const choose = (next: LeaguePlayerRow | null) => {
    moveFocus.current = true;
    setPlayer(next);
    setFound(undefined);
    setDestination('');
    setSearch('');
    setFeedback(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!player || !options) return;
    const to = options.teams.find(({ memberId }) => memberId === destination) ?? null;
    const sure = await confirm({
      title: to ? `Move ${player.name} to ${to.teamName}?` : `Take ${player.name} off the team?`,
      description: whatChanges(player.name, from?.teamName ?? null, to?.teamName ?? null),
      confirmLabel: to ? 'Move player' : 'Take off team',
      tone: from ? 'danger' : 'default',
    });
    if (!sure) return;
    setSaving(true);
    setFeedback(null);
    try {
      await fetchApi(`leagues/${leagueId}/roster/correction`, {
        method: 'POST',
        body: JSON.stringify({
          playerId: player.id,
          fromMemberId: from?.memberId ?? null,
          toMemberId: to?.memberId ?? null,
          reason,
        }),
      });
      choose(null);
      setReason('');
      setFeedback({
        ok: true,
        text: `${player.name} is now ${to ? `on ${to.teamName}` : 'on waivers'}.`,
      });
      setVersion((count) => count + 1);
    } catch (error) {
      // Only a refusal with a reason proves that nothing was saved.
      const { status, message } = error as { status?: number; message?: string };
      const refused = status !== undefined && (status < 500 || status === 503);
      setFeedback({
        ok: false,
        text: refused
          ? `Nothing was moved. ${message}`
          : `We could not tell if ${player.name} moved. Search for them again to check.`,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="fix-roster-title"
      className="border border-border bg-card p-5 max-md:p-4"
    >
      <h3 id="fix-roster-title" className="heading-card text-foreground">
        Fix a roster
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Move a player on, off or between teams after a mistake. Another commissioner has to fix your
        own team.
      </p>
      <p role="status" className="mt-3 text-sm font-medium text-foreground empty:sr-only">
        {feedback?.ok ? feedback.text : null}
      </p>
      <p role="alert" className="mt-3 text-sm font-medium text-destructive-text empty:sr-only">
        {feedback && !feedback.ok ? feedback.text : null}
      </p>

      {loadFailed && !options ? (
        <div className="mt-4 text-sm text-muted-foreground">
          <p>The teams did not load.</p>
          <button
            type="button"
            onClick={() => setVersion((count) => count + 1)}
            className={cn(buttonStyles(), 'mt-2')}
          >
            Try again
          </button>
        </div>
      ) : !options ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading teams.</p>
      ) : options.closedReason ? (
        <p className="mt-4 text-sm text-muted-foreground">{options.closedReason}</p>
      ) : player ? (
        <form
          onSubmit={(event) => void submit(event)}
          className="mt-4 flex flex-col gap-4 md:max-w-xl"
        >
          <div className="flex items-center justify-between gap-3 border border-border p-3">
            <p className="min-w-0 text-sm text-muted-foreground">
              <span className="block font-semibold text-foreground">{player.name}</span>
              {whereabouts(player)}
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => choose(null)}
              className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 shrink-0')}
            >
              Change player
            </button>
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Move to
            <select
              ref={destinationRef}
              required
              value={destination}
              disabled={saving}
              onChange={(event) => setDestination(event.target.value)}
              className={fieldStyles()}
            >
              <option value="">Choose a team</option>
              {from ? <option value={WAIVERS}>Waivers, off the team</option> : null}
              {options.teams
                .filter(({ memberId }) => memberId !== from?.memberId)
                .map(({ memberId, teamName, count }) => (
                  <option key={memberId} value={memberId} disabled={count >= options.capacity}>
                    {teamName} ({count >= options.capacity ? 'full, ' : ''}
                    {count} of {options.capacity})
                  </option>
                ))}
            </select>
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Reason
            <textarea
              required
              rows={2}
              maxLength={500}
              value={reason}
              disabled={saving}
              onChange={(event) => setReason(event.target.value)}
              className={cn(fieldStyles(), 'h-auto py-2')}
            />
          </label>
          <button
            type="submit"
            disabled={saving || !destination || !reason.trim()}
            className={cn(buttonStyles(), 'self-start')}
          >
            {saving ? 'Moving…' : 'Move player'}
          </button>
        </form>
      ) : (
        <div className="mt-4 md:max-w-xl">
          <label htmlFor="fix-roster-player" className="text-sm font-medium text-foreground">
            Player
          </label>
          <SearchField
            ref={searchRef}
            id="fix-roster-player"
            wrapperClassName="mt-2"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoComplete="off"
          />
          <div aria-live="polite">
            {results?.players === null ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Players did not load. Change the name to search again.
              </p>
            ) : results?.players?.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No player matches that name.</p>
            ) : results?.players ? (
              <ul className="mt-3 divide-y divide-border border border-border">
                {results.players.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      disabled={row.status.kind === 'yours'}
                      onClick={() => choose(row)}
                      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-60"
                    >
                      <span className="font-semibold text-foreground">{row.name}</span>
                      <span className="text-right text-muted-foreground">{whereabouts(row)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      )}
      {dialog}
    </section>
  );
}
