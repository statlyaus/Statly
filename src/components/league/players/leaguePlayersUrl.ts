export const leaguePlayersUrl = (leagueId: string): string =>
  `/api/leagues/${encodeURIComponent(leagueId)}/players`;
