import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueTabNav } from '@/components/league/LeagueTabNav';
import {
  PRIMARY_LEAGUE_TAB_IDS,
  getSocialTabHref,
  groupLeagueTabs,
  partitionLeagueTabs,
  type Tab,
} from '@/components/league/leagueTabModel';
import { TeamSettingsPanel } from '@/components/league/settings/TeamSettingsPanel';
import type { League, LeagueMember } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

const FULL_LEAGUE_TABS: Tab[] = [
  { id: 'overview', name: 'Overview' },
  { id: 'teams', name: 'Teams' },
  { id: 'lineup', name: 'My Team' },
  { id: 'matchups', name: 'Matchups' },
  { id: 'standings', name: 'Standings' },
  { id: 'trades', name: 'Trades', badge: 2, badgeLabel: 'pending' },
  { id: 'waivers', name: 'Waivers' },
  { id: 'draft', name: 'Draft' },
  {
    id: 'social',
    name: 'Chat',
    badge: 3,
    badgeLabel: 'unread',
    href: getSocialTabHref('league-1', 'social'),
  },
  {
    id: 'posts',
    name: 'Posts',
    badge: 1,
    badgeLabel: 'unread',
    href: getSocialTabHref('league-1', 'posts'),
  },
  {
    id: 'activity',
    name: 'Activity',
    href: getSocialTabHref('league-1', 'activity'),
  },
  { id: 'team-settings', name: 'Team settings' },
  { id: 'league-settings', name: 'League settings' },
];

const testLeague: League = {
  id: 'league-1',
  name: 'Wave 10A League',
  code: 'WAVE10A1',
  type: 'private',
  ownerId: 'owner-1',
  maxTeams: 12,
  categories: ['goals', 'tackles', 'inside50s'],
  tradeSettings: { tradeLimit: 10, tradeReview: 'none' },
  waiverWire: { waiverOrder: [], waiverPeriodHours: 24 },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
};

describe('Wave 10A HIG: LeagueTabNav consolidation and notification preferences', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  describe('LeagueTabNav consolidation', () => {
    it('partitions league tabs into at most 6 primary tabs and grouped overflow items', () => {
      const grouped = groupLeagueTabs(FULL_LEAGUE_TABS);
      const { primaryTabs, overflowGroups } = partitionLeagueTabs(grouped);

      expect(PRIMARY_LEAGUE_TAB_IDS.length).toBeLessThanOrEqual(6);
      expect(primaryTabs.map((tab) => tab.id)).toEqual([
        'overview',
        'lineup',
        'matchups',
        'standings',
        'waivers',
        'trades',
      ]);
      expect(overflowGroups.flatMap((group) => group.tabs.map((tab) => tab.id))).toEqual([
        'draft',
        'teams',
        'social',
        'posts',
        'activity',
        'team-settings',
        'league-settings',
      ]);

      const withPlayers = groupLeagueTabs([
        ...FULL_LEAGUE_TABS,
        { id: 'players', name: 'Players' },
      ]);
      const preDraftPartition = partitionLeagueTabs(withPlayers, { preDraft: true });
      expect(preDraftPartition.primaryTabs.map((tab) => tab.id)).toEqual([
        'overview',
        'players',
        'draft',
        'teams',
        'lineup',
        'waivers',
      ]);
    });

    it('renders 6 primary tabs plus a More trigger aggregating secondary unread badges', async () => {
      const user = userEvent.setup();
      const onTabChange = vi.fn();
      const grouped = groupLeagueTabs(FULL_LEAGUE_TABS);

      render(<LeagueTabNav activeTab="overview" tabGroups={grouped} onTabChange={onTabChange} />);

      const moreButton = await screen.findByRole('button', { name: /More/i });
      const nav = screen.getByRole('navigation', { name: 'League sections' });
      const topLevelButtons = nav.querySelectorAll('button');
      // 6 primary tabs + 1 More menu button
      expect(topLevelButtons).toHaveLength(7);

      expect(screen.getByRole('button', { name: 'Overview' })).toHaveAttribute(
        'aria-current',
        'page'
      );

      expect(moreButton).toHaveTextContent('4 unread');
      expect(moreButton).not.toHaveAttribute('aria-current');

      await user.click(moreButton);
      const draftItem = screen.getByRole('menuitem', { name: 'Draft' });
      expect(draftItem).toBeInTheDocument();

      await user.click(draftItem);
      expect(onTabChange).toHaveBeenCalledWith('draft');
    });

    it('highlights the More trigger and active item when a secondary ?tab= destination is active', async () => {
      const user = userEvent.setup();
      const grouped = groupLeagueTabs(FULL_LEAGUE_TABS);

      render(<LeagueTabNav activeTab="draft" tabGroups={grouped} onTabChange={vi.fn()} />);

      const moreButton = await screen.findByRole('button', { name: /More: Draft/i });
      expect(moreButton).toHaveAttribute('aria-current', 'page');

      await user.click(moreButton);
      expect(screen.getByRole('menuitem', { name: 'Draft' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      expect(screen.getByRole('menuitem', { name: /Chat/i })).toHaveAttribute(
        'href',
        '/leagues/league-1/social'
      );
    });
  });

  describe('TeamDetailsSection notification preferences', () => {
    it('loads persisted notification preferences, toggles and saves them via PATCH, and shows honest delivery copy', async () => {
      const user = userEvent.setup();
      const onMemberChange = vi.fn();

      const memberWithPersistedPrefs: LeagueMember = {
        id: 'member-1',
        leagueId: 'league-1',
        userId: 'user-1',
        role: 'member',
        teamName: 'Dockers Crew',
        notificationSettings: {
          tradePush: false,
          waiverPush: true,
          draftReminder: false,
          scoringAlerts: true,
        },
        joinedAt: '2026-06-01T00:00:00.000Z',
        isActive: true,
      };

      authenticatedFetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            member: {
              ...memberWithPersistedPrefs,
              notificationSettings: {
                tradePush: true,
                waiverPush: false,
                draftReminder: false,
                scoringAlerts: true,
              },
            },
          },
        }),
      });

      render(
        <TeamSettingsPanel
          league={testLeague}
          currentUserId="user-1"
          currentMember={memberWithPersistedPrefs}
          onMemberChange={onMemberChange}
        />
      );

      // Reflects persisted preferences loaded on refresh
      const tradeCheckbox = screen.getByLabelText('Trade offers');
      const waiverCheckbox = screen.getByLabelText('Waiver updates');
      const draftCheckbox = screen.getByLabelText('Draft reminders');
      const lineupCheckbox = screen.getByLabelText('Lineup reminders');

      expect(tradeCheckbox).not.toBeChecked();
      expect(waiverCheckbox).toBeChecked();
      expect(draftCheckbox).not.toBeChecked();
      expect(lineupCheckbox).toBeChecked();

      expect(screen.getByLabelText('League emails')).toBeChecked();
      expect(
        screen.getByText(/Lineup reminders come only when your team needs a change/)
      ).toBeInTheDocument();

      await user.click(tradeCheckbox);
      await user.click(waiverCheckbox);
      await user.click(screen.getByRole('button', { name: 'Save team settings' }));

      await waitFor(() => {
        expect(authenticatedFetchMock).toHaveBeenCalledWith(
          '/api/leagues/league-1/members/me',
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              teamName: 'Dockers Crew',
              notificationSettings: {
                tradePush: true,
                waiverPush: false,
                draftReminder: false,
                scoringAlerts: true,
                lineupReminder: true,
              },
            }),
          },
          'user-1'
        );
      });

      expect(onMemberChange).toHaveBeenCalledWith(
        expect.objectContaining({
          notificationSettings: {
            tradePush: true,
            waiverPush: false,
            draftReminder: false,
            scoringAlerts: true,
          },
        })
      );
      expect(await screen.findByText('Team settings saved.')).toBeInTheDocument();
    });

    it('sends the league email choice only when it changed, so an old page cannot undo an unsubscribe', async () => {
      const user = userEvent.setup();
      const member: LeagueMember = {
        id: 'member-1',
        leagueId: 'league-1',
        userId: 'user-1',
        role: 'member',
        teamName: 'Dockers Crew',
        joinedAt: '2026-06-01T00:00:00.000Z',
        isActive: true,
      };
      const saved = (emailNotifications: boolean) => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            member: {
              ...member,
              notificationSettings: {
                tradePush: true,
                waiverPush: true,
                draftReminder: true,
                scoringAlerts: true,
                emailNotifications,
              },
            },
          },
        }),
      });
      const sentEmailChoice = (call: number) =>
        (
          JSON.parse(authenticatedFetchMock.mock.calls[call][1].body as string) as {
            notificationSettings: { emailNotifications?: boolean };
          }
        ).notificationSettings.emailNotifications;
      authenticatedFetchMock.mockReset();
      // The coach unsubscribed from an email after this page loaded.
      authenticatedFetchMock.mockResolvedValue(saved(false));

      render(
        <TeamSettingsPanel league={testLeague} currentUserId="user-1" currentMember={member} />
      );
      const save = screen.getByRole('button', { name: 'Save team settings' });
      await user.click(save);

      await waitFor(() => expect(screen.getByLabelText('League emails')).not.toBeChecked());
      expect(sentEmailChoice(0)).toBeUndefined();

      await user.click(screen.getByLabelText('League emails'));
      await user.click(save);
      await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(2));
    });

    it('shows why the server refused the chat notification settings', async () => {
      const user = userEvent.setup();
      authenticatedFetchMock.mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          success: false,
          error: { code: 'FORBIDDEN', message: 'League membership is required' },
        }),
      });
      const member: LeagueMember = {
        id: 'member-1',
        leagueId: 'league-1',
        userId: 'user-1',
        role: 'member',
        teamName: 'Dockers Crew',
        joinedAt: '2026-06-01T00:00:00.000Z',
        isActive: true,
      };
      render(
        <TeamSettingsPanel league={testLeague} currentUserId="user-1" currentMember={member} />
      );

      await user.click(screen.getByRole('button', { name: 'Save preferences' }));

      expect(await screen.findByText('League membership is required')).toBeInTheDocument();
    });
  });
});
