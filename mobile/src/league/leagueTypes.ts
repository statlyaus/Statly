/** POST /api/leagues */
export interface CreatedLeague {
  id: string;
  name: string;
}

/** POST /api/leagues/join */
export interface JoinedLeague {
  league: { id: string; name: string };
}
