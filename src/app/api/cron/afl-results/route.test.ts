import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const readMissingAflResultsMock = vi.fn();
const announceGauntletResultsMock = vi.fn();
const loggerMock = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/logger', () => ({ logger: loggerMock }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/server/etl/missingAflResults', () => ({
  readFixtureGamesStartedBetween: vi.fn(),
  readMissingAflResults: (...args: unknown[]) => readMissingAflResultsMock(...args),
}));

vi.mock('@/server/tipping/gauntletResult', () => ({
  announceGauntletResults: () => announceGauntletResultsMock(),
}));

const { GET, POST } = await import('./route');

const URL_BASE = 'http://localhost/api/cron/afl-results';
const MISSING = {
  match_uid: '2025-R28-GEE-BRL',
  season: 2025,
  round_number: 28,
  home_team: 'Geelong',
  away_team: 'Brisbane Lions',
  start_time_utc: '2025-09-27T04:30:00.000Z',
};

function authorized() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  return new NextRequest(URL_BASE, { headers: { authorization: 'Bearer cron-secret' } });
}

describe('/api/cron/afl-results', () => {
  beforeEach(() => {
    announceGauntletResultsMock.mockResolvedValue({ announced: [], failed: [] });
    readMissingAflResultsMock.mockResolvedValue({ checked: 9, missing: [], unjoined: [] });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('refuses an unauthorised call without checking', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    const response = await GET(new NextRequest(URL_BASE));
    expect(response.status).toBe(401);
    expect(readMissingAflResultsMock).not.toHaveBeenCalled();
    expect(announceGauntletResultsMock).not.toHaveBeenCalled();
  });

  it('answers 200 when every due game has a result', async () => {
    const response = await GET(authorized());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, checked: 9, missing: [], unjoined: [] });
    expect(loggerMock.error).not.toHaveBeenCalled();
  });

  it('logs each missing result as an error (forwarded to Sentry) and answers 500', async () => {
    readMissingAflResultsMock.mockResolvedValue({ checked: 9, missing: [MISSING], unjoined: [] });

    const response = await POST(authorized());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      checked: 9,
      missing: [MISSING.match_uid],
      unjoined: [],
    });
    expect(loggerMock.error).toHaveBeenCalledWith(
      'Missing AFL result: Geelong v Brisbane Lions (2025-R28-GEE-BRL) has no result 6 hours after its scheduled end',
      { matchUid: MISSING.match_uid, startTimeUtc: MISSING.start_time_utc }
    );
  });

  it('logs a stored result no fixture game joins as an error and answers 500 (#1315)', async () => {
    const unjoined = { season: 2025, round: 29, matchUid: '2025-R29-GEE-BRL' };
    readMissingAflResultsMock.mockResolvedValue({ checked: 9, missing: [], unjoined: [unjoined] });

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, unjoined: [unjoined.matchUid] });
    expect(loggerMock.error).toHaveBeenCalledWith(
      'Unjoined AFL result: 2025-R29-GEE-BRL matches no fixture game, so No Losers scoring cannot use it',
      unjoined
    );
  });

  it('logs each season whose result cannot be stored, still checks the results and answers 500', async () => {
    const error = new Error('bad season');
    announceGauntletResultsMock.mockResolvedValue({
      announced: [2027],
      failed: [{ season: 2026, error }],
    });
    const response = await GET(authorized());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, checked: 9 });
    expect(loggerMock.error).toHaveBeenCalledWith(
      'Failed to announce the 2026 Gauntlet result',
      error
    );
    expect(loggerMock.info).toHaveBeenCalledWith('Gauntlet result announced', { seasons: [2027] });
  });

  it('still checks the results, and answers 500, when Gauntlets cannot be read', async () => {
    const failure = new Error('database unavailable');
    announceGauntletResultsMock.mockRejectedValue(failure);
    const response = await GET(authorized());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, checked: 9 });
    expect(loggerMock.error).toHaveBeenCalledWith('Failed to check for Gauntlet results', failure);
  });

  it('answers 500 when the check itself fails', async () => {
    readMissingAflResultsMock.mockRejectedValue(new Error('Firestore unavailable'));
    const response = await GET(authorized());
    expect(response.status).toBe(500);
    // The error itself is passed, so Sentry keeps its stack and cause.
    expect(loggerMock.error).toHaveBeenCalledWith(
      'Failed to check for missing AFL results',
      expect.objectContaining({ message: 'Firestore unavailable' })
    );
  });
});
