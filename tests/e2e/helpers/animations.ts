import type { Page } from '@playwright/test';

/**
 * Waits for fades and slides to finish, so a colour check never reads a half-faded page. Fades still
 * run under reduced motion, which only drops movement. Animations that never finish by themselves are
 * ignored: spinners repeat for ever, and one tied to scrolling ends at a percentage, not a time.
 */
export async function animationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (animation) =>
            animation.playState !== 'running' ||
            !Number.isFinite(animation.effect?.getComputedTiming().endTime)
        ),
    undefined,
    { timeout: 10_000 }
  );
}
