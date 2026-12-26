import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { LeagueTabNav } from '@/components/league/LeagueTabNav';
import {
  getSocialTabHref,
  getTabOptionLabel,
  groupLeagueTabs,
} from '@/components/league/leagueTabModel';
import { StandingsRace } from '@/components/league/standings/StandingsRace';
import type { StandingsData } from '@/components/league/standings/standingsFormat';

describe('Wave 6 HIG regressions', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  describe('LeagueTabNav and leagueTabModel', () => {
    it('formats badge labels accurately for pending trades and unread social tabs', () => {
      expect(
        getTabOptionLabel({ id: 'trades', name: 'Trades', badge: 2, badgeLabel: 'pending' })
      ).toBe('Trades (2 pending)');
      expect(
        getTabOptionLabel({ id: 'social', name: 'Chat', badge: 3, badgeLabel: 'unread' })
      ).toBe('Chat (3 unread)');
    });

    it('renders social destinations as links in the More menu and exposes sr-only badge labels', async () => {
      const user = userEvent.setup();
      const tabGroups = groupLeagueTabs([
        { id: 'overview', name: 'Overview' },
        { id: 'trades', name: 'Trades', badge: 2, badgeLabel: 'pending' },
        {
          id: 'social',
          name: 'Chat',
          badge: 4,
          badgeLabel: 'unread',
          href: getSocialTabHref('league-1', 'social'),
        },
      ]);

      render(<LeagueTabNav activeTab="overview" tabGroups={tabGroups} onTabChange={vi.fn()} />);

      const tradesButton = screen.getByRole('button', { name: /Trades/i });
      expect(tradesButton).toHaveTextContent('2 pending');

      const moreButton = await screen.findByRole('button', { name: /More/i });
      expect(moreButton).toHaveTextContent('4 unread');
      await user.click(moreButton);

      const chatLink = screen.getByRole('menuitem', { name: /Chat/i });
      expect(chatLink).toHaveAttribute('href', '/leagues/league-1/social');
      expect(chatLink).toHaveTextContent('4 unread');
    });
  });

  describe('StandingsRace', () => {
    it('uses clean tick steps and a distinct diamond marker for your team', async () => {
      const user = userEvent.setup();
      const data: StandingsData = {
        regularSeasonRounds: 23,
        completedRounds: [1, 2, 3],
        liveRound: null,
        finalsTeams: 4,
        viewerMemberId: 'team-1',
        teams: [
          {
            memberId: 'team-1',
            teamName: 'Your Squad',
            teamLogoUrl: null,
            rank: 1,
            movement: 0,
            played: 3,
            wins: 3,
            losses: 0,
            draws: 0,
            categoryWins: 20,
            categoryLosses: 7,
            categoryDraws: 0,
            draftSlot: 1,
            winPct: 1,
            categoryWinPct: 20 / 27,
            gamesBack: 0,
            streak: { result: 'W', count: 3 },
            form: ['W', 'W', 'W'],
            bestRank: 1,
            worstRank: 1,
            upcoming: null,
            rankHistory: [
              { round: 1, rank: 1 },
              { round: 2, rank: 1 },
              { round: 3, rank: 1 },
            ],
            finals: null,
            results: [
              {
                round: 1,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-2',
                result: 'W',
                categoriesFor: 6,
                categoriesAgainst: 3,
                categoriesDrawn: 0,
              },
              {
                round: 2,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-2',
                result: 'W',
                categoriesFor: 7,
                categoriesAgainst: 2,
                categoriesDrawn: 0,
              },
              {
                round: 3,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-2',
                result: 'W',
                categoriesFor: 7,
                categoriesAgainst: 2,
                categoriesDrawn: 0,
              },
            ],
          },
          {
            memberId: 'team-2',
            teamName: 'Rivals',
            teamLogoUrl: null,
            rank: 2,
            movement: 0,
            played: 3,
            wins: 1,
            losses: 2,
            draws: 0,
            categoryWins: 10,
            categoryLosses: 17,
            categoryDraws: 0,
            draftSlot: 2,
            winPct: 1 / 3,
            categoryWinPct: 10 / 27,
            gamesBack: 2,
            streak: { result: 'L', count: 1 },
            form: ['L', 'W', 'L'],
            bestRank: 2,
            worstRank: 2,
            upcoming: null,
            rankHistory: [
              { round: 1, rank: 2 },
              { round: 2, rank: 2 },
              { round: 3, rank: 2 },
            ],
            finals: null,
            results: [
              {
                round: 1,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-1',
                result: 'L',
                categoriesFor: 3,
                categoriesAgainst: 6,
                categoriesDrawn: 0,
              },
              {
                round: 2,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-1',
                result: 'W',
                categoriesFor: 5,
                categoriesAgainst: 4,
                categoriesDrawn: 0,
              },
              {
                round: 3,
                phase: 'REGULAR',
                status: 'FINAL',
                opponentId: 'team-1',
                result: 'L',
                categoriesFor: 2,
                categoriesAgainst: 7,
                categoriesDrawn: 0,
              },
            ],
          },
        ],
        rounds: [
          { round: 1, phase: 'REGULAR', status: 'FINAL' },
          { round: 2, phase: 'REGULAR', status: 'FINAL' },
          { round: 3, phase: 'REGULAR', status: 'FINAL' },
        ],
      };

      const { container } = render(<StandingsRace data={data} />);

      // 23-round season uses multiples of 5 (0, 5, 10, 15, 20) instead of 0, 3, 6, ...
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByText('10')).toBeInTheDocument();
      expect(screen.getByText('15')).toBeInTheDocument();
      expect(screen.getByText('20')).toBeInTheDocument();
      expect(screen.queryByText('18')).not.toBeInTheDocument();

      // Your team uses a rotated diamond marker in the plot and legend
      expect(container.querySelectorAll('.rotate-45').length).toBeGreaterThanOrEqual(2);

      // Selecting another team updates aria-pressed
      const rivalsButton = screen.getByRole('button', { name: /Rivals/i });
      await user.click(rivalsButton);
      expect(rivalsButton).toHaveAttribute('aria-pressed', 'true');
    });
  });
});
