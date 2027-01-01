import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';

/** One line across the ground, as a team sheet reads: full-forward line down to full-back line. */
export interface FieldLine {
  key: string;
  label: string;
  /** Team-sheet abbreviation shown beside the line: FF, HF, C, FOL, HB, FB. */
  short: string;
  zone: 'FWD' | 'CENTRE' | 'DEF';
  spots: LineupFieldSpot[];
  /** Side padding in percent, so lines near the goals sit inside the narrower ends of the oval. */
  inset: number;
}

export interface FieldLayout {
  /** Top (attacking end) to bottom. */
  lines: FieldLine[];
  /** Utility spots: they score but have no fixed place on the ground. */
  utility: LineupFieldSpot[];
  interchange: LineupFieldSpot[];
}

/** The most players side by side: any more and their names no longer fit the ground. */
export const MAX_IN_LINE = 4;

/**
 * As few lines as read like a team sheet: threes up to six (5 → 3 + 2, 4 → 2 + 2), then fours too, so
 * a big side stays on the ground (7 → 4 + 3, 10 → 4 + 3 + 3). The fuller lines come first.
 */
export function splitIntoLines(count: number): number[] {
  const total = Math.max(0, count);
  if (total === 0) return [];
  const lines = Math.ceil(total / (total > 6 ? MAX_IN_LINE : 3));
  const size = Math.floor(total / lines);
  return Array.from({ length: lines }, (_, index) => size + (index < total % lines ? 1 : 0));
}

/** Lines closer to goal, and lines of two, sit further in. A line of four needs the width. */
function insetFor(fromGoal: number, size: number): number {
  const base = fromGoal === 0 ? 12 : fromGoal === 1 ? 6 : 3;
  if (size === 2) return base + 10;
  return size > 3 ? base / 2 : base;
}

function endLines(
  spots: LineupFieldSpot[],
  zone: 'FWD' | 'DEF',
  names: readonly string[],
  shorts: readonly string[]
): FieldLine[] {
  const sizes = splitIntoLines(spots.length);
  let next = 0;
  return sizes.map((size, index) => {
    const lineSpots = spots.slice(next, next + size);
    next += size;
    return {
      key: `${zone}-${index}`,
      label: names[index] ?? names.at(-1) ?? zone,
      short: shorts[index] ?? shorts.at(-1) ?? zone,
      zone,
      spots: lineSpots,
      inset: insetFor(index, size),
    };
  });
}

/**
 * The centre: wings and centre on one line, then the followers with the ruck in the middle.
 */
function centreLines(mids: LineupFieldSpot[], rucks: LineupFieldSpot[]): FieldLine[] {
  const lines: FieldLine[] = [];
  const addLines = (
    spots: LineupFieldSpot[],
    key: string,
    name: (index: number) => readonly [string, string],
    inset: number
  ) => {
    let next = 0;
    // The ruck and his followers stay together where one line holds them.
    const sizes =
      key === 'CENTRE-F' && spots.length <= MAX_IN_LINE
        ? [spots.length]
        : splitIntoLines(spots.length);
    sizes.forEach((size, index) => {
      const [label, short] = name(index);
      lines.push({
        key: `${key}-${index}`,
        label,
        short,
        zone: 'CENTRE',
        spots: spots.slice(next, next + size),
        inset: size <= 2 ? 16 : inset,
      });
      next += size;
    });
  };
  const centre = rucks.length > 0 ? mids.slice(0, 3) : [];
  const rest = mids.slice(centre.length);
  if (centre.length > 0) {
    lines.push({
      key: 'CENTRE-0',
      label: 'Centre line',
      short: 'C',
      zone: 'CENTRE',
      spots: centre,
      inset: 0,
    });
  }
  if (rucks.length > 0) {
    const roving = rest.slice(0, Math.max(0, MAX_IN_LINE - rucks.length));
    const others = rest.slice(roving.length);
    const half = Math.floor(roving.length / 2);
    const followers = [...roving.slice(0, half), ...rucks, ...roving.slice(half)];
    addLines(followers, 'CENTRE-F', () => ['Followers', 'FOL'], 4);
    addLines(others, 'CENTRE-M', () => ['Midfield', 'M'], 2);
    return lines;
  }
  addLines(rest, 'CENTRE', (index) => (index === 0 ? ['Centre line', 'C'] : ['Midfield', 'M']), 0);
  return lines;
}

/** Forwards at the top, defence at the bottom, midfield and ruck through the middle. */
export function layoutField(spots: readonly LineupFieldSpot[]): FieldLayout {
  const of = (slot: LineupFieldSpot['slot']) => spots.filter((spot) => spot.slot === slot);
  const forwards = endLines(
    of('FWD'),
    'FWD',
    ['Full-forward line', 'Half-forward line', 'Forwards'],
    ['FF', 'HF', 'F']
  );
  const backs = endLines(
    of('DEF'),
    'DEF',
    ['Full-back line', 'Half-back line', 'Backs'],
    ['FB', 'HB', 'B']
  ).reverse();
  return {
    lines: [...forwards, ...centreLines(of('MID'), of('RUC')), ...backs],
    utility: of('UTIL'),
    interchange: of('INTERCHANGE'),
  };
}
