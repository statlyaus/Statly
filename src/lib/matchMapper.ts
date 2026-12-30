/** An AFL round number from a request: Opening Round 0 onwards, finals included. */
export function parseFixtureRound(value: string | null | undefined): number | null {
  return value && /^\d+$/.test(value.trim()) ? Number(value) : null;
}
