'use client';

import { useEffect, useRef } from 'react';

import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import type { TeamInsights } from '@/server/leagues/teamInsights';

import { PlayerCard, RosterCard, StrengthsCard, type RailRow } from './FieldRail';
import { layoutField } from './fieldLayout';
import { LineupField } from './LineupField';
import { createTokenViews } from './lineupFieldTokens';
import { findAssignment } from './myTeamLineup';
import type { SquadPlayer } from './myTeamHelpers';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** The team on the ground, with the player in view and everyone off the ground beside it. */
export function MyTeamFieldView({
  team,
  insights,
}: {
  team: MyTeamPanelState;
  insights: TeamInsights | null;
}): React.JSX.Element {
  const {
    spots,
    assignments,
    squadById,
    bench,
    editable,
    selection,
    focusedPlayerId,
    isPlayerLocked,
    spotTargetFor,
    benchTargetFor,
    tapSpot,
    tapBench,
    spotAction,
    benchAction,
    dropAction,
    autosubTagByPlayerId,
    movingHint,
    statColumns,
    statsById,
    lineupHeadingRef,
  } = team;
  const layout = layoutField(spots);
  const playerAt = (spot: LineupFieldSpot): SquadPlayer | undefined => {
    const assignment = findAssignment(assignments, spot);
    return assignment ? squadById.get(assignment.playerId) : undefined;
  };

  const fillingSpot =
    selection?.kind === 'spot' && !selection.playerId ? selection.spot : undefined;
  // Someone is always in view, starting with the forwards, so the card never comes and goes.
  const onGround = layout.zones.flatMap((zone) => zone.places.map(({ spot }) => spot));
  const firstPlayer =
    [...onGround, ...spots].map(playerAt).find((player) => player !== undefined) ?? bench[0];
  const shown = fillingSpot
    ? undefined
    : ((focusedPlayerId ? squadById.get(focusedPlayerId) : undefined) ?? firstPlayer);
  const shownSpot = fillingSpot ?? spots.find((spot) => shown && playerAt(spot) === shown);
  const shownLocked = shown ? isPlayerLocked(shown.playerId) : false;

  const { spotView, benchView } = createTokenViews({
    assignments,
    squadById,
    editable,
    moving: selection !== null,
    focusedPlayerId: shown?.playerId ?? null,
    selectedSpotId: selection?.kind === 'spot' ? selection.spot.id : null,
    selectedBenchId: selection?.kind === 'bench' ? selection.playerId : null,
    isLocked: isPlayerLocked,
    spotTarget: spotTargetFor,
    benchTarget: benchTargetFor,
    onSpot: tapSpot,
    onBench: tapBench,
  });
  const spotRow = (spot: LineupFieldSpot): RailRow => {
    const player = playerAt(spot);
    return {
      view: spotView(spot),
      player,
      place: player?.position ?? spot.label,
      action: spotAction(spot, player, player ? isPlayerLocked(player.playerId) : false),
    };
  };
  const moving = selection !== null;

  // A row's button goes once its player is in view, because the card has it then. The keyboard carries
  // on from that player, never from the top of the page.
  const rootRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef({ selection, focusedPlayerId });
  useEffect(() => {
    const before = pressedRef.current;
    pressedRef.current = { selection, focusedPlayerId };
    const pressed = before.selection !== selection || before.focusedPlayerId !== focusedPlayerId;
    if (pressed && document.activeElement === document.body) {
      rootRef.current
        ?.querySelector<HTMLElement>('button[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
    }
  }, [selection, focusedPlayerId]);
  // Few players off the ground leave room beside it, many leave room under it, and in between the two
  // columns are level without the strengths.
  const offGround =
    layout.overflow.length + layout.utility.length + layout.interchange.length + bench.length;
  const strengthsPlace =
    offGround < 4 ? 'beside the ground' : offGround > 9 ? 'under the ground' : 'across the foot';
  const strengths = insights?.strengths ? (
    <StrengthsCard strengths={insights.strengths} wide={strengthsPlace === 'across the foot'} />
  ) : null;

  return (
    <div
      ref={rootRef}
      className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(24rem,1fr)] xl:items-stretch"
    >
      {/* The rows in the shorter column open up, so both end level. On a phone the player in view
          comes straight after the ground, and the strengths come last. */}
      <div className="contents min-w-0 xl:flex xl:flex-col xl:gap-4">
        <LineupField
          layout={layout}
          spotView={spotView}
          moving={moving}
          headingRef={lineupHeadingRef}
        />
        {strengthsPlace === 'under the ground' ? strengths : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {shown || fillingSpot ? (
          <PlayerCard
            player={shown}
            place={shownSpot?.label ?? 'Bench'}
            locked={shownLocked}
            action={
              <div className="flex items-center gap-1">
                {shownSpot
                  ? spotAction(shownSpot, shown, shownLocked)
                  : shown && benchAction(shown, shownLocked)}
                {shown && !shownSpot ? dropAction(shown, shownLocked) : null}
              </div>
            }
            note={shown ? autosubTagByPlayerId.get(shown.playerId)?.label : undefined}
            hint={movingHint}
            statColumns={statColumns}
            stats={shown ? statsById[shown.playerId]?.values : undefined}
          />
        ) : null}
        <RosterCard
          title="Also on the field"
          note="Scores"
          rows={layout.overflow.map(spotRow)}
          moving={moving}
        />
        <RosterCard
          title="Utility"
          note="Scores from any position"
          rows={layout.utility.map(spotRow)}
          moving={moving}
        />
        <RosterCard
          title="Interchange"
          note="Covers a late out"
          rows={layout.interchange.map(spotRow)}
          moving={moving}
        />
        <RosterCard
          title="Bench"
          note="Doesn’t score"
          empty="Every squad player is in this lineup."
          rows={bench.map((player) => ({
            view: benchView(player),
            player,
            place: player.position ?? 'Bench',
            action: benchAction(player, isPlayerLocked(player.playerId)),
          }))}
          moving={moving}
        />
        {strengthsPlace === 'beside the ground' ? strengths : null}
      </div>
      {strengthsPlace === 'across the foot' ? strengths : null}
    </div>
  );
}
