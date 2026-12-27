import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import { LEAGUE_CONSTRAINTS, type CreateLeagueRequest } from '@/types/leagues';

/** The sizes the website's form offers. */
export const TEAM_COUNTS = [8, 10, 12, 14, 16, 18] as const;

export type DraftChoice = 'later' | 'tomorrow' | 'saturday';

/** The website's two quick picks, on this device's clock: tomorrow at 7 pm and next Saturday at 2 pm. */
export function draftStart(choice: DraftChoice, now: Date): Date | null {
  if (choice === 'later') return null;
  const day = (offset: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour);
  return choice === 'tomorrow' ? day(1, 19) : day((6 - now.getDay() + 7) % 7 || 7, 14);
}

export function leagueNameError(value: string): string | null {
  const { minLength, maxLength } = LEAGUE_CONSTRAINTS.name;
  const { length } = value.trim();
  if (length === 0) return 'Enter a league name.';
  return length < minLength || length > maxLength
    ? `Use ${minLength} to ${maxLength} characters.`
    : null;
}

export const teamNameError = (value: string): string | null => {
  const { minLength } = LEAGUE_CONSTRAINTS.teamName;
  const { length } = value.trim();
  return length > 0 && length < minLength ? `Use at least ${minLength} characters.` : null;
};

interface NewLeague {
  name: string;
  teams: number;
  draft: DraftChoice;
  timeZone: string;
}

/** Everything the form does not ask for is what the website's form starts with. */
export function createLeagueRequest(form: NewLeague, now: Date): CreateLeagueRequest {
  return {
    name: form.name.trim(),
    type: 'private',
    maxTeams: form.teams,
    categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
    draftDate: draftStart(form.draft, now)?.toISOString(),
    timeZone: form.timeZone,
    draftType: 'snake',
    pickOrder: 'random',
    leagueFormat: 'STANDARD',
  };
}

/** The device's zone becomes the league's, as on the website. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Melbourne';
}

/** "Australia/Broken_Hill" as "Broken Hill". */
export const zoneCity = (timeZone: string): string =>
  (timeZone.split('/').pop() ?? timeZone).replaceAll('_', ' ');
