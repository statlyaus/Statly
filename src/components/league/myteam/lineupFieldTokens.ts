import type { LineupFieldSpot, LineupAssignment } from '../matchups/lineupBuilderTypes';
import { findAssignment, positionSuitsSlot, type MyTeamSquadPlayer } from './myTeamLineup';

export interface FieldPlayer extends MyTeamSquadPlayer {
  bye?: boolean;
  /** A Test listing does not block selection: the label still shows, but only as a warning. */
  injury: { label: string; blocksSelection: boolean } | null;
  departed?: boolean;
}

function injuryState(
  player: FieldPlayer | undefined
): { text: string; tone: 'bad' | 'warn' } | null {
  if (!player?.injury) return null;
  const { label, blocksSelection } = player.injury;
  return blocksSelection
    ? { text: `injured (${label})`, tone: 'bad' }
    : { text: `listed (${label})`, tone: 'warn' };
}

export type FieldTarget = 'here' | 'swap' | null;

export interface TokenView {
  key: string;
  label: string;
  player: FieldPlayer | undefined;
  /** Shown in an empty spot. */
  slot: string;
  locked: boolean;
  target: FieldTarget;
  selected: boolean;
  flagged: 'bad' | 'warn' | null;
  disabled: boolean;
  onClick: () => void;
}

/** What the token builders read from the field's props. */
export interface TokenViewSource {
  assignments: readonly LineupAssignment[];
  squadById: ReadonlyMap<string, FieldPlayer>;
  editable: boolean;
  selectedSpotId: string | null;
  selectedBenchId: string | null;
  isLocked: (playerId: string) => boolean;
  spotTarget: (spot: LineupFieldSpot) => FieldTarget;
  benchTarget: (player: FieldPlayer) => FieldTarget;
  onSpot: (spot: LineupFieldSpot) => void;
  onBench: (player: FieldPlayer) => void;
}

/** Builds each spot's and bench player's token: its label, state flags and tap handler. */
export function createTokenViews(props: TokenViewSource) {
  const { assignments, squadById, editable } = props;

  function spotView(spot: LineupFieldSpot): TokenView {
    const assignment = findAssignment(assignments, spot);
    const player = assignment ? squadById.get(assignment.playerId) : undefined;
    const locked = player ? props.isLocked(player.playerId) : false;
    const target = props.spotTarget(spot);
    const selected = spot.id === props.selectedSpotId;
    const outOfPosition = player ? !positionSuitsSlot(player.position, spot.slot) : false;
    const injury = injuryState(player);
    const state = [
      locked ? 'locked' : null,
      player?.departed ? 'left your squad' : null,
      player?.bye ? 'bye' : null,
      injury?.text,
      outOfPosition ? 'out of position' : null,
      target === 'swap' ? `select to swap with ${player?.name ?? 'this player'}` : null,
      target === 'here' ? 'select to move here' : null,
      selected ? 'selected' : null,
    ].filter(Boolean);
    return {
      key: spot.id,
      label: `${spot.label}: ${player?.name ?? 'empty'}${state.length ? `, ${state.join(', ')}` : ''}`,
      player,
      slot: spot.slot === 'INTERCHANGE' ? 'INT' : spot.slot,
      locked,
      target,
      selected,
      flagged:
        injury?.tone === 'bad' || outOfPosition ? 'bad' : player?.bye || injury ? 'warn' : null,
      disabled: !editable || (locked && !target),
      onClick: () => props.onSpot(spot),
    };
  }

  function benchView(player: FieldPlayer): TokenView {
    const locked = props.isLocked(player.playerId);
    const target = props.benchTarget(player);
    const selected = player.playerId === props.selectedBenchId;
    const injury = injuryState(player);
    const state = [
      locked ? 'locked' : null,
      player.bye ? 'bye' : null,
      injury?.text,
      target ? 'select to put in the lineup' : null,
      selected ? 'selected' : null,
    ].filter(Boolean);
    return {
      key: player.playerId,
      label: `Bench: ${player.name}${state.length ? `, ${state.join(', ')}` : ''}`,
      player,
      slot: 'BN',
      locked,
      target,
      selected,
      flagged: injury?.tone === 'bad' ? 'bad' : player.bye || injury ? 'warn' : null,
      disabled: !editable || (locked && !target),
      onClick: () => props.onBench(player),
    };
  }

  return { spotView, benchView };
}
