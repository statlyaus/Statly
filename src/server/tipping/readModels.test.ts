import { describe, expect, it } from 'vitest';

import { currentRound, loadTippingRound } from './readModels';

interface StubMatch {
  matchUid: string;
  season: number;
  roundNumber: number;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  startTimeUtc: Date;
  status: 'scheduled' | 'in_progress' | 'final';
  lastUpdatedAt: Date;
}

function makeClient(matches: StubMatch[]) {
  const sorted = [...matches].sort(
    (a, b) =>
      a.startTimeUtc.getTime() - b.startTimeUtc.getTime() || a.matchUid.localeCompare(b.matchUid)
  );
  return {
    aflMatch: {
      findFirst: async (args?: {
        where?: { OR?: Array<{ startTimeUtc?: { gt: Date }; status?: string }> };
        orderBy?: { startTimeUtc?: 'asc'; season?: 'desc' };
      }) => {
        if (args?.where?.OR) {
          const match = sorted.find((m) =>
            args.where!.OR!.some((clause) => {
              const statusOk = clause.status === undefined || m.status === clause.status;
              const timeOk =
                clause.startTimeUtc === undefined ||
                m.startTimeUtc.getTime() > clause.startTimeUtc.gt.getTime();
              return statusOk && timeOk;
            })
          );
          return match ? { season: match.season } : null;
        }
        if (args?.orderBy?.season === 'desc') {
          const maxSeason = matches.reduce((max, m) => Math.max(max, m.season), 0);
          return maxSeason > 0 ? { season: maxSeason } : null;
        }
        return null;
      },
      findMany: async (args: { where: { season: number } }) =>
        sorted.filter((m) => m.season === args.where.season),
    },
    aflMatchResult: {
      findMany: async () => [],
    },
    tip: {
      findMany: async () => [],
      groupBy: async () => [],
    },
    tippingComp: {},
    tippingCompMember: {},
  } as unknown as Parameters<typeof loadTippingRound>[1];
}

const UPDATED = new Date('2026-11-15T00:00:00Z');

const SEASON_2026_GF: StubMatch = {
  matchUid: '2026-R28-FRE-BRL',
  season: 2026,
  roundNumber: 28,
  homeTeam: 'Fremantle',
  awayTeam: 'Brisbane Lions',
  venue: 'M.C.G.',
  startTimeUtc: new Date('2026-09-26T04:30:00Z'),
  status: 'final',
  lastUpdatedAt: UPDATED,
};

const SEASON_2027_R1: StubMatch = {
  matchUid: '2027-R1-CAR-RIC',
  season: 2027,
  roundNumber: 1,
  homeTeam: 'Carlton',
  awayTeam: 'Richmond',
  venue: 'M.C.G.',
  startTimeUtc: new Date('2027-03-18T08:30:00Z'),
  status: 'scheduled',
  lastUpdatedAt: UPDATED,
};

const SEASON_2027_R2: StubMatch = {
  matchUid: '2027-R2-SYD-COL',
  season: 2027,
  roundNumber: 2,
  homeTeam: 'Sydney',
  awayTeam: 'Collingwood',
  venue: 'S.C.G.',
  startTimeUtc: new Date('2027-03-25T08:30:00Z'),
  status: 'scheduled',
  lastUpdatedAt: UPDATED,
};

describe('loadTippingRound season and round progression', () => {
  it('shows next season (empty state) instead of last season after the season finishes', async () => {
    const client = makeClient([SEASON_2026_GF]);
    const view = await loadTippingRound(
      { userId: 'u1', now: new Date('2026-12-16T02:00:00Z') },
      client
    );
    expect(view).not.toBeNull();
    expect(view?.season).toBe(2027);
    expect(view?.matches).toEqual([]);
  });

  it('shows next season Round 1 before the season starts once the fixture is loaded', async () => {
    const client = makeClient([SEASON_2026_GF, SEASON_2027_R1, SEASON_2027_R2]);
    const view = await loadTippingRound(
      { userId: 'u1', now: new Date('2026-12-16T02:00:00Z') },
      client
    );
    expect(view?.season).toBe(2027);
    expect(view?.round).toBe(1);
    expect(view?.matches.map((m) => m.matchUid)).toEqual(['2027-R1-CAR-RIC']);
  });

  it('advances to Round 2 automatically once Round 1 has started', async () => {
    const client = makeClient([SEASON_2026_GF, SEASON_2027_R1, SEASON_2027_R2]);
    const view = await loadTippingRound(
      { userId: 'u1', now: new Date('2027-03-19T00:00:00Z') },
      client
    );
    expect(view?.season).toBe(2027);
    expect(view?.round).toBe(2);
    expect(view?.matches.map((m) => m.matchUid)).toEqual(['2027-R2-SYD-COL']);
  });

  it('still allows viewing a past season when explicitly requested', async () => {
    const client = makeClient([SEASON_2026_GF, SEASON_2027_R1]);
    const view = await loadTippingRound(
      { userId: 'u1', season: 2026, round: 28, now: new Date('2026-12-16T02:00:00Z') },
      client
    );
    expect(view?.season).toBe(2026);
    expect(view?.round).toBe(28);
    expect(view?.matches.map((m) => m.matchUid)).toEqual(['2026-R28-FRE-BRL']);
  });

  it('ignores stale in_progress matches from past seasons while honoring live ones', async () => {
    const staleGf: StubMatch = { ...SEASON_2026_GF, status: 'in_progress' };
    const client = makeClient([staleGf, SEASON_2027_R1]);

    // 1 hour after Grand Final bounce: still active -> stay on 2026 Round 28.
    const duringGf = await loadTippingRound(
      { userId: 'u1', now: new Date('2026-09-26T05:30:00Z') },
      client
    );
    expect(duringGf?.season).toBe(2026);
    expect(duringGf?.round).toBe(28);

    // Months later (stale status never flipped to final): advance to 2027 Round 1.
    const offSeason = await loadTippingRound(
      { userId: 'u1', now: new Date('2026-12-16T02:00:00Z') },
      client
    );
    expect(offSeason?.season).toBe(2027);
    expect(offSeason?.round).toBe(1);
  });

  it('keeps currentRound on the first round with an upcoming match', () => {
    const fixture = [
      { ...SEASON_2027_R1, round: 1 },
      { ...SEASON_2027_R2, round: 2 },
    ];
    expect(currentRound(fixture, new Date('2027-01-10T00:00:00Z'))).toBe(1);
    expect(currentRound(fixture, new Date('2027-03-20T00:00:00Z'))).toBe(2);
    expect(currentRound(fixture, new Date('2027-04-01T00:00:00Z'))).toBe(2);
  });
});
