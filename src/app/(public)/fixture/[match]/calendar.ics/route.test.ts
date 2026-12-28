import { beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.hoisted(() => vi.fn());
// Only the fixture table: a read of anything else on the match page fails the request.
vi.mock('@/lib/prisma', () => ({ prisma: { aflMatch: { findMany } } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { GET } from './route';

const row = (matchUid: string, homeTeam: string, awayTeam: string, startTimeUtc: string) => ({
  matchUid,
  season: 2027,
  roundNumber: 1,
  homeTeam,
  awayTeam,
  venue: 'S.C.G.',
  status: 'scheduled',
  startTimeUtc: new Date(startTimeUtc),
  lastUpdatedAt: new Date('2026-12-01T03:04:05.000Z'),
});
const match = row('2027-R1-SYD-GEE', 'Sydney', 'Geelong', '2027-03-17T08:30:00.000Z');

const calendar = (slug = '2027-r1-syd-gee') =>
  GET(new Request('https://statly.test'), { params: Promise.resolve({ match: slug }) });

describe('a match calendar', () => {
  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([match]);
  });

  it('is one event, stamped with when the stored match last changed', async () => {
    const response = await calendar();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('Content-Disposition')).toBe(
      'inline; filename="2027-r1-syd-gee.ics"'
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=3600');
    const file = await response.text();
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(file).toContain('NAME:AFL match\r\n');
    expect(file).toContain('UID:2027-R1-SYD-GEE@statly.com.au\r\n');
    expect(file).toContain('DTSTAMP:20261201T030405Z\r\n');
    expect(file).toContain('DTSTART:20270317T083000Z\r\n');
    expect(file).toContain('SUMMARY:Sydney v Geelong\r\n');
    expect(file).toMatch(/URL:https:\/\/[^/\r]+\/fixture\/2027-r1-syd-gee\r\n/);
  });

  it.each([
    ['an address no match can have', 'not-a-match'],
    ['a match the AFL does not list', '2027-r1-haw-car'],
  ])('answers 404 for %s', async (_label, slug) => {
    expect((await calendar(slug)).status).toBe(404);
  });

  it('answers 404 while the round has only a stand-in day', async () => {
    const pairs = ['HAW-CAR', 'ESS-COL', 'RIC-MEL', 'ADE-FRE'];
    findMany.mockResolvedValue([
      match,
      ...pairs.map((pair) => row(`2027-R1-${pair}`, pair, pair, '2027-03-17T08:30:00.000Z')),
    ]);

    expect((await calendar()).status).toBe(404);
  });

  it('answers 503 when the fixture cannot be read', async () => {
    findMany.mockRejectedValue(new Error('database unavailable'));

    const response = await calendar();

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBeNull();
  });
});
