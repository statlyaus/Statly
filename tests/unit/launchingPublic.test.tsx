import fs from 'node:fs';
import path from 'node:path';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ replace: vi.fn() }),
}));

import { TradeMethodExplainer } from '@/components/aflTradeMethod/TradeMethodExplainer';
import { TradesSearchableList } from '@/components/aflTradeStory/TradesSearchableList';

/**
 * Apple HIG, "Launching", read for the public site: the first view is the real page, and people
 * come back to where they left off. The address carries what they chose, so a reload, a shared link
 * or Back from another page opens the same view.
 */

const story = (tradeId: string, year: number, clubs: [string, string], received: string) => ({
  tradeId,
  year,
  clubNames: clubs,
  clubIds: clubs.map((club) => club.toLowerCase()),
  results: clubs.map((clubName, index) => ({
    clubId: clubName.toLowerCase(),
    clubName,
    net: index === 0 ? 5 : -5,
    received: index === 0 ? [received] : ['Pick 20'],
    receivedValues: [null],
    line: [],
    provisional: false,
    projected: false,
  })),
});

const shown = [
  story('t-1', 2020, ['Geelong', 'GWS'], 'Jeremy Cameron'),
  story('t-2', 2023, ['Melbourne', 'Adelaide'], 'Shane McAdam'),
];

const list = () => (
  <TradesSearchableList
    shown={shown}
    query={{ year: null, club: null, sort: 'newest', trade: null }}
    selectedId={null}
    listKey="all"
    clubName={null}
    yearsShown={null}
  />
);

const rowHrefs = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('li > a')].map(
    (row) => new URLSearchParams(row.getAttribute('href')!.split('?')[1])
  );

describe('public pages open where the reader left off', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/afl/trades?year=all');
  });

  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  it('the trade search opens from the address and its rows keep it', () => {
    window.history.replaceState(null, '', '/afl/trades?year=all&q=Cameron');
    render(list());
    expect(screen.getByRole('searchbox', { name: /Search trades/u })).toHaveValue('Cameron');
    expect(screen.getByText(/Jeremy Cameron/u)).toBeInTheDocument();
    expect(screen.queryByText(/Shane McAdam/u)).not.toBeInTheDocument();
    expect(rowHrefs().map((params) => params.get('q'))).toEqual(['Cameron']);
  });

  it('typing a search writes it to the address once typing rests, and clearing removes it', () => {
    vi.useFakeTimers();
    render(list());
    const box = screen.getByRole('searchbox', { name: /Search trades/u });

    fireEvent.change(box, { target: { value: 'McAdam ' } });
    expect(window.location.search).toBe('?year=all');
    act(() => vi.advanceTimersByTime(300));
    expect(window.location.search).toBe('?year=all&q=McAdam');

    fireEvent.change(box, { target: { value: '' } });
    act(() => vi.advanceTimersByTime(300));
    expect(window.location.search).toBe('?year=all');
  });

  it('the method story opens on the step its address names and writes each new step', () => {
    window.history.replaceState(null, '', '/afl/trades/method#step-2');
    render(<TradeMethodExplainer />);
    expect(screen.getByText(/^Step 2 of \d+/u)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Next/u }));
    expect(screen.getByText(/^Step 3 of \d+/u)).toBeInTheDocument();
    expect(window.location.hash).toBe('#step-3');

    fireEvent.click(screen.getByRole('button', { name: /^← Back/u }));
    fireEvent.click(screen.getByRole('button', { name: /^← Back/u }));
    expect(window.location.hash).toBe('');

    // Back in the browser to an address with no hash shows the first step.
    window.history.replaceState(null, '', '/afl/trades/method#step-4');
    act(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(screen.getByText(/^Step 4 of \d+/u)).toBeInTheDocument();
    window.history.replaceState(null, '', '/afl/trades/method');
    act(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(screen.getByText(/^Step 1 of \d+/u)).toBeInTheDocument();
  });

  it('a reference link in the address is not taken for a step', () => {
    window.history.replaceState(null, '', '/afl/trades/method#ref-2');
    render(<TradeMethodExplainer />);
    expect(screen.getByText(/^Step 1 of \d+/u)).toBeInTheDocument();
    expect(window.location.hash).toBe('#ref-2');
  });

  it('no public page waits behind a loading screen (#1598: it hid pages from readers without scripts)', () => {
    const app = path.join(process.cwd(), 'src/app');
    const isLoading = (name: string) => /^loading\.(tsx|ts|jsx|js)$/u.test(name);
    const loadingFiles = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return loadingFiles(full);
        return isLoading(entry.name) ? [path.relative(app, full)] : [];
      });
    // A root loading file would wrap the public pages too.
    expect(fs.readdirSync(app).filter(isLoading)).toEqual([]);
    expect(loadingFiles(path.join(app, '(public)'))).toEqual([]);
  });
});
