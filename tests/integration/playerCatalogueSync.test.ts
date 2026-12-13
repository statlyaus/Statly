/**
 * End-to-end PostgreSQL integration test for the reviewed canonical `Player` catalogue importer:
 * propose -> human review -> plan -> apply in one Serializable transaction, plus fail-closed
 * rollback on blockers and fingerprint drift.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import {
  applyPlayerCatalogueManifest,
  planPlayerCatalogueManifest,
  PlayerCatalogueSyncBlockedError,
  proposePlayerCatalogueManifest,
} from '@/server/players/playerCatalogueSync';

const PREFIX = 'int-catalogue-sync';
const P_KEEP = `${PREFIX}-keep`;
const P_UPDATE = `${PREFIX}-update`;
const P_REACTIVATE = `${PREFIX}-reactivate`;
const P_DELIST = `${PREFIX}-delist`;
const CREATED_NAME = 'Intcatalogue Rookie';

async function cleanup() {
  await prisma.player.deleteMany({
    where: {
      OR: [{ id: { in: [P_KEEP, P_UPDATE, P_REACTIVATE, P_DELIST] } }, { name: CREATED_NAME }],
    },
  });
}

beforeEach(async () => {
  await cleanup();
  await prisma.player.createMany({
    data: [
      { id: P_KEEP, name: 'Intcatalogue Keep', club: 'Carlton', position: 'MID', active: true },
      {
        id: P_UPDATE,
        name: 'Intcatalogue Move',
        club: 'Port Adelaide',
        position: 'DEF',
        active: true,
      },
      {
        id: P_REACTIVATE,
        name: 'Intcatalogue Return',
        club: 'Brisbane',
        position: 'FWD',
        active: false,
      },
      { id: P_DELIST, name: 'Intcatalogue Delist', club: 'Sydney', position: 'RUC', active: true },
    ],
  });
});

afterAll(cleanup);

describe('Canonical Player catalogue sync (PostgreSQL)', () => {
  it('applies reviewed creates, updates, reactivations, and deactivations atomically', async () => {
    const allPlayers = await prisma.player.findMany({
      select: { id: true, name: true, club: true, position: true, active: true },
    });

    // Include every unrelated active player in the feed so only P_DELIST is deactivated.
    const unrelatedFeed = allPlayers
      .filter((player) => player.active && !player.id.startsWith(PREFIX))
      .map((player) => {
        const [first, ...rest] = player.name.split(' ');
        return {
          team: player.club,
          first_name: first,
          surname: rest.join(' ') || null,
          position_1: 'Midfield',
          position_2: null,
        };
      });

    const proposal = proposePlayerCatalogueManifest({
      allowPartialFeed: true,
      players: allPlayers,
      rows: [
        ...unrelatedFeed,
        {
          team: 'Carlton',
          first_name: 'Intcatalogue',
          surname: 'Keep',
          position_1: 'Midfield',
          position_2: null,
        },
        {
          team: 'Collingwood',
          first_name: 'Intcatalogue',
          surname: 'Move',
          position_1: 'Defender',
          position_2: 'Midfield',
        },
        {
          team: 'Brisbane Lions',
          first_name: 'Intcatalogue',
          surname: 'Return',
          position_1: 'Forward',
          position_2: null,
        },
        {
          team: 'Kangaroos',
          first_name: 'Intcatalogue',
          surname: 'Rookie',
          position_1: 'Midfield',
          position_2: 'Forward',
        },
      ],
    });

    const reviewed = {
      ...proposal,
      reviewed: true as const,
      reviewedBy: 'integration-test',
      reviewedAt: '2026-12-13T12:00:00.000Z',
      allowMassDeactivation: true,
      // Keep only our test fixtures in updates/deactivations in case other test rows exist.
      updates: proposal.updates.filter((entry) => entry.playerId.startsWith(PREFIX)),
      deactivations: proposal.deactivations.filter((entry) => entry.playerId.startsWith(PREFIX)),
    };

    const plan = await planPlayerCatalogueManifest(prisma, reviewed);
    expect(plan.blockers).toEqual([]);
    expect(plan.create).toEqual([
      { name: CREATED_NAME, club: 'North Melbourne', position: 'MID/FWD' },
    ]);
    expect(plan.update).toHaveLength(2);
    expect(plan.deactivate).toEqual([{ playerId: P_DELIST, name: 'Intcatalogue Delist' }]);

    const applied = await applyPlayerCatalogueManifest(prisma, reviewed);
    expect(applied).toEqual({ created: 1, updated: 2, deactivated: 1, unchanged: 0 });

    const [moved, returned, delisted, created] = await Promise.all([
      prisma.player.findUnique({ where: { id: P_UPDATE } }),
      prisma.player.findUnique({ where: { id: P_REACTIVATE } }),
      prisma.player.findUnique({ where: { id: P_DELIST } }),
      prisma.player.findFirst({ where: { name: CREATED_NAME } }),
    ]);

    expect(moved).toMatchObject({ club: 'Collingwood', position: 'DEF/MID', active: true });
    expect(returned).toMatchObject({ club: 'Brisbane', position: 'FWD', active: true });
    expect(delisted).toMatchObject({ active: false });
    expect(created).toMatchObject({ club: 'North Melbourne', position: 'MID/FWD', active: true });
  });

  it('aborts and writes nothing if the Player table changes after proposal or a blocker exists', async () => {
    const allPlayers = await prisma.player.findMany({
      select: { id: true, name: true, club: true, position: true, active: true },
    });

    const proposal = proposePlayerCatalogueManifest({
      allowPartialFeed: true,
      players: allPlayers,
      rows: [
        {
          team: 'Carlton',
          first_name: 'Intcatalogue',
          surname: 'Rookie',
          position_1: 'Midfield',
          position_2: null,
        },
      ],
    });

    // Mutate the table after proposal -> fingerprint drift must block apply.
    await prisma.player.update({ where: { id: P_KEEP }, data: { position: 'FWD' } });

    const reviewed = {
      ...proposal,
      reviewed: true as const,
      reviewedBy: 'integration-test',
      reviewedAt: '2026-12-13T12:00:00.000Z',
      creates: [{ name: CREATED_NAME, club: 'Carlton', position: 'MID' }],
      updates: [],
      deactivations: [],
    };

    await expect(applyPlayerCatalogueManifest(prisma, reviewed)).rejects.toBeInstanceOf(
      PlayerCatalogueSyncBlockedError
    );

    const created = await prisma.player.findFirst({ where: { name: CREATED_NAME } });
    expect(created).toBeNull();
  });
});
