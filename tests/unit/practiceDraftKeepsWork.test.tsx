import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import type { PracticeDraftPlayer } from '@/lib/draft/practiceDraftEngine';

const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD'];
const players = Array.from({ length: 200 }, (_, index) => ({
  id: `p${index}`,
  name: `Player ${index}`,
  club: 'Carlton',
  position: POSITIONS[index % POSITIONS.length],
  rank: index + 1,
  overall: 200 - index,
  games: 20,
})) satisfies PracticeDraftPlayer[];

const open = () => render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Answers the open question; the answer reaches the draft a tick later. */
const answer = (name: string) => act(async () => press(name));
const start = () => {
  press('4 teams');
  press('Start practice draft');
};
const isDrafting = () => screen.queryByRole('button', { name: 'Reset' }) !== null;

describe('practice draft keeps your work', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('asks before Reset deletes a draft', async () => {
    open();
    start();
    press('Reset');
    expect(screen.getByRole('alertdialog', { name: 'Reset this practice draft?' })).toBeVisible();
    await answer('Cancel');
    expect(isDrafting()).toBe(true);
    press('Reset');
    await answer('Reset draft');
    expect(isDrafting()).toBe(false);
  });

  it('asks before starting over an unfinished draft, and resumes it with My Sheet still on', async () => {
    const first = open();
    start();
    press('Save Player 5 to cheat sheet');
    press(/^My Sheet/);
    first.unmount();

    open();
    press('Start practice draft');
    expect(screen.getByRole('alertdialog', { name: 'Start a new practice draft?' })).toBeVisible();
    await answer('Cancel');
    press('Resume draft');
    expect(screen.getByRole('button', { name: /^My Sheet/, pressed: true })).toBeVisible();
  });

  it('opens the last finished report again, leaving a draft in progress alone', () => {
    const first = open();
    start();
    for (let turn = 0; turn < 40 && isDrafting(); turn += 1) {
      const auto = screen.queryByRole('button', { name: 'Auto-pick' });
      fireEvent.click(auto ?? screen.getByRole('button', { name: 'Sim to my pick' }));
    }
    const report = screen.getByRole('heading', { level: 1 }).textContent;
    expect(report).toMatch(/^Ranked #/);
    press('Draft again');
    first.unmount();

    const second = open();
    press('Open report');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(report!);
    press('Back to setup');
    expect(screen.getByRole('button', { name: 'Resume draft' })).toBeVisible();
    second.unmount();
    open();
    expect(screen.getByRole('button', { name: 'Resume draft' })).toBeVisible();
  });
});
