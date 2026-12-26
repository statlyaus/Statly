import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';

export type AflLineupPosition = 'DEF' | 'MID' | 'RUC' | 'FWD';

export type PlayerPositionFilter = 'ALL' | 'DPP' | AflLineupPosition | string;

export type PlayerMovementFilter =
  | 'ALL'
  | 'POSITION_CHANGE'
  | 'GAINED_DPP'
  | 'GAINED_DEF'
  | 'GAINED_MID'
  | 'GAINED_RUC'
  | 'GAINED_FWD'
  | 'CLUB_CHANGE';

const POSITION_ORDER: readonly AflLineupPosition[] = ['DEF', 'MID', 'RUC', 'FWD'];

const POSITION_ALIASES: Record<string, AflLineupPosition> = {
  DEF: 'DEF',
  DEFENDER: 'DEF',
  DEFENCE: 'DEF',
  MID: 'MID',
  MIDFIELD: 'MID',
  MIDFIELDER: 'MID',
  RUC: 'RUC',
  RUCK: 'RUC',
  FWD: 'FWD',
  FORWARD: 'FWD',
};

/** Parses any position string (e.g. `DEF/MID`, `Midfield/Forward`) into canonical ordered lines. */
export function parseAflPositions(value: string | null | undefined): AflLineupPosition[] {
  if (!value) return [];
  const found = new Set<AflLineupPosition>();
  for (const rawPart of value.toUpperCase().split(/[^A-Z]+/)) {
    const mapped = POSITION_ALIASES[rawPart.trim()];
    if (mapped) found.add(mapped);
  }
  return POSITION_ORDER.filter((pos) => found.has(pos));
}

function formatRawPositionDisplay(
  raw: string | null | undefined,
  parsed: readonly AflLineupPosition[]
): string {
  if (!raw) return parsed.join('/');
  const orderedParts: AflLineupPosition[] = [];
  for (const rawPart of raw.toUpperCase().split(/[^A-Z]+/)) {
    const mapped = POSITION_ALIASES[rawPart.trim()];
    if (mapped && !orderedParts.includes(mapped)) orderedParts.push(mapped);
  }
  return orderedParts.length > 0 ? orderedParts.join('/') : parsed.join('/');
}

export interface PositionChangeSummary {
  eligiblePositions: AflLineupPosition[];
  previousEligiblePositions: AflLineupPosition[];
  isDualPosition: boolean;
  hasChanged: boolean;
  gainedPositions: AflLineupPosition[];
  lostPositions: AflLineupPosition[];
  gainedDpp: boolean;
  /** Compact tag for dense table rows, e.g. "Was MID". */
  badgeLabel: string | null;
  /** Full transition label, e.g. "MID → DEF/MID". */
  transitionLabel: string | null;
  /** Plain-language explanation of what eligibility changed. */
  detailLabel: string | null;
}

export function describePositionChange(
  position: string | null | undefined,
  previousPosition?: string | null
): PositionChangeSummary {
  const eligiblePositions = parseAflPositions(position);
  const previousEligiblePositions = parseAflPositions(previousPosition);
  const isDualPosition = eligiblePositions.length > 1;

  if (eligiblePositions.length === 0 || previousEligiblePositions.length === 0) {
    return {
      eligiblePositions,
      previousEligiblePositions: [],
      isDualPosition,
      hasChanged: false,
      gainedPositions: [],
      lostPositions: [],
      gainedDpp: false,
      badgeLabel: null,
      transitionLabel: null,
      detailLabel: null,
    };
  }

  const gainedPositions = eligiblePositions.filter(
    (pos) => !previousEligiblePositions.includes(pos)
  );
  const lostPositions = previousEligiblePositions.filter((pos) => !eligiblePositions.includes(pos));
  const hasChanged = gainedPositions.length > 0 || lostPositions.length > 0;

  if (!hasChanged) {
    return {
      eligiblePositions,
      previousEligiblePositions,
      isDualPosition,
      hasChanged: false,
      gainedPositions: [],
      lostPositions: [],
      gainedDpp: false,
      badgeLabel: null,
      transitionLabel: null,
      detailLabel: null,
    };
  }

  const gainedDpp = previousEligiblePositions.length === 1 && eligiblePositions.length > 1;
  const previousDisplay = formatRawPositionDisplay(previousPosition, previousEligiblePositions);
  const currentDisplay = formatRawPositionDisplay(position, eligiblePositions);

  let detailLabel: string;
  if (gainedPositions.length > 0 && lostPositions.length > 0) {
    detailLabel = `Gained ${gainedPositions.join('/')} · Lost ${lostPositions.join('/')}`;
  } else if (gainedPositions.length > 0) {
    detailLabel = `Gained ${gainedPositions.join('/')} eligibility`;
  } else {
    detailLabel = `Lost ${lostPositions.join('/')} eligibility`;
  }

  return {
    eligiblePositions,
    previousEligiblePositions,
    isDualPosition,
    hasChanged: true,
    gainedPositions,
    lostPositions,
    gainedDpp,
    badgeLabel: `Was ${previousDisplay}`,
    transitionLabel: `${previousDisplay} → ${currentDisplay}`,
    detailLabel,
  };
}

export function matchesPlayerPositionFilter(
  position: string | null | undefined,
  filter: PlayerPositionFilter
): boolean {
  const normalized = (filter ?? 'ALL').trim().toUpperCase();
  if (!normalized || normalized === 'ALL') return true;

  const eligible = parseAflPositions(position);
  if (normalized === 'DPP') return eligible.length > 1;

  const required = parseAflPositions(normalized);
  if (required.length === 0) return false;
  return required.every((pos) => eligible.includes(pos));
}

export interface ClubChangeSummary {
  previousClub: string;
  currentClub: string;
  badgeLabel: string;
  detailLabel: string;
}

export function describeClubChange(
  currentClub: string | null | undefined,
  previousClub: string | null | undefined
): ClubChangeSummary | null {
  const currentTrimmed = (currentClub ?? '').trim();
  const previousTrimmed = (previousClub ?? '').trim();
  if (!currentTrimmed || !previousTrimmed) return null;

  const canonicalCurrent = getTeamName(currentTrimmed);
  const canonicalPrevious = getTeamName(previousTrimmed);
  if (canonicalCurrent.toLowerCase() === canonicalPrevious.toLowerCase()) {
    return null;
  }

  return {
    previousClub: canonicalPrevious,
    currentClub: canonicalCurrent,
    badgeLabel: `Ex-${getTeamAbbreviation(canonicalPrevious)}`,
    detailLabel: `Moved from ${canonicalPrevious} to ${canonicalCurrent}`,
  };
}

export function matchesPlayerMovementFilter(
  player: {
    position?: string | null;
    previousPosition?: string | null;
    club?: string | null;
    previousClub?: string | null;
  },
  filter: PlayerMovementFilter
): boolean {
  if (!filter || filter === 'ALL') return true;

  if (filter === 'CLUB_CHANGE') {
    return describeClubChange(player.club, player.previousClub) !== null;
  }

  const change = describePositionChange(player.position, player.previousPosition);
  switch (filter) {
    case 'POSITION_CHANGE':
      return change.hasChanged;
    case 'GAINED_DPP':
      return change.gainedDpp;
    case 'GAINED_DEF':
      return change.gainedPositions.includes('DEF');
    case 'GAINED_MID':
      return change.gainedPositions.includes('MID');
    case 'GAINED_RUC':
      return change.gainedPositions.includes('RUC');
    case 'GAINED_FWD':
      return change.gainedPositions.includes('FWD');
    default:
      return true;
  }
}
