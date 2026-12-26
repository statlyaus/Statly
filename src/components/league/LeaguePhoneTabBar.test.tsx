import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LeaguePhoneTabBar } from './LeaguePhoneTabBar';
import { groupLeagueTabs, type Tab } from './leagueTabModel';

const tabs: Tab[] = [
  { id: 'overview', name: 'Overview' },
  { id: 'players', name: 'Players' },
  { id: 'teams', name: 'Teams' },
  { id: 'lineup', name: 'My Team' },
  { id: 'matchups', name: 'Matchups' },
  { id: 'standings', name: 'Standings' },
  { id: 'trades', name: 'Trades', badge: 2, badgeLabel: 'pending' },
  { id: 'waivers', name: 'Waivers' },
  { id: 'draft', name: 'Draft' },
  { id: 'social', name: 'Chat', badge: 3, href: '/leagues/league-1/social' },
  { id: 'team-settings', name: 'Team settings' },
];
const tabGroups = groupLeagueTabs(tabs);

function setPhone(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('width <'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function barNames(): string[] {
  const bar = screen.getByRole('navigation', { name: 'League tabs' });
  return within(bar)
    .getAllByRole('button')
    .map((button) => button.lastElementChild?.textContent ?? '');
}

describe('LeaguePhoneTabBar', () => {
  beforeEach(() => {
    setPhone(true);
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows four sections and More, and swaps them before the draft', () => {
    const { rerender } = render(
      <LeaguePhoneTabBar activeTab="lineup" tabGroups={tabGroups} onTabChange={vi.fn()} />
    );
    expect(barNames()).toEqual(['Overview', 'My Team', 'Matchups', 'Waivers', 'More']);
    expect(screen.getByRole('button', { name: 'My Team' })).toHaveAttribute('aria-current', 'page');

    rerender(
      <LeaguePhoneTabBar activeTab="draft" tabGroups={tabGroups} onTabChange={vi.fn()} preDraft />
    );
    expect(barNames()).toEqual(['Overview', 'Players', 'Draft', 'Teams', 'More']);
  });

  it('opens the other sections under More, counts what is waiting, and closes on a choice', async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    render(
      <LeaguePhoneTabBar activeTab="trades" tabGroups={tabGroups} onTabChange={onTabChange} />
    );

    const more = screen.getByRole('button', { name: /5 new.*More/ });
    expect(more).toHaveAttribute('aria-current', 'page');
    await user.click(more);

    const sheet = screen.getByRole('dialog', { name: 'More' });
    expect(within(sheet).queryByText('Waivers')).not.toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: /Chat/ })).toHaveAttribute(
      'href',
      '/leagues/league-1/social'
    );
    expect(within(sheet).getByRole('button', { name: /Trades/ })).toHaveAttribute(
      'aria-current',
      'page'
    );

    await user.click(within(sheet).getByRole('button', { name: 'Standings' }));
    expect(onTabChange).toHaveBeenCalledWith('standings');
    expect(screen.queryByRole('dialog', { name: 'More' })).not.toBeInTheDocument();
  });

  it('steps aside while a keyboard shrinks the page, and comes back when it closes', () => {
    const resizeTo = (height: number) =>
      act(() => {
        vi.stubGlobal('innerHeight', height);
        window.dispatchEvent(new Event('resize'));
      });
    vi.stubGlobal('innerHeight', 750);
    render(
      <>
        <input aria-label="Search" />
        <LeaguePhoneTabBar activeTab="overview" tabGroups={tabGroups} onTabChange={vi.fn()} />
      </>
    );
    const bar = screen.getByRole('navigation', { name: 'League tabs' });

    resizeTo(690); // The address bar slid back in.
    expect(bar).toBeVisible();
    resizeTo(420); // Another app took half the screen.
    expect(bar).toBeVisible();
    resizeTo(750);
    screen.getByLabelText('Search').focus();
    resizeTo(420);
    expect(bar).not.toBeVisible();
    expect(bar).not.toHaveAttribute('data-phone-tab-bar');
    resizeTo(750);
    expect(bar).toBeVisible();
  });

  it('keeps the sheet shut on a wider screen, which has its own menu', async () => {
    setPhone(false);
    const user = userEvent.setup();
    render(<LeaguePhoneTabBar activeTab="overview" tabGroups={tabGroups} onTabChange={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /More/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
