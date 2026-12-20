/**
 * Saving a display name through PATCH /api/account. A signed-in account that has no Prisma User row
 * yet (a first save straight after sign-up) gets its row made, the same way joining or creating a
 * league makes it. An account that already has a row only has its display name changed.
 */
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({ getAuthenticatedUserId: vi.fn() }));

vi.mock('@/lib/serverAuth', () => authMocks);

import { PATCH } from '@/app/api/account/route';
import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

const P = 'int-acctname';
const NEW_USER = `${P}-new`;
const EXISTING_USER = `${P}-existing`;

async function removeFixture() {
  await prisma.user.deleteMany({ where: { id: { in: [NEW_USER, EXISTING_USER] } } });
}

function patch(displayName: string) {
  return PATCH(
    new NextRequest('http://localhost/api/account', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName }),
    })
  );
}

describe('PATCH /api/account display name', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await removeFixture();
  });

  afterAll(async () => {
    await removeFixture();
  });

  it('makes the User row for a signed-in account that has none yet', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(NEW_USER);

    const response = await patch('  First Save  ');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, displayName: 'First Save' });
    const row = await prisma.user.findUnique({ where: { id: NEW_USER } });
    expect(row).toMatchObject({
      displayName: 'First Save',
      email: buildExternalUserEmail(NEW_USER),
      timeZone: 'Australia/Melbourne',
    });
  });

  it('changes only the display name of an existing User row', async () => {
    await prisma.user.create({
      data: {
        id: EXISTING_USER,
        email: `${EXISTING_USER}@statly.local`,
        passwordHash: 'integration-only',
        displayName: 'Old Name',
        timeZone: 'Australia/Perth',
      },
    });
    authMocks.getAuthenticatedUserId.mockResolvedValue(EXISTING_USER);

    const response = await patch('New Name');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, displayName: 'New Name' });
    const row = await prisma.user.findUnique({ where: { id: EXISTING_USER } });
    expect(row).toMatchObject({
      displayName: 'New Name',
      email: `${EXISTING_USER}@statly.local`,
      passwordHash: 'integration-only',
      timeZone: 'Australia/Perth',
    });
  });
});
