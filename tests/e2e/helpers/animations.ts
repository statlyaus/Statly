import type { Page } from '@playwright/test';

/**
 * Jumps every fade and slide to its end, so a colour check never reads a half-faded page and never
 * waits for one either. Fades still run under reduced motion, which only drops movement. Animations
 * that never finish by themselves are left alone: spinners repeat for ever, and one tied to scrolling
 * ends at a percentage, not a time.
 */
export async function finishAnimations(page: Page): Promise<void> {
  // Finishing one animation can start the next, so look again until none is running.
  await page.waitForFunction(
    () => {
      const running = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime)
        );
      running.forEach((animation) => animation.finish());
      return running.length === 0;
    },
    undefined,
    { timeout: 10_000 }
  );
}
