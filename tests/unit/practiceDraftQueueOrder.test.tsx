import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import { usePracticeDraftState } from '@/components/draft/practice/usePracticeDraftState';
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

const ids = (list: PracticeDraftPlayer[]) => list.map((player) => player.id);

describe('practice draft queue and cheat sheet order', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  /** On the clock at pick 12, with a player a bot has just drafted between two queued ones. */
  function queueAroundADraftedPlayer() {
    const { result } = renderHook(() => usePracticeDraftState(players));
    act(() => {
      result.current.handleSelectTeamCount(4);
      result.current.setUserSlotChoice(4);
      result.current.setPickSeconds(30);
      result.current.setSoundEnabled(false);
    });
    act(() => result.current.startDraft());
    act(() => result.current.handleSimToUserTurn());
    act(() => result.current.handleUserDraft(players[150]));
    act(() => result.current.handleUserDraft(players[151]));
    act(() => result.current.handleSimToUserTurn());

    const drafted = result.current.draftState!.picks.at(-1)!.player.id;
    act(() => {
      result.current.toggleQueue('p100');
      result.current.toggleQueue(drafted);
      result.current.toggleQueue('p101');
    });
    expect(ids(result.current.queuedPlayers)).toEqual(['p100', 'p101']);
    return { result, drafted };
  }

  it('moves a queued player past one a bot has drafted, and Undo still brings that one back', () => {
    const { result, drafted } = queueAroundADraftedPlayer();

    act(() => result.current.moveQueueItem('p101', -1));
    expect(ids(result.current.queuedPlayers)).toEqual(['p101', 'p100']);

    act(() => result.current.moveQueueItem('p101', -1));
    expect(ids(result.current.queuedPlayers)).toEqual(['p101', 'p100']);

    act(() => result.current.handleUndoLastPick());
    expect(ids(result.current.queuedPlayers)).toEqual(['p101', drafted, 'p100']);
  });

  it('auto-picks in the new queue order', () => {
    const { result } = queueAroundADraftedPlayer();
    act(() => result.current.moveQueueItem('p100', 1));

    for (let second = 0; second < 30; second += 1) act(() => vi.advanceTimersByTime(1000));

    const userPicks = result.current.draftState!.teams.find((team) => team.isUser)!.picks;
    expect(userPicks.at(-1)!.player.id).toBe('p101');
  });

  it('moves a cheat sheet player past one no longer in the player pool', () => {
    window.localStorage.setItem(
      'statly_practice_cheat_sheet_v1',
      JSON.stringify(['p1', 'retired', 'p2'])
    );
    const { result } = renderHook(() => usePracticeDraftState(players));

    act(() => result.current.moveCheatSheetItem('p2', -1));

    expect(ids(result.current.cheatSheetPlayers)).toEqual(['p2', 'p1']);
  });

  it('names the reorder and remove buttons for the list they are in', () => {
    window.localStorage.setItem('statly_practice_cheat_sheet_v1', JSON.stringify(['p1', 'p2']));
    render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
    fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));
    for (const queueButton of screen.getAllByRole('button', { name: '+Q' }).slice(0, 2)) {
      fireEvent.click(queueButton);
    }
    const rail = within(screen.getByRole('complementary'));
    const rowNames = () => rail.getAllByRole('listitem').map((row) => row.textContent);

    fireEvent.click(rail.getByRole('button', { name: 'Queue (2)' }));
    expect(rail.getByRole('button', { name: 'Move Player 0 up' })).toBeDisabled();
    fireEvent.click(rail.getByRole('button', { name: 'Move Player 0 down' }));
    expect(rowNames()[0]).toContain('Player 1');
    fireEvent.click(rail.getByRole('button', { name: 'Remove Player 1 from queue' }));
    expect(rowNames()).toHaveLength(1);

    fireEvent.click(rail.getByRole('button', { name: 'Sheet (2)' }));
    expect(rail.getByRole('button', { name: 'Move Player 2 down in cheat sheet' })).toBeDisabled();
    fireEvent.click(rail.getByRole('button', { name: 'Move Player 2 up in cheat sheet' }));
    expect(rowNames()[0]).toContain('Player 2');
    fireEvent.click(rail.getByRole('button', { name: 'Remove Player 2 from cheat sheet' }));
    expect(rowNames()).toHaveLength(1);
  });
});
