import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';

/** The ground in metres, close to the MCG's: boundary to boundary, then goal to goal. */
export const GROUND = { width: 136, length: 160 } as const;

/** A spot's middle: metres right of the line between the goals, and metres from the attacking goal. */
export interface FieldPlace {
  spot: LineupFieldSpot;
  x: number;
  y: number;
}

export interface FieldZone {
  key: 'FWD' | 'CENTRE' | 'DEF';
  label: string;
  places: FieldPlace[];
}

export interface FieldLayout {
  /** Attacking end first. */
  zones: FieldZone[];
  /** More on-field spots than the ground has room for. They are listed beside it. */
  overflow: LineupFieldSpot[];
  /** Utility spots: they score but have no fixed place on the ground. */
  utility: LineupFieldSpot[];
  interchange: LineupFieldSpot[];
}

type Point = readonly [x: number, y: number];

const POCKETS_AND_FULL: readonly Point[] = [
  [-31, 29],
  [0, 14.5],
  [31, 29],
];

/** Each end, from its own goal: pockets and full-forward (or full-back), then the half line. */
const END_PLACES: readonly (readonly Point[])[] = [
  [],
  [[0, 26]],
  [
    [-20, 28],
    [20, 28],
  ],
  POCKETS_AND_FULL,
  [...POCKETS_AND_FULL, [0, 41]],
  [...POCKETS_AND_FULL, [-41, 50], [41, 50]],
  [...POCKETS_AND_FULL, [-47, 53], [0, 40], [47, 53]],
  [...POCKETS_AND_FULL, [-49, 54], [-16.5, 46], [16.5, 46], [49, 54]],
];

const LEFT_WING: Point = [-54, 80];
const RIGHT_WING: Point = [54, 80];
const CENTRE: Point = [0, 96];
const RUCK: Point = [0, 64.5];

/** Midfielders around one ruck: wing, centre, wing, then the two who follow the ruck. */
const MIDS_WITH_RUCK: readonly (readonly Point[])[] = [
  [],
  [CENTRE],
  [
    [-20, 88],
    [20, 88],
  ],
  [LEFT_WING, CENTRE, RIGHT_WING],
  [LEFT_WING, [-17, 88], RIGHT_WING, [17, 88]],
  [LEFT_WING, CENTRE, RIGHT_WING, [-15.5, 80], [15.5, 80]],
];
const MIDS_WITHOUT_RUCK: readonly (readonly Point[])[] = [
  [],
  [[0, 80]],
  [
    [-24, 80],
    [24, 80],
  ],
  [LEFT_WING, [0, 80], RIGHT_WING],
  [LEFT_WING, [-18, 80], RIGHT_WING, [18, 80]],
  [LEFT_WING, CENTRE, RIGHT_WING, [-15.5, 80], [15.5, 80]],
  [LEFT_WING, CENTRE, RIGHT_WING, [-15.5, 80], [15.5, 80], RUCK],
];

/** A big midfield: up to three at the ruck, five across the wings and three at the centre. */
const SHORT_ROW: readonly (readonly number[])[] = [[], [0], [-14, 14], [-25, 0, 25]];
const WING_ROW: readonly (readonly number[])[] = [
  [],
  [0],
  [-54, 54],
  [-54, 0, 54],
  [-54, -18, 18, 54],
  [-54, -27, 0, 27, 54],
];

export const MAX_AT_AN_END = END_PLACES.length - 1;
export const MAX_IN_THE_MIDDLE = 11;

function bigMidfield(count: number, rucks: number): Point[] {
  const ruckRow = Math.min(3, rucks);
  let left = count - ruckRow;
  const take = (room: number) => {
    const taken = Math.min(room, left);
    left -= taken;
    return taken;
  };
  const wings = take(4);
  const centre = take(3);
  const besideRuck = take(3 - ruckRow);
  const fifth = take(1);
  return [
    ...SHORT_ROW[ruckRow + besideRuck].map((x): Point => [x, RUCK[1]]),
    ...WING_ROW[wings + fifth].map((x): Point => [x, LEFT_WING[1]]),
    ...SHORT_ROW[centre].map((x): Point => [x, CENTRE[1]]),
  ];
}

const placeAll = (spots: readonly LineupFieldSpot[], points: readonly Point[]): FieldPlace[] =>
  spots.map((spot, index) => ({ spot, x: points[index][0], y: points[index][1] }));

function middlePlaces(mids: LineupFieldSpot[], rucks: LineupFieldSpot[]): FieldPlace[] {
  if (rucks.length === 1 && mids.length < MIDS_WITH_RUCK.length) {
    return [...placeAll(rucks, [RUCK]), ...placeAll(mids, MIDS_WITH_RUCK[mids.length])];
  }
  if (rucks.length === 0 && mids.length < MIDS_WITHOUT_RUCK.length) {
    return placeAll(mids, MIDS_WITHOUT_RUCK[mids.length]);
  }
  const all = [...rucks, ...mids];
  return placeAll(all, bigMidfield(all.length, rucks.length));
}

/**
 * Where a team sheet puts each player: pockets, flanks and wings out wide, the ruck and midfielders
 * in the centre square, forwards at the top.
 */
export function layoutField(spots: readonly LineupFieldSpot[]): FieldLayout {
  const of = (slot: LineupFieldSpot['slot']) => spots.filter((spot) => spot.slot === slot);
  const forwards = of('FWD');
  const backs = of('DEF');
  const rucks = of('RUC').slice(0, MAX_IN_THE_MIDDLE);
  const mids = of('MID').slice(0, MAX_IN_THE_MIDDLE - rucks.length);
  const end = (group: LineupFieldSpot[]) => {
    const placed = group.slice(0, MAX_AT_AN_END);
    return placeAll(placed, END_PLACES[placed.length]);
  };
  const zones: FieldZone[] = [
    { key: 'FWD', label: 'Forwards', places: end(forwards) },
    { key: 'CENTRE', label: 'Midfield', places: middlePlaces(mids, rucks) },
    {
      key: 'DEF',
      label: 'Defenders',
      places: end(backs).map((place) => ({ ...place, y: GROUND.length - place.y })),
    },
  ];
  const placed = new Set(zones.flatMap(({ places }) => places.map(({ spot }) => spot.id)));
  const onField = new Set(['FWD', 'MID', 'RUC', 'DEF']);
  return {
    zones: zones.filter((zone) => zone.places.length > 0),
    overflow: spots.filter((spot) => onField.has(spot.slot) && !placed.has(spot.id)),
    utility: of('UTIL'),
    interchange: of('INTERCHANGE'),
  };
}
