/** My Team on a round, where the coach sets that round's lineup. */
export const lineupHref = (leagueId: string, round: number): string =>
  `/leagues/${encodeURIComponent(leagueId)}?tab=lineup&round=${round}`;

export interface RoundChoice {
  round?: number;
  matchupId?: string;
}

/** The round and matchup in the address bar. None is the current round and the viewer's own matchup. */
export function readRoundChoice(): RoundChoice {
  if (typeof window === 'undefined') return {};
  return toRoundChoice(new URLSearchParams(window.location.search));
}

/** The same choice from any address, such as the one the server was asked for. */
export function toRoundChoice(params: Pick<URLSearchParams, 'get'>): RoundChoice {
  const round = Number(params.get('round'));
  if (!Number.isSafeInteger(round) || round <= 0) return {};
  const matchupId = params.get('matchup');
  return { round, ...(matchupId ? { matchupId } : {}) };
}

/**
 * Keeps the choice in the address bar, so a reload, a shared link and Back from a player open on it.
 * Next follows `replaceState` without asking the server for the page again.
 */
export function writeRoundChoice({ round, matchupId }: RoundChoice): void {
  const params = new URLSearchParams(window.location.search);
  if (round) params.set('round', String(round));
  else params.delete('round');
  if (matchupId) params.set('matchup', matchupId);
  else params.delete('matchup');
  window.history.replaceState(null, '', `?${params.toString()}`);
}
