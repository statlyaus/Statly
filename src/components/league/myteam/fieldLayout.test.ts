import { describe, expect, it } from 'vitest';

import {
  GROUND,
  layoutField,
  MAX_AT_AN_END,
  MAX_IN_THE_MIDDLE,
  type FieldPlace,
} from './fieldLayout';
import { buildMyTeamSpots } from './myTeamLineup';

const placesOf = (slots: Parameters<typeof buildMyTeamSpots>[0]) =>
  layoutField(buildMyTeamSpots(slots, 0)).zones.flatMap((zone) => zone.places);

/** A player's jumper, name and game take about this much of the ground, in metres. */
const TOKEN = { width: 18, height: 14 };
const overlaps = (a: FieldPlace, b: FieldPlace) =>
  Math.abs(a.x - b.x) < TOKEN.width && Math.abs(a.y - b.y) < TOKEN.height;
const insideBoundary = ({ x, y }: FieldPlace) =>
  (x / (GROUND.width / 2)) ** 2 + ((y - GROUND.length / 2) / (GROUND.length / 2)) ** 2 < 0.85;

describe('fieldLayout', () => {
  it('places a full eighteen as a team sheet does', () => {
    const layout = layoutField(buildMyTeamSpots({ DEF: 6, MID: 5, RUC: 1, FWD: 6, UTIL: 1 }, 4));
    const at = Object.fromEntries(
      layout.zones.flatMap((zone) => zone.places.map(({ spot, x, y }) => [spot.label, { x, y }]))
    );

    expect(layout.zones.map((zone) => zone.label)).toEqual(['Forwards', 'Midfield', 'Defenders']);
    // Full-forward is nearest the goal, with a pocket each side, and the flanks are wider again.
    expect(at['FWD 2'].y).toBeLessThan(at['FWD 1'].y);
    expect(at['FWD 1'].x).toBe(-at['FWD 3'].x);
    expect(at['FWD 6'].x).toBeGreaterThan(at['FWD 3'].x);
    // The ruck is in the centre square and the wings are outside it.
    expect(Math.abs(at['MID 1'].x)).toBeGreaterThan(25);
    expect(Object.entries(at).find(([label]) => label.startsWith('RUC'))?.[1].x).toBe(0);
    // Defence mirrors attack.
    expect(at['DEF 2'].y).toBe(GROUND.length - at['FWD 2'].y);
    expect(layout.utility).toHaveLength(1);
    expect(layout.interchange).toHaveLength(4);
    expect(layout.overflow).toEqual([]);
  });

  it('keeps every player inside the boundary and off every other, for any side it can hold', () => {
    for (let end = 0; end <= MAX_AT_AN_END; end += 1) {
      for (let rucks = 0; rucks <= 4; rucks += 1) {
        for (let mids = 0; mids + rucks <= MAX_IN_THE_MIDDLE; mids += 1) {
          const places = placesOf({ DEF: end, MID: mids, RUC: rucks, FWD: end, UTIL: 0 });
          const side = `${end} at each end, ${mids} mids, ${rucks} rucks`;
          expect(places, side).toHaveLength(end * 2 + mids + rucks);
          expect(places.every(insideBoundary), side).toBe(true);
          const clash = places.some((place, index) =>
            places.slice(index + 1).some((other) => overlaps(place, other))
          );
          expect(clash, side).toBe(false);
        }
      }
    }
  });

  it('lists the players the ground has no room for', () => {
    const spots = buildMyTeamSpots({ DEF: 20, MID: 20, RUC: 20, FWD: 20, UTIL: 0 }, 0);
    const layout = layoutField(spots);
    const placed = layout.zones.flatMap((zone) => zone.places.map(({ spot }) => spot.id));
    expect(placed).toHaveLength(MAX_AT_AN_END * 2 + MAX_IN_THE_MIDDLE);
    expect(new Set([...placed, ...layout.overflow.map((spot) => spot.id)]).size).toBe(80);
  });
});
