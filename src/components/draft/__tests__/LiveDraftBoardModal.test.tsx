import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import LiveDraftBoardModal from '@/components/draft/LiveDraftBoardModal';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftParticipant, DraftPick, DraftState } from '@/types/draft';

const PARTICIPANTS: DraftParticipant[] = [
  {
    id: 'm2',
    userId: 'u2',
    displayName: 'Bravo Manager',
    teamName: 'Bravo FC',
    draftOrder: 2,
    isOnline: true,
    lastSeen: new Date('2026-06-01T10:00:00.000Z'),
    isCurrentTurn: false,
  },
  {
    id: 'm1',
    userId: 'u1',
    displayName: 'Alpha Manager',
    teamName: 'Alpha FC',
    draftOrder: 1,
    isOnline: true,
    lastSeen: new Date('2026-06-01T10:00:00.000Z'),
    isCurrentTurn: false,
  },
  {
    id: 'm3',
    userId: 'u3',
    displayName: 'Charlie Manager',
    teamName: 'Charlie FC',
    draftOrder: 3,
    isOnline: true,
    lastSeen: new Date('2026-06-01T10:00:00.000Z'),
    isCurrentTurn: true,
  },
];

const POSITION_LIMITS: DraftPositionLimits = {
  DEF: 2,
  MID: 2,
  RUC: 1,
  FWD: 2,
  BENCH: 2,
};

function makeDraft(overrides: Partial<DraftState> = {}): DraftState {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    name: 'Test AFL League',
    status: 'LIVE',
    currentPick: 4,
    totalPicks: 9,
    round: 2,
    direction: 'REVERSE',
    participants: PARTICIPANTS,
    pickOwnerships: [
      // Round 3, slot 1 (Alpha FC's column) is owned by Charlie FC
      { round: 3, originalSlot: 1, ownerMemberId: 'm3' },
      // Round 2, slot 3 (Charlie FC's column, overall pick 4, currently on the clock) is owned by Alpha FC
      { round: 2, originalSlot: 3, ownerMemberId: 'm1' },
    ],
    picks: [],
    availablePlayers: [],
    settings: {
      name: 'Test AFL League',
      leagueId: 'league-1',
      leagueSize: 3,
      draftType: 'SNAKE',
      timePerPick: 60,
      timeZone: 'Australia/Melbourne',
      enableReminders: true,
      allowTrades: true,
      pauseOnDisconnect: false,
      maxPauseDuration: 600,
    },
    createdAt: new Date('2026-06-01T09:00:00.000Z'),
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
    lastActivity: new Date('2026-06-01T10:00:00.000Z'),
    ...overrides,
  };
}

const PICKS: DraftPick[] = [
  {
    id: 'pick-1',
    overall: 1,
    round: 1,
    slot: 1,
    player: {
      id: 'p1',
      name: 'Nick Daicos',
      position: 'DEF/MID',
      club: 'Collingwood',
      isAvailable: false,
    },
    member: {
      id: 'm1',
      userId: 'u1',
      displayName: 'Alpha Manager',
      teamName: 'Alpha FC',
    },
    auto: false,
    isKeeper: true,
    madeAt: new Date('2026-06-01T10:00:00.000Z'),
  },
  {
    id: 'pick-2',
    overall: 2,
    round: 1,
    slot: 2,
    player: {
      id: 'p2',
      name: 'Max Gawn',
      position: 'RUC',
      club: 'Melbourne',
      isAvailable: false,
    },
    // Traded pick: slot 2 (Bravo FC's column) was picked by Charlie FC
    member: {
      id: 'm3',
      userId: 'u3',
      displayName: 'Charlie Manager',
      teamName: 'Charlie FC',
    },
    auto: false,
    madeAt: new Date('2026-06-01T10:01:00.000Z'),
  },
  {
    id: 'pick-3',
    overall: 3,
    round: 1,
    slot: 3,
    player: {
      id: 'p3',
      name: 'Marcus Bontempelli',
      position: 'MID',
      club: 'Western Bulldogs',
      isAvailable: false,
    },
    member: {
      id: 'm3',
      userId: 'u3',
      displayName: 'Charlie Manager',
      teamName: 'Charlie FC',
    },
    auto: false,
    madeAt: new Date('2026-06-01T10:02:00.000Z'),
  },
];

describe('LiveDraftBoardModal', () => {
  it('renders an accessible dialog with teams sorted by draft order, positional fills, and snake arrows', () => {
    const onClose = vi.fn();
    render(
      <LiveDraftBoardModal
        draft={makeDraft()}
        participants={PARTICIPANTS}
        picks={PICKS}
        positionLimits={POSITION_LIMITS}
        viewerUserId="u2"
        onClose={onClose}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Draft board' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // Columns are sorted by draftOrder: #1 Alpha FC, #2 Bravo FC, #3 Charlie FC
    const columnHeaders = within(dialog).getAllByRole('columnheader');
    expect(columnHeaders.map((th) => th.textContent)).toEqual([
      expect.stringContaining('Rd'),
      expect.stringContaining('Alpha FC'),
      expect.stringContaining('Bravo FC'),
      expect.stringContaining('Charlie FC'),
    ]);

    // Viewer column (Bravo FC, u2) is subtly highlighted with ground-tint
    expect(columnHeaders[2]).toHaveClass('ground-tint');
    expect(columnHeaders[2]).toHaveTextContent('You');
    expect(columnHeaders[1]).not.toHaveClass('ground-tint');

    // Positional fill counts reflect actual owning team picks (Charlie FC owns Max Gawn RUC and Bont MID)
    expect(columnHeaders[3]).toHaveTextContent('D0/2 M1/2 R1/1 F0/2');
    // Bravo FC has 0 picks because its R1 pick was traded to Charlie FC
    expect(columnHeaders[2]).toHaveTextContent('D0/2 M0/2 R0/1 F0/2');
    // Alpha FC has 1 DEF/MID player (assigned to DEF first by assignRosterSpots)
    expect(columnHeaders[1]).toHaveTextContent('D1/2 M0/2 R0/1 F0/2');

    // Rows show snake direction arrows: R1 →, R2 ←, R3 →
    const rowHeaders = within(dialog).getAllByRole('rowheader');
    expect(rowHeaders[0]).toHaveTextContent('R1');
    expect(rowHeaders[0]).toHaveTextContent('→');
    expect(rowHeaders[1]).toHaveTextContent('R2');
    expect(rowHeaders[1]).toHaveTextContent('←');
    expect(rowHeaders[2]).toHaveTextContent('R3');
    expect(rowHeaders[2]).toHaveTextContent('→');
  });

  it('shows player details, Keeper badge, traded pick ownership, and a single sun on-the-clock cell', () => {
    render(
      <LiveDraftBoardModal
        draft={makeDraft()}
        participants={PARTICIPANTS}
        picks={PICKS}
        positionLimits={POSITION_LIMITS}
        viewerUserId="u2"
        onClose={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Draft board' });

    // Pick 1: Keeper badge + player name + position + club
    const daicosCell = screen.getByText('Nick Daicos').closest('td');
    expect(daicosCell).not.toBeNull();
    expect(within(daicosCell!).getByText('DEF/MID')).toBeInTheDocument();
    expect(within(daicosCell!).getByText('Collingwood')).toBeInTheDocument();
    expect(within(daicosCell!).getByText('Keeper')).toBeInTheDocument();

    // Pick 2: Traded drafted pick in Bravo FC's column shows owning team Charlie FC
    const gawnCell = screen.getByText('Max Gawn').closest('td');
    expect(gawnCell).not.toBeNull();
    expect(within(gawnCell!).getByText('Owned by Charlie FC')).toBeInTheDocument();
    expect(within(gawnCell!).queryByText('Keeper')).not.toBeInTheDocument();

    // Pick 4 (Round 2, slot 3 in reverse order): active on-the-clock cell with ground-sun and traded owner Alpha FC
    const onClockCells = dialog.querySelectorAll('[data-on-the-clock="true"]');
    expect(onClockCells).toHaveLength(1);
    const onClockCell = onClockCells[0] as HTMLElement;
    expect(onClockCell).toHaveClass('ground-sun');
    expect(onClockCell).toHaveTextContent('2.1');
    expect(onClockCell).toHaveTextContent('#4');
    expect(onClockCell).toHaveTextContent('On the clock');
    expect(onClockCell).toHaveTextContent('Owned by Alpha FC');

    // Max 1 sun area across the entire modal
    expect(dialog.querySelectorAll('.ground-sun, .bg-warning')).toHaveLength(1);

    // Traded future pick (Round 3, slot 1) shows owning team Charlie FC
    const r3Cell = screen.getByText('3.1').closest('td');
    expect(r3Cell).not.toBeNull();
    expect(within(r3Cell!).getByText('Owned by Charlie FC')).toBeInTheDocument();
  });

  it('closes on Escape key and Close button click, and does not show on-the-clock when COMPLETED', () => {
    const onClose = vi.fn();
    render(
      <LiveDraftBoardModal
        draft={makeDraft({ status: 'COMPLETED', currentPick: 9 })}
        participants={PARTICIPANTS}
        picks={PICKS}
        positionLimits={null}
        viewerUserId="u1"
        onClose={onClose}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Draft board' });
    expect(dialog.querySelectorAll('[data-on-the-clock="true"]')).toHaveLength(0);
    expect(dialog.querySelectorAll('.ground-sun')).toHaveLength(0);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close draft board' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('supports linear drafts, fallback positional counts without limits, and backdrop close', () => {
    const onClose = vi.fn();
    render(
      <LiveDraftBoardModal
        draft={makeDraft({
          status: 'SCHEDULED',
          settings: {
            ...makeDraft().settings,
            draftType: 'LINEAR',
          },
        })}
        participants={PARTICIPANTS}
        picks={PICKS}
        positionLimits={null}
        viewerUserId="u1"
        onClose={onClose}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Draft board' });
    const columnHeaders = within(dialog).getAllByRole('columnheader');
    expect(columnHeaders[1]).toHaveTextContent('D1 M0 R0 F0');
    expect(columnHeaders[3]).toHaveTextContent('D0 M1 R1 F0');

    // Linear order keeps left-to-right arrows on every round
    const rowHeaders = within(dialog).getAllByRole('rowheader');
    expect(rowHeaders.every((th) => th.textContent?.includes('→'))).toBe(true);

    // Clicking the backdrop closes the modal
    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
