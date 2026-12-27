import { formatLeagueTime } from '@/lib/leagueTime';
import type { LeaguePlayerStatLineDto } from '@/types/leaguePlayerStats';

import { formatStat } from '~/players/playersModel';
import type { StatColumn } from '~/players/playersTypes';

import type {
  Trade,
  TradeAction,
  TradeOffer,
  TradePlayer,
  TradesSnapshot,
  TradeStatus,
} from './tradesTypes';

export const STATUS_NAMES: Record<TradeStatus | 'COUNTERED', string> = {
  PENDING: 'Open',
  ACCEPTED_PENDING_REVIEW: 'In review',
  COMPLETED: 'Completed',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
  COMMISSIONER_REJECTED: 'Rejected',
  VETOED: 'Vetoed',
  EXPIRED: 'Expired',
  FAILED: 'Closed',
  COUNTERED: 'Countered',
};

export const teamNameIn = (trade: Trade, memberId: string): string =>
  [trade.memberOne, trade.memberTwo].find((team) => team.memberId === memberId)?.teamName ??
  'Another team';

export const isParty = (trade: Trade, viewerId: string): boolean =>
  trade.memberOne.memberId === viewerId || trade.memberTwo.memberId === viewerId;

/** The other team, for a coach in the trade. For anyone else, the team that did not offer. */
export function otherTeam(trade: Trade, viewerId: string) {
  const mine = isParty(trade, viewerId) ? viewerId : trade.currentOffer.proposerMemberId;
  return trade.memberOne.memberId === mine ? trade.memberTwo : trade.memberOne;
}

export interface TradeSide {
  heading: string;
  players: TradePlayer[];
}

/** What you get first, then what you give. For anyone else, what each team gives. */
export function tradeSides(trade: Trade, offer: TradeOffer, viewerId: string): TradeSide[] {
  const from = (memberId: string) =>
    offer.players.filter((player) => player.fromMemberId === memberId);
  if (isParty(trade, viewerId)) {
    return [
      { heading: 'You get', players: from(otherTeam(trade, viewerId).memberId) },
      { heading: 'You give', players: from(viewerId) },
    ];
  }
  return [offer.proposerMemberId, offer.recipientMemberId].map((memberId) => ({
    heading: `${teamNameIn(trade, memberId)} gives`,
    players: from(memberId),
  }));
}

/** "You get Hugo Hatherley. You give Will Stone and Sam Reid." */
export function sidesLine(sides: readonly TradeSide[]): string {
  return sides
    .map(({ heading, players }) => `${heading} ${joinNames(players.map((player) => player.name))}.`)
    .join(' ');
}

/** Hermes has no Intl.ListFormat. */
export function joinNames(names: readonly string[]): string {
  if (names.length === 0) return 'nobody';
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export function tradeTitle(trade: Trade, viewerId: string): string {
  if (!isParty(trade, viewerId)) {
    return `${trade.memberOne.teamName} and ${trade.memberTwo.teamName}`;
  }
  const { teamName } = otherTeam(trade, viewerId);
  return trade.currentOffer.proposerMemberId === viewerId
    ? `Offer to ${teamName}`
    : `Offer from ${teamName}`;
}

/** Where the trade is up to and by when, in the league's time. */
export function tradeState(trade: Trade, viewerId: string, timeZone: string): string {
  const offer = trade.currentOffer;
  const at = (value: string) => formatLeagueTime(value, timeZone);
  switch (trade.status) {
    case 'PENDING': {
      const waitingOn =
        offer.recipientMemberId === viewerId ? 'you' : teamNameIn(trade, offer.recipientMemberId);
      return `Waiting on ${waitingOn}. Expires ${at(offer.expiresAt)}.`;
    }
    case 'ACCEPTED_PENDING_REVIEW': {
      const by = offer.reviewEndsAt ? ` until ${at(offer.reviewEndsAt)}` : '';
      return offer.reviewMode === 'veto'
        ? `Accepted. The league can veto it${by}. ${offer.vetoCount} of ${offer.vetoThreshold} vetoes so far.`
        : `Accepted. The commissioner can approve or reject it${by}.`;
    }
    default: {
      const when = trade.resolvedAt ?? trade.updatedAt;
      const word =
        trade.status === 'FAILED' ? 'Closed: it could not go through' : STATUS_NAMES[trade.status];
      return `${word}, ${at(when)}.`;
    }
  }
}

export function heldLine(trade: Trade): string | null {
  if (trade.heldReason === 'BITE_PENDING') {
    return 'On hold: the Bloodsucker has a bite waiting on a team in this trade. It can go ahead once the bite is done.';
  }
  if (trade.heldReason === 'BLOODSUCKER_RESULT_PENDING') {
    return 'On hold: a team in this trade has just played the Bloodsucker and the result is not final. It can go ahead once it is, or once the bite is done if the Bloodsucker won.';
  }
  return null;
}

/**
 * What the server says it did. An offer can expire or fall over as it is answered, so the words come
 * from the status that came back, never from the button that was pressed.
 */
export function tradeOutcome(action: TradeAction | 'propose', status: string): string {
  switch (status) {
    case 'OPEN':
      return action === 'counter' ? 'Counter offer sent.' : 'Offer sent.';
    case 'COMPLETED':
      return action === 'approve'
        ? 'Trade approved. The players have swapped.'
        : 'Trade accepted. The players have swapped.';
    case 'PENDING_ADMIN_REVIEW':
      return 'Accepted. Waiting for the commissioner.';
    case 'PENDING_VETO_REVIEW':
      return action === 'veto'
        ? 'Veto recorded.'
        : 'Accepted. The league can veto it until the review ends.';
    case 'DECLINED':
      return 'Trade declined.';
    case 'WITHDRAWN':
      return 'Trade withdrawn.';
    case 'REJECTED':
      return 'Trade rejected.';
    case 'VETOED':
      return action === 'veto' ? 'Veto recorded. The trade is off.' : 'The trade was vetoed.';
    case 'EXPIRED':
      return 'This offer had expired, so it was closed.';
    case 'INVALIDATED':
      return 'This trade can no longer go through, so it was closed.';
    default:
      return 'Saved.';
  }
}

/** Who you give and get in an offer being put together. */
export interface Draft {
  sending: string[];
  receiving: string[];
}

export const toggle = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id];

/** A counter starts from the offer on the table, seen from your side. */
export function counterDraft(trade: Trade, viewerId: string): Draft {
  const { players } = trade.currentOffer;
  return {
    sending: players.filter((player) => player.fromMemberId === viewerId).map(({ id }) => id),
    receiving: players.filter((player) => player.fromMemberId !== viewerId).map(({ id }) => id),
  };
}

/** Starts an offer around one player, whichever of the two teams has them. */
export function draftAround(
  playerId: string | undefined,
  league: Pick<TradesSnapshot, 'teams'>,
  rivalId: string | null
): Draft {
  const has = (match: (team: TradesSnapshot['teams'][number]) => boolean) =>
    league.teams.some(
      (team) => match(team) && team.players.some((player) => player.id === playerId)
    );
  return {
    sending: playerId && has((team) => team.isViewer) ? [playerId] : [],
    receiving: playerId && has((team) => team.memberId === rivalId) ? [playerId] : [],
  };
}

/** Drops anyone who has since left either team. */
export function stillThere(ids: readonly string[], players: readonly TradePlayer[]): string[] {
  const here = new Set(players.map((player) => player.id));
  return ids.filter((id) => here.has(id));
}

/** Why an offer cannot be sent yet, or null when it can. */
export function draftProblem({ sending, receiving }: Draft): string | null {
  if (sending.length === 0 && receiving.length === 0) return 'Pick who you give and who you get.';
  if (receiving.length === 0) return 'Pick at least one player to get.';
  if (sending.length === 0) return 'Pick at least one player to give.';
  return null;
}

/** "MID. G 1.2, T 4.5", under a player's name. */
export function statsLine(
  player: TradePlayer,
  line: LeaguePlayerStatLineDto | undefined,
  columns: readonly StatColumn[]
): string {
  if (!line?.gamesPlayed) return player.position;
  const stats = columns.map(
    (column) => `${column.shortLabel} ${formatStat(line.values[column.key], column)}`
  );
  return `${player.position}. ${stats.join(', ')}`;
}
