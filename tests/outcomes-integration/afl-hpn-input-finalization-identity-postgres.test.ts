import type { PoolClient } from 'pg';
import { expect, it } from 'vitest';
import { registerHpnFinalizationFixture } from '../testUtils/hpnFinalizationFixture';
import {
  inflateHpnInputSetToSeasonScale,
  stubHpnRowAuthorities,
} from '../testUtils/hpnInputSetScaleFixture';

// Migration 0240 bounded the finalization's memory and time without changing any outcome. The cost
// itself is measured in afl-hpn-input-finalization-memory-postgres.test.ts.
const fixture = registerHpnFinalizationFixture({ whileAnotherSeasonIsWritten: true });

const FINALIZE = `UPDATE outcome_hpn_pav_input_set SET status='finalized', finalized_at=created_at
  WHERE input_set_id=$1 AND status='building'`;

/**
 * Applies one tampering to the building input set, then finalizes it with the deployed and with
 * the pre-0240 definition, each inside its own savepoint of the caller's transaction.
 */
async function finalizationOutcomes(
  session: PoolClient,
  inputSetId: string,
  tamper: string | null,
  finalize = FINALIZE
): Promise<{ deployed: string | null; original: string | null }> {
  await session.query('SAVEPOINT tampered');
  try {
    if (tamper) {
      // The tampered records are append-only; their guards are bypassed only for the tampering.
      await session.query(`SET LOCAL session_replication_role='replica'`);
      await session.query(tamper, [inputSetId]);
      await session.query(`SET LOCAL session_replication_role='origin'`);
    }
    const outcome = async (definition: string | null) => {
      await session.query('SAVEPOINT variant');
      try {
        if (definition) await session.query(definition);
        await session.query(finalize, [inputSetId]);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      } finally {
        await session.query('ROLLBACK TO SAVEPOINT variant');
      }
    };
    return { deployed: await outcome(null), original: await outcome(fixture.pre0240Finalization) };
  } finally {
    await session.query('ROLLBACK TO SAVEPOINT tampered');
  }
}

const tamperContent = (path: string, value: string) =>
  `UPDATE outcome_hpn_pav_input_set SET input_set_json=jsonb_set(input_set_json,'${path}','${value}')
    WHERE input_set_id=$1`;
const lastPlayerSpell = `(SELECT row_json#>>'{acquisitionSpell,spellVersionId}'
  FROM outcome_hpn_pav_input_row WHERE input_set_id=$1 AND row_kind='player_match_stats'
  ORDER BY ordinal DESC LIMIT 1)`;

it('builds and finalizes a season while another holds the statistics locks', async () => {
  const built = await fixture.pool.query(
    `SELECT status FROM outcome_hpn_pav_input_set WHERE input_set_id=$1`,
    [fixture.sourceInputSetId]
  );
  expect(built.rows).toEqual([{ status: 'finalized' }]);
});

it('keeps every finalization outcome identical to the pre-0240 finalization', async () => {
  // Everything here is rolled back.
  const session = await fixture.pool.connect();
  await session.query('BEGIN');
  try {
    await stubHpnRowAuthorities(session);
    const inputSetId = await inflateHpnInputSetToSeasonScale(session, fixture.sourceInputSetId, {
      label: 'finalization-identity',
      matches: 2,
    });
    const cases: Array<{
      name: string;
      tamper: string | null;
      finalize?: string;
      expected: RegExp | null;
    }> = [
      { name: 'valid input', tamper: null, expected: null },
      {
        name: 'finalization changes another column',
        tamper: null,
        finalize: FINALIZE.replace(
          'finalized_at=created_at',
          `finalized_at=created_at,input_set_canonical_json=input_set_canonical_json||' '`
        ),
        expected: /only one exact finalization transition/,
      },
      {
        name: 'appearance envelope names its fact as a number',
        tamper: tamperContent('{content,factualUniverse,playerAppearanceFacts,-1,factIds}', '[1]'),
        expected: /appearance facts do not equal/,
      },
      {
        name: 'appearance envelope names another club',
        tamper: tamperContent(
          '{content,factualUniverse,playerAppearanceFacts,-1,clubId}',
          '"afl-club:x"'
        ),
        expected: /appearance facts do not equal/,
      },
      {
        name: 'match envelope names another instant',
        tamper: tamperContent(
          '{content,factualUniverse,completedMatchFacts,-1,effectiveAt}',
          '"2026-01-01T00:00:00.000Z"'
        ),
        expected: /completed-match facts do not equal/,
      },
      {
        name: 'source run envelope differs',
        tamper: tamperContent('{content,sourceRuns,0,stagingSha256}', '"0"'),
        expected: /source run is incomplete/,
      },
      {
        name: 'source run envelope names another run',
        tamper: tamperContent(
          '{content,sourceRuns,0,normalizationRunId}',
          '"provider-normalization-run:x"'
        ),
        expected: /source run is incomplete/,
      },
      {
        name: 'field map envelope differs',
        tamper: tamperContent('{content,fieldMaps,0,content,limitation}', '"changed"'),
        expected: /source run is incomplete/,
      },
      {
        name: 'result row differs in content',
        tamper: tamperContent('{content,rows,-1,homePoints}', '999'),
        expected: /rows do not exactly conserve/,
      },
      {
        name: 'player row differs in content',
        tamper: tamperContent('{content,rows,-2,stats,marks}', '999'),
        expected: /rows do not exactly conserve/,
      },
      {
        name: 'content row carries an extra key and still contains its row',
        tamper: tamperContent('{content,rows,-2,extra}', 'true'),
        expected: null,
      },
      {
        name: 'completed match envelope names another club',
        tamper: tamperContent('{content,completedMatches,-1,homeClubId}', '"afl-club:x"'),
        expected: /completed-match membership mismatch/,
      },
      {
        name: 'player spell recorded after the knowledge cutoff',
        tamper: `UPDATE outcome_acquisition_spell_version
        SET recorded_at=recorded_at+INTERVAL '10 years' WHERE spell_version_id=${lastPlayerSpell}`,
        expected: /acquisition spell is not exact and current/,
      },
      {
        name: 'appearance membership loses a fact',
        tamper: `DELETE FROM outcome_hpn_pav_input_factual_appearance_member
        WHERE input_set_id=$1 AND ordinal=(SELECT max(ordinal)
          FROM outcome_hpn_pav_input_factual_appearance_member WHERE input_set_id=$1)`,
        expected: /counts do not match durable membership/,
      },
    ];
    for (const { name, tamper, finalize, expected } of cases) {
      const { deployed, original } = await finalizationOutcomes(
        session,
        inputSetId,
        tamper,
        finalize
      );
      expect({ name, deployed }).toEqual({ name, deployed: original });
      expect({ name, deployed }).toEqual({
        name,
        deployed: expected ? expect.stringMatching(expected) : null,
      });
    }
  } finally {
    await session.query('ROLLBACK');
    session.release();
  }
}, 600_000);
