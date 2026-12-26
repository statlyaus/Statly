import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

/** A pasted invite link gives its code; anything else is the code itself. */
export function normalizeInviteCode(value: string): string {
  const linkCode = /[?&]code=([^&#\s]+)/i.exec(value)?.[1];
  return (linkCode ?? value)
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()
    .slice(0, LEAGUE_CONSTRAINTS.code.length);
}
