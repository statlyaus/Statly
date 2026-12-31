import fs from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({}),
}));

import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import { TradesRowsProvider } from '@/components/aflTradeStory/TradesRows';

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

const list = (search: string) => (
  <TradesRowsProvider rows={shown}>
    <TradesListPage
      query={{ year: null, club: null, sort: 'newest', trade: null, search }}
      sourceLabel="Sample values"
      preview={null}
    />
  </TradesRowsProvider>
);

const rowHrefs = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('section li > a')].map(
    (row) => new URLSearchParams(row.getAttribute('href')!.split('?')[1])
  );

describe('public pages open where the reader left off', () => {
  it('the trade search opens from the address and its rows keep it', () => {
    render(list('Cameron'));
    expect(screen.getByRole('searchbox', { name: /Search trades/u })).toHaveValue('Cameron');
    expect(screen.getByText(/Jeremy Cameron/u)).toBeInTheDocument();
    expect(screen.queryByText(/Shane McAdam/u)).not.toBeInTheDocument();
    expect(rowHrefs().map((params) => params.get('q'))).toEqual(['Cameron']);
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
