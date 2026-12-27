import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RosterCorrectionPanel } from '@/components/league/settings/RosterCorrectionPanel';
import { getActivityPresentation } from '@/components/league/social/ActivityPanel';
import { fetchApi } from '@/lib/api';

vi.mock('@/lib/api', () => ({ fetchApi: vi.fn() }));

const api = vi.mocked(fetchApi);
const row = (id: string, name: string, status: object) => ({ id, name, status });
const PLAYERS = [
  row('p1', 'Sam Smith', { kind: 'owned', memberId: 'm1', teamName: 'Team A' }),
  row('p2', 'Sid Smith', { kind: 'yours' }),
  row('p3', 'Sol Smith', { kind: 'free_agent' }),
];
let options: object;
let save: () => unknown;

beforeEach(() => {
  options = {
    capacity: 2,
    teams: [
      { memberId: 'm1', teamName: 'Team A', count: 1 },
      { memberId: 'm2', teamName: 'Team B', count: 1 },
      { memberId: 'm3', teamName: 'Team C', count: 2 },
    ],
  };
  save = () => ({ success: true });
  api.mockReset();
  api.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') return save();
    return { data: path.includes('player-pool') ? { players: PLAYERS } : options };
  });
});

const sent = () => api.mock.calls.filter(([, init]) => init?.method === 'POST');
async function choosePlayer(name: RegExp) {
  render(<RosterCorrectionPanel leagueId="l1" />);
  fireEvent.change(await screen.findByLabelText('Player'), { target: { value: 'smith' } });
  fireEvent.click(await screen.findByRole('button', { name }));
}
async function moveTo(memberId: string) {
  fireEvent.change(screen.getByLabelText('Move to'), { target: { value: memberId } });
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong player' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move player' }));
  return screen.findByRole('alertdialog');
}

describe('fixing a roster', () => {
  it('sends the move once confirmed, with where the player was seen', async () => {
    await choosePlayer(/^Sam Smith/);
    expect(screen.getByRole('option', { name: /^Team C \(full/ })).toBeDisabled();
    expect(screen.queryByRole('option', { name: /^Team A/ })).toBeNull();

    const question = await moveTo('m2');
    expect(question).toHaveTextContent('Sam Smith leaves Team A for Team B');
    expect(sent()).toHaveLength(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Move player' }).at(-1)!);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Sam Smith is now on Team B.')
    );
    expect(JSON.parse(String(sent()[0]![1]!.body))).toEqual({
      playerId: 'p1',
      fromMemberId: 'm1',
      toMemberId: 'm2',
      reason: 'Wrong player',
    });
  });

  it('keeps what was typed and gives the reason when the move is refused', async () => {
    save = () => {
      throw Object.assign(new Error('Sol Smith has changed teams since you looked.'), {
        status: 409,
      });
    };
    await choosePlayer(/^Sol Smith/);
    expect(screen.getByLabelText('Move to')).toHaveFocus();
    expect(screen.queryByRole('option', { name: /^Waivers/ })).toBeNull();
    await moveTo('m1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Move player' }).at(-1)!);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Nothing was moved. Sol Smith has changed teams since you looked.'
      )
    );
    expect(screen.getByLabelText('Reason')).toHaveValue('Wrong player');
  });

  it('does not claim that nothing moved when the answer was lost', async () => {
    save = () => {
      throw new Error('Failed to fetch');
    };
    await choosePlayer(/^Sam Smith/);
    await moveTo('m2');
    fireEvent.click(screen.getAllByRole('button', { name: 'Move player' }).at(-1)!);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('We could not tell if Sam Smith moved.')
    );
  });

  it('labels the league post a commissioner change, whatever the reason says', () => {
    for (const post of [
      'Commissioner Owners moved Sam from Team A to Team B. Reason: Traded by mistake',
      'Commissioner Owners undid pick 2: Team A had drafted Sam.',
    ]) {
      expect(getActivityPresentation(post).label).toBe('Commissioner change');
    }
  });

  it('does not offer the commissioner’s own players, or anything while moves are closed', async () => {
    render(<RosterCorrectionPanel leagueId="l1" />);
    fireEvent.change(await screen.findByLabelText('Player'), { target: { value: 'smith' } });
    expect(await screen.findByRole('button', { name: /^Sid Smith/ })).toBeDisabled();

    options = { ...options, closedReason: 'Opens after the draft.' };
    render(<RosterCorrectionPanel leagueId="l2" />);
    expect(await screen.findByText('Opens after the draft.')).toBeInTheDocument();
  });
});
