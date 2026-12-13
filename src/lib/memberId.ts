/**
 * Runtime-safe base64url encoding helper (Node.js Buffer with Web API fallback).
 */
function base64urlEncode(input: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8').toString('base64url');
  }

  if (typeof TextEncoder !== 'undefined') {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(input);
    const base64 = btoa(String.fromCharCode(...bytes));
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }

  throw new Error('Neither Buffer nor TextEncoder is available for base64url encoding');
}

/**
 * Generates a deterministic URL-safe member ID for a `(leagueId, userId)` pair:
 * `<base64url(leagueId)>_<base64url(userId)>`.
 */
export function generateDeterministicMemberId(leagueId: string, userId: string): string {
  if (!leagueId || typeof leagueId !== 'string') {
    throw new Error('leagueId must be a non-empty string');
  }
  if (!userId || typeof userId !== 'string') {
    throw new Error('userId must be a non-empty string');
  }

  return `${base64urlEncode(leagueId)}_${base64urlEncode(userId)}`;
}
