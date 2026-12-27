import { expect, it } from 'vitest';

import { loadAflTradeAssetLedgerLabels } from '@/server/aflTradeIntelligence/development/postgresAssetLedgerLabels';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { registerOutcomesSchema } from './outcomesSchemaHarness';

const { pool } = registerOutcomesSchema('asset_ledger_labels', {
  adminMax: 2,
  max: 2,
  beforeAllTimeoutMs: 300_000,
});
const client = createPgAflOutcomeSqlClient(pool);

// Runs the asset ledger's label read against the real migrated schema, so a renamed column or status
// fails here rather than on the grading VM.
it('loads every approved player name and every club name, in id order', async () => {
  await pool.query(
    `INSERT INTO outcome_club(club_id,current_name,status)
     VALUES ('western_bulldogs','Western Bulldogs','approved'), ('carlton','Carlton','approved')`
  );
  await pool.query(
    `INSERT INTO outcome_player(player_id,display_name,status)
     VALUES ('player-2','Sam Darcy','approved'), ('player-1','Player One','approved'),
            ('player-3','Rejected Row','rejected')`
  );

  await expect(loadAflTradeAssetLedgerLabels(client)).resolves.toEqual({
    players: [
      { playerId: 'player-1', name: 'Player One' },
      { playerId: 'player-2', name: 'Sam Darcy' },
    ],
    clubs: [
      { clubId: 'carlton', name: 'Carlton' },
      { clubId: 'western_bulldogs', name: 'Western Bulldogs' },
    ],
  });
});
