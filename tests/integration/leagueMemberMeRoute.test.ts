import { DraftType, LeagueRole, PickOrder, WaiverRule } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({ getAuthenticatedUserId: vi.fn() }));

// Prisma owns membership. Any Firestore read would mean Firestore is deciding.
vi.mock('@/lib/firebaseAdmin', () => {
  const unexpected = () => {
    throw new Error('Unexpected Firestore access for a Prisma league');
  };
  return {
    adminDb: { collection: unexpected, collectionGroup: unexpected, doc: unexpected },
  };
});
vi.mock('@/lib/serverAuth', () => authMocks);

import { PATCH } from '@/app/api/leagues/[id]/members/me/route';
import { prisma } from '@/lib/prisma';
import { updateSocialPreferences } from '@/server/leagues/social/socialCommands';
import { unsubscribeFromEmails } from '@/server/notifications/emailUnsubscribe';
import { createUnsubscribeToken } from '@/server/notifications/unsubscribeToken';
import { DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES } from '@/types/social';

import { activateLeagueSeason } from './helpers/leagueSeason';

const FIXTURE = {
  leagueId: 'integration-member-me-league',
  settingsId: 'integration-member-me-settings',
} as const;
const [ownerUserId, managerUserId, outsiderUserId] = ['owner', 'manager', 'outsider'].map(
  (name) => `integration-member-me-${name}`
);
const managerMemberId = `${managerUserId}-member`;

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.leagueMember.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.league.deleteMany({ where: { id: FIXTURE.leagueId } });
    await tx.leagueSettings.deleteMany({ where: { id: FIXTURE.settingsId } });
    await tx.user.deleteMany({
      where: { id: { in: [ownerUserId, managerUserId, outsiderUserId] } },
    });
  });
}

// The owner owns the league but has no LeagueMember row, so has no team to edit.
async function seedFixture(): Promise<void> {
  const now = new Date('2026-05-31T00:00:00.000Z');
  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: [ownerUserId, managerUserId, outsiderUserId].map((id) => ({
        id,
        email: `${id}@statly.local`,
        passwordHash: 'integration-only',
        displayName: id,
        timeZone: 'Australia/Melbourne',
      })),
    });
    await tx.leagueSettings.create({
      data: {
        id: FIXTURE.settingsId,
        rosterSize: 2,
        benchSize: 0,
        maxTeams: 4,
        pickSeconds: 60,
        positionLimitsJson: {},
        draftType: DraftType.SNAKE,
        pickOrder: PickOrder.MANUAL,
        waiverRule: WaiverRule.ROLLING,
        startAt: now,
        timeZone: 'Australia/Melbourne',
      },
    });
    await tx.league.create({
      data: {
        id: FIXTURE.leagueId,
        name: 'Integration Member Me League',
        inviteCode: 'INTMEME1',
        ownerId: ownerUserId,
        settingsId: FIXTURE.settingsId,
        categoriesJson: [],
      },
    });
    await tx.leagueMember.create({
      data: {
        id: managerMemberId,
        leagueId: FIXTURE.leagueId,
        userId: managerUserId,
        role: LeagueRole.MANAGER,
        teamName: 'Manager Team',
        draftSlot: 1,
        joinedAt: now,
      },
    });
  });
}

function patchMe(body: Record<string, unknown>) {
  return PATCH(
    new Request(`https://statly.test/api/leagues/${FIXTURE.leagueId}/members/me`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }) as NextRequest,
    { params: Promise.resolve({ id: FIXTURE.leagueId }) }
  );
}

describe('PATCH /api/leagues/[id]/members/me', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await removeFixture();
    await seedFixture();
  });

  afterAll(async () => {
    await removeFixture();
  });

  it('updates the team of a member with a LeagueMember row', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(managerUserId);

    const response = await patchMe({ teamName: 'Renamed Team' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.member).toMatchObject({ id: managerMemberId, teamName: 'Renamed Team' });
  });

  it('keeps an email unsubscribe when the team settings form is saved without it', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(managerUserId);
    await prisma.leagueMember.update({
      where: { id: managerMemberId },
      data: { notificationSettingsJson: { tradePush: true, emailNotifications: false } },
    });
    const storedSettings = async () =>
      (await prisma.leagueMember.findUniqueOrThrow({ where: { id: managerMemberId } }))
        .notificationSettingsJson;

    const saved = await patchMe({ notificationSettings: { tradePush: false } });
    expect((await saved.json()).data.member.notificationSettings.emailNotifications).toBe(false);
    await expect(storedSettings()).resolves.toMatchObject({
      tradePush: false,
      emailNotifications: false,
    });

    await patchMe({ notificationSettings: { emailNotifications: true } });
    await expect(storedSettings()).resolves.toMatchObject({ emailNotifications: true });
  });

  it('keeps both changes when an unsubscribe and a settings save land together', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(managerUserId);
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'integration-secret');
    const token = createUnsubscribeToken({ userId: managerUserId, leagueId: FIXTURE.leagueId });

    await Promise.all([
      patchMe({ notificationSettings: { tradePush: false } }),
      unsubscribeFromEmails(token),
      patchMe({ notificationSettings: { tradePush: false } }),
    ]);
    vi.unstubAllEnvs();

    const member = await prisma.leagueMember.findUniqueOrThrow({ where: { id: managerMemberId } });
    expect(member.notificationSettingsJson).toMatchObject({
      tradePush: false,
      emailNotifications: false,
    });
  });

  it('keeps an unsubscribe that commits while the chat switches are being saved', async () => {
    await activateLeagueSeason(prisma, FIXTURE.leagueId);
    const social = { ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES, boardPosts: true };

    // Holds the member row as an unsubscribe does, and writes once the save is waiting for it: a
    // save that had already read the old settings would then put them back.
    let saving!: ReturnType<typeof updateSocialPreferences>;
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "LeagueMember" WHERE "id" = ${managerMemberId} FOR UPDATE`;
        saving = updateSocialPreferences(FIXTURE.leagueId, managerUserId, social);
        saving.catch(() => undefined);
        await vi.waitFor(
          async () => {
            const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
              SELECT count(*)::int AS waiting FROM pg_stat_activity
               WHERE datname = current_database() AND wait_event_type = 'Lock'`;
            expect(waiting).toBeGreaterThanOrEqual(1);
          },
          { timeout: 10_000, interval: 20 }
        );
        await tx.leagueMember.update({
          where: { id: managerMemberId },
          data: { notificationSettingsJson: { tradePush: false, emailNotifications: false } },
        });
      },
      { timeout: 15_000 }
    );
    await expect(saving).resolves.toEqual(social);

    const member = await prisma.leagueMember.findUniqueOrThrow({ where: { id: managerMemberId } });
    expect(member.notificationSettingsJson).toEqual({
      tradePush: false,
      emailNotifications: false,
      social,
    });
  });

  it('returns not found, not a server error, for a league owner with no team', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(ownerUserId);

    const response = await patchMe({ teamName: 'Owner Team' });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: 'You do not have a team in this league',
    });
    expect(await prisma.leagueMember.count({ where: { leagueId: FIXTURE.leagueId } })).toBe(1);
  });

  it('refuses a signed-in user who is not in the league', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(outsiderUserId);

    const response = await patchMe({ teamName: 'Intruder Team' });

    expect(response.status).toBe(403);
  });

  it('refuses a name another active team has, but lets a team that shares one save the rest', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(managerUserId);
    await prisma.leagueMember.create({
      data: {
        id: `${ownerUserId}-member`,
        leagueId: FIXTURE.leagueId,
        userId: ownerUserId,
        role: LeagueRole.OWNER,
        teamName: 'Owner Team',
        draftSlot: 2,
        joinedAt: new Date('2026-05-31T00:00:00.000Z'),
      },
    });

    const taken = await patchMe({ teamName: ' owner team ' });
    expect(taken.status).toBe(400);
    await expect(taken.json()).resolves.toMatchObject({ error: 'Team name already taken' });

    await prisma.leagueMember.update({
      where: { id: managerMemberId },
      data: { teamName: 'Owner Team' },
    });
    const unchanged = await patchMe({ teamName: 'Owner Team', teamLogoZoom: 1.5 });
    expect(unchanged.status).toBe(200);
  });
});
