// cspell:words Bazza Bontempelli Daicos MIGR Tommo
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
}));

const navigationMocks = vi.hoisted(() => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

const fetchApiMock = vi.hoisted(() => vi.fn());

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: authMocks.useAuth,
}));

vi.mock('next/navigation', () => ({
  useRouter: navigationMocks.useRouter,
  useSearchParams: navigationMocks.useSearchParams,
}));

vi.mock('@/lib/api', () => ({ fetchApi: fetchApiMock }));

import JoinLeaguePage from '../../src/app/(app)/leagues/join/page';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const SAMPLE_PREVIEW = {
  success: true,
  data: {
    leagueName: 'Bayside Ballers',
    inviteCode: 'MIGR1234',
    maxTeams: 10,
    memberCount: 2,
    openSpots: 8,
    joinStatus: 'open',
    scoringMode: 'H2H_MOST_CATEGORIES',
    leagueFormat: 'STANDARD',
    categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
    categoryDirections: Object.fromEntries(
      REAL_DATA_NINE_CATEGORY_PRESET.map((k) => [k, 'HIGH_WINS'])
    ),
    presetName: 'Statly Standard',
    draftDate: '2027-03-01T09:00:00.000Z',
    timeZone: 'Australia/Melbourne',
    slots: [
      {
        id: 'slot-1',
        teamName: 'Bontempelli FC',
        placeholderCoach: 'Bazza',
        prevFinishRank: 1,
        legacyBadge: 'REIGNING_PREMIER',
        status: 'UNCLAIMED',
      },
      {
        id: 'slot-2',
        teamName: 'Spoon Collectors',
        placeholderCoach: 'Tommo',
        prevFinishRank: 10,
        legacyBadge: 'WOODEN_SPOON',
        status: 'CLAIMED',
      },
    ],
  },
};

describe('JoinLeaguePage invite preview and imported team claim', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    navigationMocks.useRouter.mockReturnValue({ push: vi.fn(), replace: vi.fn() });
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_PREVIEW,
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows the league before sign-in and carries the chosen team through login', async () => {
    authMocks.useAuth.mockReturnValue({ user: null, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'migr-1234' }));

    render(<JoinLeaguePage />);

    expect(await screen.findByText('Bayside Ballers')).toBeInTheDocument();
    expect(
      screen.getByText('2 of 10 teams joined · 9 categories (Statly Standard)')
    ).toBeInTheDocument();
    expect(screen.getByText(/Mon, 1 Mar, 8:00 pm AEDT/i)).toBeInTheDocument();
    expect(screen.getByText('#1 Bontempelli FC')).toBeInTheDocument();
    expect(screen.getByText('#10 Spoon Collectors')).toBeInTheDocument();
    expect(screen.getByText(/Win more stat categories than they do/)).toBeInTheDocument();
    expect(screen.getByText(/no live scores during a game/)).toBeInTheDocument();
    expect(screen.getByText(/Reigning premier/i)).toBeInTheDocument();
    expect(screen.getByText(/Wooden spoon/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Claim Bontempelli FC/i }));

    // Changing their mind takes the name back too, or joining would still claim that team.
    fireEvent.click(screen.getByRole('button', { name: /Bontempelli FC/ }));
    expect(screen.getByRole('link', { name: /Log in/i })).not.toHaveAttribute(
      'href',
      expect.stringContaining('Bontempelli')
    );
    fireEvent.click(screen.getByRole('button', { name: /Claim Bontempelli FC/i }));

    const loginHref = screen.getByRole('link', { name: /Log in/i }).getAttribute('href') ?? '';
    const loginUrl = new URL(loginHref, 'https://statly.test');
    const nextUrl = new URL(loginUrl.searchParams.get('next') ?? '', 'https://statly.test');
    expect(nextUrl.searchParams.get('code')).toBe('MIGR1234');
    expect(nextUrl.searchParams.get('slot')).toBe('slot-1');
    expect(nextUrl.searchParams.get('team')).toBe('Bontempelli FC');
  });

  it('submits the chosen team when a signed-in manager joins under a new name', async () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'bazza-1' }, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(
      new URLSearchParams({ code: 'MIGR1234', slot: 'slot-1', team: 'Bontempelli FC' })
    );
    fetchApiMock.mockResolvedValue({
      data: {
        league: { id: 'league-1', name: 'Bayside Ballers', code: 'MIGR1234' },
      },
    });

    render(<JoinLeaguePage />);

    await waitFor(() => expect(screen.getByText('Bayside Ballers')).toBeInTheDocument());

    // Invitee tweaks spelling of their pre-loaded team name while keeping the slot claim
    fireEvent.change(screen.getByLabelText('Team name'), {
      target: { value: 'Bontempelli Athletic' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Claim Bontempelli FC and join' }));
    });

    expect(fetchApiMock).toHaveBeenCalledWith(
      'leagues/join',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          code: 'MIGR1234',
          teamName: 'Bontempelli Athletic',
          migrationSlotId: 'slot-1',
        }),
      })
    );
  });

  it('shows what is left when someone else has just taken the team', async () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'bazza-1' }, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(
      new URLSearchParams({ code: 'MIGR1234', slot: 'slot-1', team: 'Bontempelli FC' })
    );
    fetchApiMock.mockRejectedValue(new Error('That team has already been claimed.'));
    render(<JoinLeaguePage />);
    await screen.findByRole('button', { name: 'Claim Bontempelli FC' });

    const taken = structuredClone(SAMPLE_PREVIEW);
    taken.data.slots[0].status = 'CLAIMED';
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: true,
      json: async () => taken,
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Claim Bontempelli FC and join' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('already been claimed');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Claim Bontempelli FC' })).toBeNull()
    );
    expect(screen.getByRole('button', { name: 'Join league' })).toBeInTheDocument();
  });

  it('renders Unscheduled when the invited league has no draft date yet', async () => {
    authMocks.useAuth.mockReturnValue({ user: null, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'MIGR1234' }));
    const unscheduled = structuredClone(SAMPLE_PREVIEW);
    unscheduled.data.draftDate = null as unknown as string;
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => unscheduled,
    } as Response);

    render(<JoinLeaguePage />);

    expect(await screen.findByText('Bayside Ballers')).toBeInTheDocument();
    expect(screen.getByText('Unscheduled')).toBeInTheDocument();
  });
});
