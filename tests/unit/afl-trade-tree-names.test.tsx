import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { clubLabel, COMPACT, FULL } from '@/components/aflTradeStory/tradeTreeGeometry';
import { PlayerCell } from '@/components/aflTradeStory/TradeTreeLayers';
import type { TreeLane } from '@/components/aflTradeStory/tradeTreeModel';
import { nameLines } from '@/components/aflTradeStory/tradeTreeText';

/**
 * Names in the trade tree are read in full (Apple's column views: names too long for a column must
 * still be readable). A name too long for its column takes a second line instead of being cut short
 * with "…" or swapped for an abbreviation.
 */

const lane = (player: TreeLane['player'], value: number | null, endReason: TreeLane['endReason']) =>
  ({ player, value, endReason }) as TreeLane;

const lines = (svg: Element) =>
  [...svg.querySelectorAll('text')].map((node) => [
    node.textContent,
    Number(node.getAttribute('y')),
  ]);

describe('trade tree names', () => {
  it('keeps a name that fits on one line', () => {
    expect(nameLines('Jeremy Cameron', 200, true)).toEqual(['Jeremy Cameron']);
  });

  it('breaks a long name at the space', () => {
    expect(nameLines('Braeden Campbell', 100, true)).toEqual(['Braeden', 'Campbell']);
  });

  it('keeps a hyphenated surname whole when it fits', () => {
    expect(nameLines('Sam Petrevski-Seton', 122, true)).toEqual(['Sam', 'Petrevski-Seton']);
  });

  it('breaks after the hyphen when the surname is too long for a line', () => {
    expect(nameLines('Coleman-Jones', 70, true)).toEqual(['Coleman-', 'Jones']);
  });

  it('cuts a name short only when no break fits', () => {
    expect(nameLines('Christopher', 50, true)).toEqual([expect.stringMatching(/…$/u)]);
  });

  it('writes a club in full beside the full tree, on two lines when one is too short', () => {
    expect(clubLabel('Collingwood', FULL)).toEqual(['Collingwood']);
    expect(clubLabel('Western Bulldogs', FULL)).toEqual(['Western', 'Bulldogs']);
    expect(clubLabel('Port Adelaide', FULL)).toEqual(['Port', 'Adelaide']);
  });

  it('abbreviates a club on the preview-size chart only where not even a word fits', () => {
    expect(clubLabel('Gold Coast', COMPACT)).toEqual(['Gold', 'Coast']);
    expect(clubLabel('Port Adelaide', COMPACT)).toEqual(['PA']);
  });

  it('puts a long player name on two lines, the second where one line would be', () => {
    const { container } = render(
      <svg>
        <PlayerCell
          lane={lane({ name: 'Braeden Campbell', clubName: 'Sydney', away: false }, 95.3, null)}
          y={100}
          layout={COMPACT}
        />
      </svg>
    );
    expect(lines(container)).toEqual([
      ['Braeden', 83],
      ['Campbell', 99],
      ['Sydney', 115],
      ['95.3', 110],
    ]);
  });

  it('puts a long club under the player on two lines', () => {
    const { container } = render(
      <svg>
        <PlayerCell
          lane={lane(
            { name: 'Harry Sheezel', clubName: 'North Melbourne', away: false },
            117.4,
            null
          )}
          y={100}
          layout={COMPACT}
        />
      </svg>
    );
    expect(lines(container)).toEqual([
      ['Harry', 83],
      ['Sheezel', 99],
      ['North', 115],
      ['Melbourne', 131],
      ['117.4', 110],
    ]);
  });

  it('never puts more than two lines under the player, so a lane stays clear of the next', () => {
    const { container } = render(
      <svg>
        <PlayerCell
          lane={lane(
            { name: 'Liam Ryan', clubName: 'North Melbourne', away: false },
            117.4,
            'closed'
          )}
          y={100}
          layout={COMPACT}
        />
      </svg>
    );
    const under = lines(container).filter(([, y]) => (y as number) > 100 && (y as number) !== 110);
    expect(under).toEqual([
      [expect.stringMatching(/^North Melbour/u), 115],
      ['stint ended', 131],
    ]);
  });

  it('keeps "not in yet" on the first line of a two-line name', () => {
    const { container } = render(
      <svg>
        <PlayerCell
          lane={lane({ name: 'Braeden Campbell', clubName: 'Sydney', away: false }, null, null)}
          y={100}
          layout={COMPACT}
        />
      </svg>
    );
    const drawn = lines(container);
    expect(drawn.find(([text]) => text === 'not in yet')?.[1]).toBe(drawn[0]![1]);
  });
});
