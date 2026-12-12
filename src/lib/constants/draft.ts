/**
 * Draft-related constants
 */

// Pre-start delay: 5 minutes before draft starts
export const PRE_START_DELAY_MS = 5 * 60 * 1000;

// Job retry configuration
export const DRAFT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential' as const,
    delay: 1000,
  },
  removeOnComplete: true,
  removeOnFail: true,
} as const;

// A scheduled draft that could not start on time may still start by itself up to this long after
// its start time; past that it waits for the commissioner (owner decision, 2026-12-12).
export const SCHEDULED_DRAFT_LATE_START_WINDOW_MS = 15 * 60 * 1000;

// A start job may fire this much before the start time and still start the draft.
export const SCHEDULED_DRAFT_EARLY_START_TOLERANCE_MS = 5 * 1000;
