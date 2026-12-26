import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { GeneralManagersTable } from '@/components/aflGeneralManagers/GeneralManagersTable';
import type { GeneralManagerLadderRow } from '@/components/aflGeneralManagers/generalManagerLadder';

/** The general managers table sorts by PAV +/− (the default) or by per trade, either way round. */

const row = (person: string, net: number, deals: number): GeneralManagerLadderRow => ({
  person,
  club: 'Geelong',
  firstYear: 2019,
  lastYear: 2024,
  deals,
  net,
  perDeal: net / deals,
  unconfirmed: false,
  provisional: false,
});

// Ordered by net, as the ladder hands them over: per trade puts them in a different order.
const rows = [row('Most in all', 90, 30), row('Best per trade', 60, 2), row('Worst', -40, 4)];

const people = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((tableRow) => within(tableRow).getByRole('rowheader').textContent);

describe('general managers table', () => {
  it('ranks by PAV +/− first, highest first', () => {
    render(<GeneralManagersTable rows={rows} />);
    expect(people()).toEqual(['Most in all', 'Best per trade', 'Worst']);
    expect(screen.getByRole('columnheader', { name: /PAV/u })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
  });

  it('sorts by per trade, then flips it on a second press', () => {
    render(<GeneralManagersTable rows={rows} />);
    fireEvent.click(screen.getByRole('button', { name: /Per trade/u }));
    expect(people()).toEqual(['Best per trade', 'Most in all', 'Worst']);
    expect(screen.getByRole('columnheader', { name: /Per trade/u })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
    expect(screen.getByRole('columnheader', { name: /PAV/u })).not.toHaveAttribute('aria-sort');
    fireEvent.click(screen.getByRole('button', { name: /Per trade/u }));
    expect(people()).toEqual(['Worst', 'Most in all', 'Best per trade']);
    expect(screen.getByRole('columnheader', { name: /Per trade/u })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
  });

  it('says the new order when a sort changes it, in words a screen reader reads cleanly', () => {
    const { container } = render(<GeneralManagersTable rows={rows} />);
    const status = container.querySelector('[aria-live="polite"]');
    expect(status).toHaveTextContent('General managers of football, by PAV net, highest first.');
    expect(screen.getByRole('button', { name: 'PAV net' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'PAV net' }));
    expect(status).toHaveTextContent('General managers of football, by PAV net, lowest first.');
    fireEvent.click(screen.getByRole('button', { name: 'Per trade' }));
    expect(status).toHaveTextContent('General managers of football, by Per trade, highest first.');
  });

  it('stars both numbers of a person with a trade not fully valued', () => {
    render(<GeneralManagersTable rows={[{ ...rows[0]!, provisional: true }, rows[2]!]} />);
    const [starred, plain] = screen.getAllByRole('row').slice(1);
    expect(within(starred!).getAllByText(', part not valued yet')).toHaveLength(2);
    expect(starred).toHaveTextContent('+90.0*');
    expect(plain!.textContent).not.toContain('*');
  });

  it('reads the full club name where a phone shows the short one', () => {
    render(<GeneralManagersTable rows={[{ ...rows[0]!, club: 'Brisbane Lions' }]} />);
    const cell = screen.getAllByRole('cell')[1]!;
    expect(cell).toHaveTextContent('Brisbane Lions');
    expect(within(cell).getByText('BRI')).toHaveAttribute('aria-hidden', 'true');
  });
});
