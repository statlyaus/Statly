import { describe, expect, it, vi } from 'vitest';

import { pairMatchPlayers, planAflIdentityLinks, type AflStatLine } from './aflIdentity';

const stats = (goals: number, tackles = 4) => ({
  goals,
  kicks: 12,
  marks: 5,
  tackles,
  disposals: 20,
  effective_disposals: 15,
  contested_possessions: 9,
  contested_marks: 1,
  inside_50s: 3,
  rebound_50s: 0,
  intercepts: 5,
});
const afl = (id: string, name: string, line: object, teamAbbr = 'SYD'): AflStatLine => ({
  aflPlayerId: id,
  name,
  teamAbbr,
  stats: line as AflStatLine['stats'],
});
const footywire = (
  playerId: string | null,
  playerName: string,
  statsJson: object,
  teamAbbr = 'SYD'
) => ({
  footywirePlayerUid: `ply_${playerName.toLowerCase().replace(/ /g, '_')}`,
  playerId,
  playerName,
  statsJson,
  teamAbbr,
});

describe('pairMatchPlayers', () => {
  it('pairs a player with his own stat line however each site spells his first name', () => {
    const { links, unpaired } = pairMatchPlayers(
      [afl('A1', 'Sam Collins', stats(1)), afl('A2', 'Darcy Byrne-Jones', stats(2))],
      [footywire('p1', 'Samuel Collins', stats(1)), footywire('p2', 'Darcy B-Jones', stats(2))]
    );
    expect(links.map((link) => [link.externalId, link.playerId])).toEqual([
      ['A1', 'p1'],
      ['A2', 'p2'],
    ]);
    expect(unpaired).toEqual([]);
  });

  it.each([
    ['another stat', [footywire('p1', 'Sam Collins', stats(3))]],
    ['another surname', [footywire('p1', 'Sam Smith', stats(1))]],
    ['another club', [footywire('p1', 'Sam Collins', stats(1), 'GEE')]],
    [
      'a stat that was not reported',
      [footywire('p1', 'Sam Collins', { ...stats(1), goals: null })],
    ],
    [
      'two rows that fit',
      [footywire('p1', 'Sam Collins', stats(1)), footywire('p2', 'Joe Collins', stats(1))],
    ],
  ])('leaves a player out for %s', (_name, rows) => {
    expect(pairMatchPlayers([afl('A1', 'Sam Collins', stats(1))], rows)).toEqual({
      links: [],
      unpaired: ['Sam Collins (SYD)'],
    });
  });

  it('leaves out both of two AFL players who fit one row', () => {
    const { links } = pairMatchPlayers(
      [afl('A1', 'Sam Collins', stats(1)), afl('A2', 'Joe Collins', stats(1))],
      [footywire('p1', 'Sam Collins', stats(1))]
    );
    expect(links).toEqual([]);
  });

  it('pairs a substitute, whose name Footywire follows with an arrow', () => {
    const { links } = pairMatchPlayers(
      [afl('A1', 'Aaron Francis', stats(1))],
      [footywire('p1', 'Aaron Francis  ↗', stats(1))]
    );
    expect(links).toHaveLength(1);
  });

  it('makes no link from a Footywire row nobody has reviewed', () => {
    expect(
      pairMatchPlayers(
        [afl('A1', 'Sam Collins', stats(1))],
        [footywire(null, 'Sam Collins', stats(1))]
      )
    ).toEqual({ links: [], unpaired: [] });
  });
});

describe('planAflIdentityLinks', () => {
  const match = (matchUid: string, playerStats: ReturnType<typeof footywire>[]) => ({
    matchUid,
    homeTeam: 'Sydney',
    awayTeam: 'Geelong',
    startTimeUtc: new Date('2026-08-20T09:00:00Z'),
    playerStats,
  });
  const plan = (
    matches: ReturnType<typeof match>[],
    lines: Record<string, AflStatLine[]>,
    existing: { externalId: string; playerId: string }[] = []
  ) => {
    const readMatch = vi.fn(async ({ matchUid }: { matchUid: string }) => {
      if (!lines[matchUid]) throw new Error('not listed');
      return lines[matchUid];
    });
    const client = {
      aflMatch: { findMany: async () => matches },
      playerExternalIdentity: { findMany: async () => existing },
    } as unknown as Parameters<typeof planAflIdentityLinks>[0];
    return planAflIdentityLinks(client, 2026, readMatch).then((result) => ({ result, readMatch }));
  };
  const sam = footywire('p1', 'Sam Collins', stats(1));

  it('asks only about matches with a player still to link', async () => {
    const { result, readMatch } = await plan([match('m2', [sam]), match('m1', [sam])], {
      m2: [afl('A1', 'Sam Collins', stats(1))],
    });
    expect(result.create.map((link) => link.externalId)).toEqual(['A1']);
    expect(readMatch).toHaveBeenCalledTimes(1);
  });

  it('reads on past a match it cannot read or cannot prove, and says so', async () => {
    const { result } = await plan([match('m3', [sam]), match('m2', [sam]), match('m1', [sam])], {
      m2: [afl('A1', 'Sam Collins', stats(9))],
      m1: [afl('A1', 'Sam Collins', stats(1))],
    });
    expect(result).toMatchObject({
      matchesRead: 2,
      create: [{ externalId: 'A1', playerId: 'p1' }],
      unpaired: [],
      unread: ['m3: not listed'],
    });
  });

  it('links neither of two namesakes at different clubs, who share one Footywire id', async () => {
    const { result } = await plan(
      [
        match('m2', [footywire('p1', 'Max King', stats(1), 'STK'), sam]),
        match('m1', [footywire('p1', 'Max King', stats(2), 'SYD')]),
      ],
      {
        m2: [afl('A8', 'Max King', stats(1), 'STK'), afl('A1', 'Sam Collins', stats(1))],
        m1: [afl('A9', 'Max King', stats(2), 'SYD')],
      }
    );
    expect(result.create.map((link) => link.externalId)).toEqual(['A1']);
    expect(result.sharedFootywireIds).toEqual(['ply_max_king']);
  });

  it('links nobody that two matches, or a saved link, disagree about', async () => {
    const joe = footywire('p2', 'Joe Collins', stats(2));
    const { result } = await plan([match('m2', [sam, joe]), match('m1', [joe, sam])], {
      m2: [afl('A1', 'Sam Collins', stats(1))],
      m1: [afl('A1', 'Joe Collins', stats(2))],
    });
    expect(result.create).toEqual([]);
    expect(result.conflicts).toHaveLength(1);

    const saved = await plan([match('m1', [sam])], { m1: [afl('A1', 'Sam Collins', stats(1))] }, [
      { externalId: 'A1', playerId: 'p9' },
    ]);
    expect(saved.result.create).toEqual([]);
    expect(saved.result.conflicts[0]).toMatch(/linked to p9/);
  });
});
