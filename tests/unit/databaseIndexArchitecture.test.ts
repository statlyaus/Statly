import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

function read(path: string): string {
  return readFileSync(join(root, path), 'utf8');
}

function model(schema: string, name: string): string {
  const match = schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Missing Prisma model: ${name}`);
  return match[1];
}

describe('production database index architecture', () => {
  it('indexes demonstrated player and matchup-score hot paths', () => {
    const schema = read('prisma/schema.prisma');

    expect(model(schema, 'Player')).toContain('@@index([active, position, name])');
    expect(model(schema, 'LeagueMatchupScore')).toContain('@@index([leagueId, status])');
  });

  it('keeps polling branches independently indexed', () => {
    const schema = read('prisma/schema.prisma');

    expect(model(schema, 'DraftEvent')).toContain('@@index([publishedAt, lockedAt, createdAt])');
    expect(model(schema, 'SocialOutboxEvent')).toContain(
      '@@index([status, availableAt, createdAt])'
    );
    expect(model(schema, 'SocialOutboxEvent')).toContain('@@index([lockedAt, createdAt])');
  });

  it('ships the hot-path indexes in the PostgreSQL baseline migration', () => {
    const migration = read('prisma/migrations/20261004000000_postgresql_baseline/migration.sql');

    expect(migration).toContain('"Player_active_position_name_idx"');
    expect(migration).toContain('"LeagueMatchupScore_leagueId_status_idx"');
  });

  it('drops redundant unique/rank indexes and indexes hot foreign keys', () => {
    const schema = read('prisma/schema.prisma');
    const migration = read(
      'prisma/migrations/20261213200000_optimize_fk_indexes_and_drop_redundant/migration.sql'
    );

    expect(model(schema, 'LeagueRosterPlayer')).not.toContain(
      '@@unique([leagueId, memberId, playerId])'
    );
    expect(model(schema, 'LeagueRosterPlayer')).toContain('@@index([playerId])');
    expect(model(schema, 'LeagueRosterPlayer')).toContain('@@index([memberId])');

    expect(model(schema, 'PreDraftQueue')).not.toContain('@@index([rank])');
    expect(model(schema, 'PreDraftQueue')).toContain('@@index([memberId])');
    expect(model(schema, 'PreDraftQueue')).toContain('@@index([playerId])');

    expect(model(schema, 'LeagueNotification')).toContain('@@index([leagueId, seasonId])');
    expect(model(schema, 'LeagueMatchup')).toContain('@@index([winnerMemberId])');
    expect(model(schema, 'SocialMessage')).toContain('@@index([authorMemberId])');
    expect(model(schema, 'SocialPost')).toContain('@@index([authorMemberId])');
    expect(model(schema, 'SocialReply')).toContain('@@index([authorMemberId])');
    expect(model(schema, 'LeagueTradeOutboxEvent')).toContain('@@index([offerId])');

    expect(migration).toContain(
      'DROP INDEX IF EXISTS "LeagueRosterPlayer_leagueId_memberId_playerId_key"'
    );
    expect(migration).toContain('DROP INDEX IF EXISTS "PreDraftQueue_rank_idx"');
    expect(migration).toContain('"LeagueRosterPlayer_playerId_idx"');
    expect(migration).toContain('"LeagueMatchup_winnerMemberId_idx"');
  });
});
