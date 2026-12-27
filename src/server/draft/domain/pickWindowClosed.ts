import type { DraftCommandResult } from './draftTypes';

/**
 * A manual pick arrived after its deadline, so the pick was made by the auto-pick rule instead
 * (queue first, then the best-rated player who fits). The auto-pick is committed; this error carries
 * its result so the route can publish it and answer 409 with what actually persisted.
 */
export class PickWindowClosedError extends Error {
  constructor(
    readonly autoPick: DraftCommandResult<{
      pick?: { player: { id: string } };
      pickDeadlineAt?: string | null;
    }>
  ) {
    super('conflict:Your pick window closed and the pick was made for you.');
    this.name = 'PickWindowClosedError';
  }
}
