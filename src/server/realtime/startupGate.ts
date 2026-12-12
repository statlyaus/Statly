import { logger } from '@/lib/logger';

export type StartupStepOutcome = 'ready' | 'failed' | 'timed-out';

/**
 * Waits for a startup step for at most `timeoutMs`. A step that fails or runs out of time is
 * logged and startup carries on, so a slow dependency delays startup but never hangs it.
 */
export async function waitForStartupStep(
  name: string,
  step: Promise<unknown>,
  timeoutMs: number
): Promise<StartupStepOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timed-out'>((resolve) => {
    timer = setTimeout(() => resolve('timed-out'), timeoutMs);
    timer.unref?.();
  });

  try {
    const outcome = await Promise.race([step.then(() => 'ready' as const), timeout]);
    if (outcome === 'timed-out') {
      logger.warn(`Startup continued before ${name} was ready`, { timeoutMs });
    }
    return outcome;
  } catch (error) {
    logger.warn(`Startup continued after ${name} failed`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}
