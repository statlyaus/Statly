/** Every page a notification may open. Anything else in its data only opens the app. */
const PAGES = [
  /^\/(home|team|matchup|players|chat|ladder|teams|trades|waivers|notifications)$/,
  /^\/(teams|trades|player|draft|chat|chat\/posts)\/[\w-]+$/,
];

export interface PushTarget {
  path: string;
  leagueId: string | null;
}

/** Where a tapped notification leads, or null when its data names no page this version has. */
export function pushTarget(data: unknown): PushTarget | null {
  const { path, leagueId } = (data ?? {}) as { path?: unknown; leagueId?: unknown };
  if (typeof path !== 'string' || !PAGES.some((page) => page.test(path))) return null;
  return { path, leagueId: typeof leagueId === 'string' && leagueId ? leagueId : null };
}

export type PushPermission = 'on' | 'ask' | 'blocked';

/** `ask` while the system will still show its own question; after that only its settings can help. */
export function pushPermission(status: { granted: boolean; canAskAgain: boolean }): PushPermission {
  if (status.granted) return 'on';
  return status.canAskAgain ? 'ask' : 'blocked';
}
