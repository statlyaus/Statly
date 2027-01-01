import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import {
  E2E_BOT_MEMBER_ID,
  E2E_BOT_USER_ID,
  E2E_HUMAN_MEMBER_ID,
  E2E_LEAGUE_ID,
  E2E_SEASON_ID,
} from './global.setup';
import { authenticateAsDevelopmentUser, collectRuntimeErrors } from './helpers/devAuth';

const ME = 'statly-dev-tester';
const uniqueKey = `dm:${[E2E_HUMAN_MEMBER_ID, E2E_BOT_MEMBER_ID].sort().join(':')}`;
const scope = { leagueId: E2E_LEAGUE_ID, seasonId: E2E_SEASON_ID };
const prisma = new PrismaClient();

async function removeThread(): Promise<void> {
  await prisma.socialConversation.deleteMany({ where: { ...scope, uniqueKey } });
}

test.beforeEach(async () => {
  await removeThread();
  const start = Date.now() - 2 * 60 * 60 * 1000;
  await prisma.socialConversation.create({
    data: {
      ...scope,
      kind: 'DM',
      uniqueKey,
      createdByUserId: ME,
      createdByMemberId: E2E_HUMAN_MEMBER_ID,
      members: {
        create: [
          { ...scope, userId: ME, memberId: E2E_HUMAN_MEMBER_ID },
          { ...scope, userId: E2E_BOT_USER_ID, memberId: E2E_BOT_MEMBER_ID },
        ],
      },
      messages: {
        create: Array.from({ length: 60 }, (_, index) => ({
          ...scope,
          authorUserId: E2E_BOT_USER_ID,
          authorMemberId: E2E_BOT_MEMBER_ID,
          content:
            index === 58
              ? 'A message long enough to fill its bubble on any screen. '.repeat(4)
              : `Message number ${index + 1}`,
          createdAt: new Date(start + index * 60_000),
        })),
      },
    },
  });
});

test.afterAll(async () => {
  await removeThread();
  await prisma.$disconnect();
});

// The thread must scroll inside its own box: when the page scrolls instead, it opens at the oldest
// message and an earlier page pushes the reader away.
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`a long direct message thread opens at the newest and keeps the reader's place at ${viewport.width}px`, async ({
    page,
  }) => {
    const runtimeErrors = collectRuntimeErrors(page);
    await page.setViewportSize(viewport);
    await authenticateAsDevelopmentUser(page);
    await page.goto(`/leagues/${E2E_LEAGUE_ID}/social`);
    // The page can take a click before React does, so ask again until the inbox opens.
    const thread = page.getByText('AFL Legends', { exact: true }).first();
    await expect(async () => {
      await page
        .getByText(/^Direct messages/)
        .first()
        .click();
      await expect(thread).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await thread.click();

    const message = (number: number) => page.getByText(`Message number ${number}`, { exact: true });
    const top = async (number: number) => (await message(number).boundingBox())?.y ?? Number.NaN;
    // Only the page around the box moves here, never the messages in it.
    await expect(message(60)).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(message(60)).toBeInViewport();

    // A full-width message and its hidden options button never make the thread slide sideways.
    const sideways = await message(60).evaluate((element) => {
      let box = element.parentElement;
      while (box && getComputedStyle(box).overflowY !== 'auto') box = box.parentElement;
      return box ? box.scrollWidth - box.clientWidth : Number.NaN;
    });
    expect(sideways).toBe(0);

    // Hold the earlier page back, so the reader's place is measured before it lands.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/messages\?cursor=/, async (route) => {
      await held;
      await route.continue();
    });
    await message(21).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Loading…' })).toBeAttached();
    const before = await top(21);
    release();
    await expect(message(1)).toBeAttached();
    await expect.poll(async () => Math.abs((await top(21)) - before)).toBeLessThan(5);

    await page.getByRole('button', { name: 'Jump to latest' }).click();
    await expect(message(60)).toBeInViewport();
    expect(runtimeErrors).toEqual([]);
  });
}
