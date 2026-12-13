import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Apple HIG, Live-viewing apps, read for the web: live content looks live and never claims to be
// live when the feed has gone quiet, the current moment is easy to get back to, updates do not
// move what the reader is looking at, and screen readers hear changes once, politely.

const liveData = vi.hoisted(() => ({
  current: {
    playerStats: [],
    liveMatches: [],
    isLive: true,
    isStale: false,
    lastUpdate: '2026-04-25T05:10:00.000Z' as string | null,
    isLoading: false,
    error: null as string | null,
    refresh: () => {},
  },
}));
vi.mock('@/hooks/useLiveData', () => ({ useLiveData: () => liveData.current }));

import RealTimeMatchCenter, { liveStatusCopy } from '@/components/advanced/RealTimeMatchCenter';
import { PickAnnouncer } from '@/components/draft/PickAnnouncer';

describe('Match Centre live status', () => {
  const base = {
    isLoading: false,
    error: null,
    isLive: true,
    isStale: false,
    updatedAt: '3:10 PM',
  };

  it('says live only while stats keep arriving', () => {
    expect(liveStatusCopy(base)).toEqual({ label: 'Live', detail: 'updated 3:10 PM', live: true });
    expect(liveStatusCopy({ ...base, updatedAt: '' })).toMatchObject({
      label: 'Live',
      detail: 'no stats yet',
    });
    expect(liveStatusCopy({ ...base, isStale: true })).toEqual({
      label: 'Live data delayed',
      detail: 'last update 3:10 PM',
    });
    expect(liveStatusCopy({ ...base, isLive: false })).toEqual({ label: 'Not live' });
  });

  it('keeps the time of the data on screen when a refresh fails', () => {
    expect(liveStatusCopy({ ...base, error: 'offline' })).toEqual({
      label: 'Couldn’t refresh live data',
      detail: 'showing data from 3:10 PM',
    });
    expect(liveStatusCopy({ ...base, error: 'offline', updatedAt: '' })).toEqual({
      label: 'Couldn’t load live data',
    });
  });

  it('announces the state, not the clock, so a screen reader does not hear every update', () => {
    render(<RealTimeMatchCenter />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/^Live$/);
    expect(status.parentElement).toHaveTextContent(/Live· updated \d{1,2}:\d{2}/);
  });
});

describe('PickAnnouncer', () => {
  const pick = (overall: number, name: string, team: string) => ({
    overall,
    player: { name },
    member: { displayName: team },
  });
  const opening = [pick(1, 'Marcus Bontempelli', 'Alpha FC'), pick(2, 'Nick Daicos', 'Beta FC')];

  it('reads a new pick once and does not read the picks made before the room opened', () => {
    const { rerender } = render(<PickAnnouncer picks={opening} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    rerender(<PickAnnouncer picks={[...opening, pick(3, 'Errol Gulden', 'Gamma FC')]} />);
    expect(screen.getByRole('status')).toHaveTextContent('New pick 3, Errol Gulden to Gamma FC.');
  });

  it('sums up picks caught up after a reconnect instead of reading each one', () => {
    const { rerender } = render(<PickAnnouncer picks={opening} />);
    rerender(
      <PickAnnouncer
        picks={[
          ...opening,
          pick(3, 'Errol Gulden', 'Gamma FC'),
          pick(4, 'Zak Butters', 'Gamma FC'),
          pick(5, 'Jordan Dawson', 'Beta FC'),
        ]}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '3 new picks. The latest is pick 5, Jordan Dawson to Beta FC.'
    );
  });
});

describe('live feeds keep the reader in place', () => {
  const root = join(__dirname, '../../src/components');
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  }

  it('only pins a feed to its newest end when the reader is already there', () => {
    // A feed that jumps to the newest item (top or bottom) must check the reader is near that end
    // first; anyone reading back keeps their place and gets a "Show new" button instead.
    const pinning = /\.scrollTop\s*=\s*(0|[\w.]+\.scrollHeight)\b/;
    const offenders = sourceFiles(root)
      .filter((path) => pinning.test(readFileSync(path, 'utf8')))
      .filter((path) => !/function isNear(Top|Bottom)\(/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(root, path));

    expect(offenders).toEqual([]);
  });

  it('the pick feed opts out of browser scroll anchoring so only its own rule moves it', () => {
    const source = readFileSync(join(root, 'draft/PickFeed.tsx'), 'utf8');
    expect(source).toContain('[overflow-anchor:none]');
    expect(source).not.toMatch(/role="switch"/);
  });
});
