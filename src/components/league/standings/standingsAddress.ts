import { SORTS, type SortKey } from './standingsLadderSort';

export type StandingsView = 'ladder' | 'race' | 'results' | 'finals' | 'past';
export interface LadderSort {
  key: SortKey;
  flipped: boolean;
}

const VIEWS: readonly string[] = ['ladder', 'race', 'results', 'finals', 'past'];
const DEFAULT_SORT: LadderSort = { key: 'rank', flipped: false };

type Params = Pick<URLSearchParams, 'get'> | null;

/** The Standings view in the address (?view=results). None, or one that does not exist, is the ladder. */
export function readStandingsView(params: Params): StandingsView {
  const view = params?.get('view') ?? '';
  return VIEWS.includes(view) ? (view as StandingsView) : 'ladder';
}

/** The ladder's sort in the address: ?sort=streak, or ?sort=-streak for the other way round. */
export function readLadderSort(params: Params): LadderSort {
  const value = params?.get('sort') ?? '';
  const flipped = value.startsWith('-');
  const key = flipped ? value.slice(1) : value;
  return Object.hasOwn(SORTS, key) ? { key: key as SortKey, flipped } : DEFAULT_SORT;
}

function addressWith(name: string, value: string | null): string {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(name, value);
  else params.delete(name);
  return `?${params.toString()}`;
}

/** Each view is its own history entry, so Back returns to the one before it. */
export function openStandingsView(view: StandingsView): void {
  if (view === readStandingsView(new URLSearchParams(window.location.search))) return;
  window.history.pushState(null, '', addressWith('view', view === 'ladder' ? null : view));
}

/** A sort replaces the address, so Back leaves the page instead of undoing sorts. */
export function writeLadderSort({ key, flipped }: LadderSort): void {
  const isDefault = key === DEFAULT_SORT.key && !flipped;
  window.history.replaceState(
    null,
    '',
    addressWith('sort', isDefault ? null : `${flipped ? '-' : ''}${key}`)
  );
}
