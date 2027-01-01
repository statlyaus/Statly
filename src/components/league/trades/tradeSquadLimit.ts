import { evaluateRosterExchangeCapacity } from '@/server/rosters/rosterCapacity';
import type { TradeTeamDto } from '@/server/leagues/trades/tradeContracts';

/**
 * Why this trade would be refused for squad size, or null. Same rule as the server's check, asked
 * while the trade is being built so the coach does not find out at Send.
 */
export function getSquadLimitProblem({
  viewerTeam,
  partnerTeam,
  sendingCount,
  receivingCount,
  capacity,
}: {
  viewerTeam: TradeTeamDto;
  partnerTeam: TradeTeamDto;
  sendingCount: number;
  receivingCount: number;
  capacity: number;
}): string | null {
  const viewer = evaluateRosterExchangeCapacity({
    currentCount: viewerTeam.players.length,
    outgoingCount: sendingCount,
    incomingCount: receivingCount,
    capacity,
  });
  if (!viewer.isAllowed) {
    return `You would have ${viewer.nextCount} players and the limit is ${capacity}. Give more players, or drop one in My Team first.`;
  }
  const partner = evaluateRosterExchangeCapacity({
    currentCount: partnerTeam.players.length,
    outgoingCount: receivingCount,
    incomingCount: sendingCount,
    capacity,
  });
  if (!partner.isAllowed) {
    return `${partnerTeam.teamName} would have ${partner.nextCount} players and the limit is ${capacity}. Ask for more of their players, or give fewer.`;
  }
  return null;
}
