import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DraftManager from '@/components/league/DraftManager';
import type { League, LeagueMember } from '@/types/leagues';

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  fetchApi: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => routerMocks,
}));

vi.mock('@/lib/api', () => ({
  fetchApi: apiMocks.fetchApi,
}));

const league: League = {
  id: 'league-1',
  name: 'Friendly Draft League',
  code: 'DRAFT123',
  type: 'private',
  ownerId: 'owner-user',
  maxTeams: 12,
  categories: ['goals', 'tackles', 'inside50s'],
  tradeSettings: {
    tradeLimit: 10,
    tradeReview: 'none',
  },
  waiverWire: {
    waiverOrder: [],
    waiverPeriodHours: 24,
  },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
};

function buildMembers(): LeagueMember[] {
  return Array.from({ length: 4 }, (_, index) => ({
    id: `member-${index + 1}`,
    leagueId: league.id,
    userId: index === 0 ? league.ownerId : `user-${index + 1}`,
    role: index === 0 ? 'owner' : 'member',
    teamName: index === 0 ? 'Owner Team' : `Team ${index + 1}`,
    joinedAt: `2026-06-0${index + 1}T00:00:00.000Z`,
    isActive: true,
  }));
}

describe('DraftManager calendar UX', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-21T09:45:00+10:00'));
    apiMocks.fetchApi.mockResolvedValue({ success: true, data: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('uses the shared accessible schedule workspace', async () => {
    const { container } = render(
      <DraftManager league={league} members={buildMembers()} currentUserId={league.ownerId} />
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(apiMocks.fetchApi).toHaveBeenCalledWith('leagues/league-1/draft');

    expect(screen.getByText('Prepare the league draft room')).toBeInTheDocument();
    expect(screen.getByText('Draft setup preview')).toBeInTheDocument();
    expect(screen.getByText('18 roster spots per team, 4 bench')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Prepare draft settings' }));

    expect(screen.getByText('Format and clock')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Draft start time' })).toBeInTheDocument();
    expect(screen.getByLabelText('Start time')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'League time zone' })).toBeInTheDocument();
    const tomorrowChoice = screen.getByRole('button', {
      name: 'Tomorrow, 7:00 pm: schedule the draft',
    });
    expect(tomorrowChoice).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Next Saturday, 2:00 pm: schedule the draft' })
    ).toBeInTheDocument();
    fireEvent.click(tomorrowChoice);
    expect(screen.getByLabelText('Start time')).toHaveValue('19:00');
    expect(screen.getByText('Draft starts').parentElement).toHaveTextContent('7:00 pm');
    expect(screen.getByText(/Draft starts/i)).toBeInTheDocument();
    expect(container.querySelector('input[type="datetime-local"]')).not.toBeInTheDocument();
  });

  it('keeps the chosen date while the start time is blank mid-typing', async () => {
    render(
      <DraftManager
        league={{ ...league, timeZone: 'Australia/Melbourne' }}
        members={buildMembers()}
        currentUserId={league.ownerId}
      />
    );
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Prepare draft settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow, 7:00 pm: schedule the draft' }));

    const time = screen.getByLabelText('Start time');
    fireEvent.change(time, { target: { value: '' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Choose both a draft date and start time.');
    fireEvent.change(time, { target: { value: '20:10' } });

    expect(time).toHaveValue('20:10');
    expect(screen.getByText('Draft starts').parentElement).toHaveTextContent(
      'Monday 22 June 2026 at 8:10 pm'
    );
  });
});
