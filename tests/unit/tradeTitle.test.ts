import { describe, expect, it } from 'vitest';

import {
  clubList,
  tradePageTitle,
  tradeSubject,
  type TitleStory,
} from '@/components/aflTradeStory/tradeTitle';

const clubs = (...names: string[]) => names.map((clubName) => ({ clubName }));
const player = (label: string) => ({ assetKind: 'player', label });
const pick = (label: string) => ({ assetKind: 'pick', label });

function story(year: number, names: string[], received: ReturnType<typeof player>[][]): TitleStory {
  return { trade: { year, clubs: clubs(...names) }, sides: received.map((r) => ({ received: r })) };
}

describe('clubList', () => {
  it('joins two clubs with "and"', () => {
    expect(clubList(clubs('Port Adelaide', 'Hawthorn'))).toBe('Port Adelaide and Hawthorn');
  });

  it('lists three clubs with commas and one "and"', () => {
    expect(clubList(clubs('West Coast', 'Richmond', 'Carlton'))).toBe(
      'West Coast, Richmond and Carlton'
    );
  });

  it('lists five clubs with commas and one "and"', () => {
    expect(
      clubList(clubs('Port Adelaide', 'Hawthorn', 'Western Bulldogs', 'Melbourne', 'Carlton'))
    ).toBe('Port Adelaide, Hawthorn, Western Bulldogs, Melbourne and Carlton');
  });
});

describe('tradePageTitle', () => {
  it('names a two-club trade by its clubs, year and players', () => {
    expect(
      tradePageTitle(
        story(2022, ['Richmond', 'GWS'], [[player('Tim Taranto')], [pick('2022 pick 12')]])
      )
    ).toBe('Richmond and GWS trade, 2022: Tim Taranto | Statly');
  });

  it('lists five clubs without repeating "and"', () => {
    const title = tradePageTitle(
      story(
        2022,
        ['Port Adelaide', 'Hawthorn', 'Western Bulldogs', 'Melbourne', 'Carlton'],
        [
          [player('Jason Horne-Francis')],
          [pick('2022 pick 7')],
          [player('Jack Ziebell')],
          [pick('2023 round 1')],
          [player('Zac Williams')],
        ]
      )
    );
    expect(title).toBe(
      'Port Adelaide, Hawthorn, Western Bulldogs, Melbourne and Carlton trade, 2022: ' +
        'Jason Horne-Francis, Jack Ziebell and 1 more | Statly'
    );
    expect(title.match(/ and /gu)).toHaveLength(2);
  });

  it('names the first pick each club got when no player moved', () => {
    expect(
      tradeSubject(
        story(
          2019,
          ['Brisbane Lions', 'Port Adelaide'],
          [
            [pick('2019 pick 22'), pick('2020 round 4 (GWS)')],
            [pick('Pick 23'), pick('2020 round 2 (Collingwood)')],
          ]
        )
      )
    ).toBe('2019 pick 22 and pick 23');
  });

  it('names two picks at most, then a count', () => {
    expect(
      tradeSubject(
        story(
          2021,
          ['Western Bulldogs', 'Adelaide', 'Melbourne'],
          [[pick('2021 pick 45')], [pick('2022 round 1')], [pick('2021 pick 17')]]
        )
      )
    ).toBe('2021 pick 45, 2022 round 1 and 1 more');
  });

  it('gives two trades between the same clubs in the same year different titles', () => {
    const steele = story(
      2025,
      ['Melbourne', 'St Kilda'],
      [[player('Jack Steele')], [pick('2027 round 3 (Melbourne)')]]
    );
    const heath = story(
      2025,
      ['Melbourne', 'St Kilda'],
      [[player('Max Heath')], [pick('2027 round 4 (Melbourne)')]]
    );
    expect(tradePageTitle(steele)).toBe('Melbourne and St Kilda trade, 2025: Jack Steele | Statly');
    expect(tradePageTitle(heath)).toBe('Melbourne and St Kilda trade, 2025: Max Heath | Statly');
  });

  it('keeps the plain name when the trade moved nothing it can name', () => {
    expect(tradePageTitle(story(2024, ['Adelaide', 'Melbourne'], [[], []]))).toBe(
      'Adelaide and Melbourne trade, 2024 | Statly'
    );
  });
});
