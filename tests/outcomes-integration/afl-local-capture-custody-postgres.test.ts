import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { registerOutcomesSchema } from './outcomesSchemaHarness';

const { pool: outcomesPool } = registerOutcomesSchema('afl_local_capture_custody', { max: 1 });

function digest(label: string): string {
  return createHash('sha256').update(label).digest('hex');
}

async function insertCustody(input: {
  label: string;
  environment: 'test_fixture' | 'non_production' | 'production';
  custodyProfileId?: string | null;
  custody: unknown;
}) {
  const sha256 = digest(input.label);
  return outcomesPool.query(
    `INSERT INTO outcome_artifact_custody
      (artifact_id,content_sha256,storage_uri,media_type,byte_length,artifact_class,
       environment,custody_profile_id,created_at,verified_at,custody_json)
     VALUES ($1,$2,$3,'application/octet-stream',1,'raw_source',$4,$5,
             '2026-08-14T00:00:00.000Z','2026-08-14T00:00:00.000Z',$6::jsonb)`,
    [
      `artifact:${sha256}`,
      sha256,
      `artifact://sha256/${sha256}`,
      input.environment,
      input.custodyProfileId ?? null,
      JSON.stringify(input.custody),
    ]
  );
}

describe('local non-production capture custody constraint', () => {
  const localCustody = {
    content: {
      repositoryAssurance: 'local_non_production_filesystem',
      custodyEnvironment: 'non_production',
      custodyProfileId: null,
      custodyProfile: null,
    },
  };

  it('admits only the exact profileless local shape outside test fixtures', async () => {
    await expect(
      insertCustody({
        label: 'valid-local-non-production',
        environment: 'non_production',
        custody: localCustody,
      })
    ).resolves.toMatchObject({ rowCount: 1 });

    await expect(
      insertCustody({
        label: 'malformed-local-non-production',
        environment: 'non_production',
        custody: {
          content: { ...localCustody.content, custodyEnvironment: 'production' },
        },
      })
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      insertCustody({
        label: 'prohibited-profileless-production',
        environment: 'production',
        custody: localCustody,
      })
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      insertCustody({
        label: 'fixture-profileless-custody',
        environment: 'test_fixture',
        custody: {},
      })
    ).resolves.toMatchObject({ rowCount: 1 });
  });
});
