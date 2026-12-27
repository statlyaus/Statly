import type { MigrationSlotSummary } from '@/types/leagues';

/** POST /api/leagues */
export interface CreatedLeague {
  id: string;
  name: string;
}

/** POST /api/leagues/join */
export interface JoinedLeague {
  league: { id: string; name: string };
}

/** GET /api/leagues/invite/[code], the part the app shows. */
export interface InvitePreview {
  leagueName: string;
  maxTeams: number;
  memberCount: number;
  /** Teams the commissioner brought from another site. Each holds a spot until someone takes it. */
  slots: MigrationSlotSummary[];
}
