import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DraftManager from '@/components/league/DraftManager';
import type { League, LeagueMember } from '@/types/leagues';

const apiMocks = vi.hoisted(() => ({ fetchApi: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/api', () => ({ fetchApi: apiMocks.fetchApi }));

const league = {
  id: 'league-1',
  name: 'Friendly League',
  ownerId: 'user-1',
  maxTeams: 12,
  categories: ['goals'],
  status: 'preseason',
} as unknown as League;

const members = ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((teamName, index) => ({
  id: `m${index + 1}`,
  leagueId: league.id,
  userId: `user-${index + 1}`,
  role: index === 0 ? 'OWNER' : 'MANAGER',
  teamName,
  joinedAt: '2026-06-01T00:00:00.000Z',
  isActive: true,
})) as unknown as LeagueMember[];

const team = (id: string) => ({
  id,
  teamName: members.find((member) => member.id === id)?.teamName ?? id,
});
const ORDER_PATH = 'leagues/league-1/draft/order';

let draft: Record<string, unknown>;
let saveOrder: (body: Record<string, unknown>) => Promise<unknown>;

beforeEach(() => {
  draft = {
    id: 'draft-1',
    status: 'SCHEDULED',
    startAt: '2026-08-15T09:00:00.000Z',
    createdAt: '2026-08-01T00:00:00.000Z',
    pickOrder: 'random',
    order: ['m3', 'm1', 'm4', 'm2'].map(team),
  };
  apiMocks.fetchApi.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === ORDER_PATH) return saveOrder(JSON.parse(String(init?.body)));
    if (path === 'leagues/league-1/draft') return { success: true, data: { draft } };
    return { success: true, data: {} };
  });
});
afterEach(() => vi.clearAllMocks());

async function renderFor(userId = 'user-1') {
  render(<DraftManager league={league} members={members} currentUserId={userId} />);
  await screen.findByRole('button', { name: 'Enter draft room' });
}

const shownOrder = () =>
  within(screen.getByRole('list', { name: 'Draft order' }))
    .getAllByRole('listitem')
    .map((row) => /Alpha|Bravo|Charlie|Delta/u.exec(row.textContent ?? '')?.[0]);
const savedBodies = () =>
  apiMocks.fetchApi.mock.calls
    .filter(([path]) => path === ORDER_PATH)
    .map(([, init]) => [init.method, JSON.parse(init.body)]);

describe('the order of a created draft', () => {
  it('shows the commissioner the saved order and saves a move', async () => {
    saveOrder = async (body) => ({
      success: true,
      data: { pickOrder: 'manual', order: (body.memberIds as string[]).map(team) },
    });
    await renderFor();
    expect(shownOrder()).toEqual(['Charlie', 'Alpha', 'Delta', 'Bravo']);
    expect(screen.getByText(/takes a random place/u)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move Alpha up in draft order' }));

    expect(shownOrder()).toEqual(['Alpha', 'Charlie', 'Delta', 'Bravo']);
    expect(await screen.findByText(/goes last/u)).toBeInTheDocument();
    expect(savedBodies()).toEqual([
      ['PUT', { draftId: 'draft-1', memberIds: ['m1', 'm3', 'm4', 'm2'] }],
    ]);
  });

  it('asks the server for a random order, and takes no other change while it saves', async () => {
    let finish!: (value: unknown) => void;
    saveOrder = () => new Promise((resolve) => (finish = resolve));
    await renderFor();

    const randomise = screen.getByRole('button', { name: 'Randomise' });
    fireEvent.click(randomise);
    expect(randomise).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(randomise);
    fireEvent.click(screen.getByRole('button', { name: 'Move Alpha up in draft order' }));
    await act(async () =>
      finish({
        success: true,
        data: { pickOrder: 'random', order: ['m2', 'm4', 'm1', 'm3'].map(team) },
      })
    );

    expect(savedBodies()).toEqual([['PUT', { draftId: 'draft-1', randomise: true }]]);
    expect(shownOrder()).toEqual(['Bravo', 'Delta', 'Alpha', 'Charlie']);
    expect(screen.getByRole('status')).toHaveTextContent('Draft order randomised.');
    expect(randomise).not.toHaveAttribute('aria-disabled');
  });

  it('says why a change was refused and shows the order the league has now', async () => {
    saveOrder = async () => {
      draft = { ...draft, order: ['m3', 'm1', 'm2'].map(team) };
      throw new Error('A team has joined or left the draft.');
    };
    await renderFor();

    fireEvent.click(screen.getByRole('button', { name: 'Move Alpha up in draft order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A team has joined or left');
    await waitFor(() => expect(shownOrder()).toEqual(['Charlie', 'Alpha', 'Bravo']));
  });

  it('is offered only to commissioners, and only until the draft starts', async () => {
    await renderFor('user-2');
    expect(screen.queryByRole('button', { name: 'Randomise' })).toBeNull();
  });

  it('is closed once the draft has started', async () => {
    draft.status = 'LIVE';
    await renderFor();
    expect(screen.queryByRole('button', { name: 'Randomise' })).toBeNull();
  });
});
