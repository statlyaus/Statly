import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type {
  TradePlayerDto,
  TradeRulesDto,
  TradeTeamDto,
} from '@/server/leagues/trades/tradeContracts';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradeComposer } from './TradeComposer';
import { TradeReviewStep } from './TradeReviewStep';
import { formatTradeDateTime } from './tradeDateFormatting';

const sendingPlayers: TradePlayerDto[] = [
  { id: 'send-mid', name: 'Riley Rocker', club: 'Richmond Tigers', position: 'MID' },
  { id: 'send-fwd', name: 'Finley Forward', club: 'Carlton Blues', position: 'FWD' },
];
const receivingPlayers: TradePlayerDto[] = [
  { id: 'receive-fwd', name: 'Alex Legend', club: 'Adelaide Crows', position: 'FWD' },
  { id: 'receive-def', name: 'Casey Legend', club: 'Collingwood Magpies', position: 'DEF' },
];

const viewerTeam: TradeTeamDto = {
  memberId: 'viewer',
  teamName: 'Robbo Rockers',
  teamLogoUrl: null,
  isViewer: true,
  isCommissioner: false,
  players: sendingPlayers,
};
const partnerTeam: TradeTeamDto = {
  memberId: 'partner',
  teamName: 'AFL Legends',
  teamLogoUrl: null,
  isViewer: false,
  isCommissioner: false,
  players: receivingPlayers,
};
const rules: TradeRulesDto = {
  limit: 10,
  reviewMode: 'none',
  deadline: '2026-08-15T12:00:00.000Z',
  offerExpiryHours: 2,
  reviewHours: 24,
  vetoThreshold: 3,
};
const playerStats: LeaguePlayerStatDatasetDto = {
  context: {
    basis: 'PER_GAME',
    period: 'SEASON',
    season: 2026,
    availableSeasons: [2026],
    dataThrough: null,
  },
  columns: [],
  playersById: {},
};

function createProps(overrides: Partial<React.ComponentProps<typeof TradeReviewStep>> = {}) {
  return {
    viewerTeam,
    partnerTeam,
    sendingPlayers,
    receivingPlayers,
    sendingPlayerIds: sendingPlayers.map(({ id }) => id),
    receivingPlayerIds: receivingPlayers.map(({ id }) => id),
    message: 'A balanced offer',
    rules,
    mode: 'proposal' as const,
    playerStats,
    isSubmitting: false,
    error: null,
    headingRef: createRef<HTMLHeadingElement>(),
    onMessageChange: vi.fn(),
    onBack: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };
}

describe('TradeReviewStep', () => {
  it('lists who moves with club and position, and keeps the numbers one tap away', async () => {
    const user = userEvent.setup();
    render(<TradeReviewStep {...createProps()} />);

    const sendingPackage = screen.getByRole('region', { name: 'You send package' });
    const receivingPackage = screen.getByRole('region', { name: 'You receive package' });
    expect(within(sendingPackage).getByText('Riley Rocker')).toBeInTheDocument();
    expect(within(sendingPackage).getByText('RIC · MID')).toBeInTheDocument();
    expect(within(receivingPackage).getByText('Alex Legend')).toBeInTheDocument();
    expect(within(receivingPackage).getByText('ADL · FWD')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Category comparison' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'All categories' }));
    expect(
      screen.getByRole('heading', { level: 5, name: 'Category comparison' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send offer to AFL Legends' })).toHaveClass(
      'min-h-11'
    );
    expect(screen.queryByText(/injur|available to play/i)).not.toBeInTheDocument();
  });

  it('exposes a recipient-specific, programmatically focusable checkpoint heading', () => {
    const headingRef = createRef<HTMLHeadingElement>();
    render(<TradeReviewStep {...createProps({ headingRef })} />);

    const heading = screen.getByRole('heading', { level: 4, name: 'Send to AFL Legends?' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveClass('focus-visible:outline-2');
    headingRef.current?.focus();
    expect(heading).toHaveFocus();
  });

  it('renders the four checkpoint facts with selected players, expiry, and deadline', () => {
    const deadline = formatTradeDateTime(rules.deadline!);
    const { rerender } = render(
      <TradeReviewStep {...createProps({ rules: { ...rules, offerExpiryHours: 1 } })} />
    );

    const checkpoint = screen.getByRole('region', { name: 'Send to AFL Legends?' });
    const summary = checkpoint.querySelector('dl');
    expect(summary).not.toBeNull();
    expect(Array.from(summary!.querySelectorAll('dt')).map((term) => term.textContent)).toEqual([
      'You send',
      'You receive',
      'Expires',
      'Deadline',
    ]);
    expect(summary!.querySelectorAll('dd')).toHaveLength(4);

    const rows = Array.from(summary!.querySelectorAll('dt')).map((term) => term.parentElement);
    expect(rows[0]).toHaveTextContent('Riley Rocker');
    expect(rows[0]).toHaveTextContent('Finley Forward');
    expect(rows[1]).toHaveTextContent('Alex Legend');
    expect(rows[1]).toHaveTextContent('Casey Legend');
    expect(rows[2]).toHaveTextContent(/In 1 hour/i);
    expect(rows[3]).toHaveTextContent(deadline);

    rerender(
      <TradeReviewStep
        {...createProps({
          rules: { ...rules, deadline: null, offerExpiryHours: 2 },
        })}
      />
    );
    const updatedSummary = screen
      .getByRole('region', { name: 'Send to AFL Legends?' })
      .querySelector('dl');
    const updatedRows = Array.from(updatedSummary!.querySelectorAll('dt')).map(
      (term) => term.parentElement
    );
    expect(updatedRows[2]).toHaveTextContent(/In 2 hours/i);
    expect(updatedRows[3]).toHaveTextContent('None');
  });

  it('describes the acceptance consequence for each league review policy', () => {
    const { rerender } = render(<TradeReviewStep {...createProps()} />);

    const immediateCheckpoint = screen.getByRole('region', { name: 'Send to AFL Legends?' });
    expect(immediateCheckpoint).toHaveTextContent(/AFL Legends accepts/i);
    expect(immediateCheckpoint).toHaveTextContent(/players swap straight away/i);

    rerender(
      <TradeReviewStep
        {...createProps({
          rules: { ...rules, reviewMode: 'admin' },
        })}
      />
    );
    const adminCheckpoint = screen.getByRole('region', { name: 'Send to AFL Legends?' });
    expect(adminCheckpoint).toHaveTextContent(/AFL Legends accepts/i);
    expect(adminCheckpoint).toHaveTextContent(/commissioner has 24 hours to approve or reject it/i);
    expect(adminCheckpoint).not.toHaveTextContent(/straight away/i);

    rerender(
      <TradeReviewStep
        {...createProps({
          rules: { ...rules, reviewMode: 'veto', reviewHours: 24, vetoThreshold: 3 },
        })}
      />
    );
    const vetoCheckpoint = screen.getByRole('region', { name: 'Send to AFL Legends?' });
    expect(vetoCheckpoint).toHaveTextContent(/AFL Legends accepts/i);
    expect(vetoCheckpoint).toHaveTextContent(/24 hours to veto/i);
    expect(vetoCheckpoint).toHaveTextContent(/3.*votes?/i);
  });

  it('shows what the trade does to your squad, counting positions that change', () => {
    render(<TradeReviewStep {...createProps()} />);

    const squad = screen.getByRole('region', { name: 'Your squad after trade' });
    expect(within(squad).getByText('DEF')).toBeInTheDocument();
    expect(within(squad).getByText('MID')).toBeInTheDocument();
    expect(within(squad).queryByText('FWD')).not.toBeInTheDocument();
  });

  it('says so when every position keeps the same number of players', () => {
    const positionNeutralPlayers: TradePlayerDto[] = [
      { id: 'receive-mid', name: 'Morgan Mid', club: 'Essendon Bombers', position: 'MID' },
      { id: 'receive-fwd', name: 'Frank Forward', club: 'Fremantle Dockers', position: 'FWD' },
    ];
    render(
      <TradeReviewStep
        {...createProps({
          receivingPlayers: positionNeutralPlayers,
          receivingPlayerIds: positionNeutralPlayers.map(({ id }) => id),
        })}
      />
    );

    expect(screen.getByText('No change to position depth.')).toBeInTheDocument();
  });

  it('keeps the optional message controlled with help text, limit, and count', () => {
    const onMessageChange = vi.fn();
    render(<TradeReviewStep {...createProps({ message: 'Hello', onMessageChange })} />);

    const message = screen.getByRole('textbox', { name: 'Note (optional)' });
    expect(message).toHaveValue('Hello');
    expect(message).toHaveAttribute('maxlength', '1000');
    expect(message).toHaveAccessibleDescription('They’ll see this with the offer. 5 / 1000');
    fireEvent.change(message, { target: { value: 'A fair swap' } });
    expect(onMessageChange).toHaveBeenCalledWith('A fair swap');
  });

  it('wires edit and submit actions in counteroffer mode without adding a third footer button', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const onSubmit = vi.fn();
    render(
      <TradeReviewStep
        {...createProps({
          mode: 'counteroffer',
          onBack,
          onSubmit,
        })}
      />
    );

    const back = screen.getByRole('button', { name: 'Edit' });
    expect(screen.getByRole('heading', { name: 'Send to AFL Legends?' })).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Send counter to AFL Legends' });
    expect(screen.queryByRole('button', { name: 'Cancel counter' })).not.toBeInTheDocument();
    expect(within(back.parentElement!).getAllByRole('button')).toHaveLength(2);
    expect(back).toHaveClass('min-h-11');
    expect(submit).toHaveClass('min-h-11');
    await user.click(back);
    await user.click(submit);
    expect(onBack).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('keeps submission errors neutral without obscuring the checkpoint actions', () => {
    render(
      <TradeReviewStep
        {...createProps({
          error: 'The roster changed. Review the proposal again.',
        })}
      />
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The roster changed. Review the proposal again.');
    expect(alert).toHaveClass('ground-sun');
    expect(screen.getByRole('textbox', { name: 'Note (optional)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Send offer to AFL Legends' })).toBeEnabled();
  });

  it('disables review controls and keeps the pending label recipient-specific while sending', () => {
    render(
      <TradeReviewStep
        {...createProps({
          mode: 'counteroffer',
          isSubmitting: true,
        })}
      />
    );

    expect(screen.getByRole('textbox', { name: 'Note (optional)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    const sending = screen.getByRole('button', {
      name: 'Sending counter to AFL Legends…',
    });
    expect(sending).toBeDisabled();
    expect(sending).toHaveClass('min-h-11');
    expect(screen.getByRole('region', { name: 'Send to AFL Legends?' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
  });

  it('keeps final actions in logical order in one group', () => {
    render(<TradeReviewStep {...createProps()} />);

    const back = screen.getByRole('button', { name: 'Edit' });
    const submit = screen.getByRole('button', { name: 'Send offer to AFL Legends' });
    const actions = back.parentElement;
    expect(actions).toBe(submit.parentElement);
    expect(actions).toHaveClass('grid');
    expect(back.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses unique accessible heading relationships across multiple review instances', () => {
    render(
      <>
        <TradeReviewStep {...createProps()} />
        <TradeReviewStep {...createProps()} />
      </>
    );

    const headings = screen.getAllByRole('heading', { level: 4, name: 'Send to AFL Legends?' });
    const regions = screen.getAllByRole('region', { name: 'Send to AFL Legends?' });
    const headingIds = headings.map(({ id }) => id);
    expect(new Set(headingIds).size).toBe(2);
    expect(regions.map((region) => region.getAttribute('aria-labelledby'))).toEqual(headingIds);
    headingIds.forEach((id) => expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1));
  });

  it('updates the verdict headline over active categories when punted categories are toggled', async () => {
    const user = userEvent.setup();
    const statsWithCategories: LeaguePlayerStatDatasetDto = {
      ...playerStats,
      columns: [
        { key: 'goals', label: 'Goals', shortLabel: 'G', format: 'number', direction: 'HIGH_WINS' },
        {
          key: 'tackles',
          label: 'Tackles',
          shortLabel: 'T',
          format: 'number',
          direction: 'HIGH_WINS',
        },
        { key: 'kicks', label: 'Kicks', shortLabel: 'K', format: 'number', direction: 'HIGH_WINS' },
      ],
      playersById: {
        'send-mid': { gamesPlayed: 10, values: { goals: 1, tackles: 5, kicks: 15 } },
        'send-fwd': { gamesPlayed: 10, values: { goals: 2, tackles: 2, kicks: 10 } },
        'receive-fwd': { gamesPlayed: 10, values: { goals: 4, tackles: 2, kicks: 8 } },
        'receive-def': { gamesPlayed: 10, values: { goals: 1, tackles: 3, kicks: 10 } },
      },
    };

    render(<TradeReviewStep {...createProps({ playerStats: statsWithCategories })} />);

    expect(screen.getByText('You lose 2 of 3 categories')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All categories' }));
    const puntGroup = screen.getByRole('group', { name: 'Ignore punted categories' });
    await user.click(within(puntGroup).getByRole('button', { name: /Tackles/ }));
    await user.click(within(puntGroup).getByRole('button', { name: /Kicks/ }));

    expect(screen.getByText('You win 1 of 1 active categories')).toBeInTheDocument();
    expect(within(puntGroup).getByRole('button', { name: /Goals/ })).toBeDisabled();
    expect(within(puntGroup).getByText('Keep at least one active category.')).toBeInTheDocument();
  });

  it('passes league teams through TradeComposer so viewer category ranks appear in build and review', async () => {
    const user = userEvent.setup();
    const statsWithCategories: LeaguePlayerStatDatasetDto = {
      ...playerStats,
      columns: [
        { key: 'goals', label: 'Goals', shortLabel: 'G', format: 'number', direction: 'HIGH_WINS' },
        {
          key: 'tackles',
          label: 'Tackles',
          shortLabel: 'T',
          format: 'number',
          direction: 'HIGH_WINS',
        },
      ],
      playersById: {
        'send-mid': { gamesPlayed: 10, values: { goals: 1, tackles: 6 } },
        'send-fwd': { gamesPlayed: 10, values: { goals: 2, tackles: 2 } },
        'receive-fwd': { gamesPlayed: 10, values: { goals: 4, tackles: 1 } },
        'receive-def': { gamesPlayed: 10, values: { goals: 1, tackles: 3 } },
      },
    };

    render(
      <TradeComposer
        teams={[viewerTeam, partnerTeam]}
        rules={rules}
        playerStats={statsWithCategories}
        initialPlayerId="send-mid"
        rosterCapacity={22}
        isSubmitting={false}
        onSubmit={vi.fn().mockResolvedValue(true)}
      />
    );

    await user.click(screen.getByRole('button', { name: /You get/ }));
    await user.click(screen.getByRole('checkbox', { name: /Alex Legend/ }));

    const buildPanel = screen.getByRole('complementary', { name: 'Your trade' });
    expect(within(buildPanel).getByText('2nd of 2')).toBeInTheDocument();
    expect(within(buildPanel).getByText('1st of 2')).toBeInTheDocument();

    await user.click(within(buildPanel).getByRole('button', { name: /Review/i }));
    await user.click(screen.getByRole('button', { name: 'All categories' }));
    const table = screen.getByRole('table', { name: /category comparison/i });
    expect(
      within(within(table).getByRole('row', { name: /Goals/ })).getByText('2nd of 2')
    ).toBeInTheDocument();
    expect(
      within(within(table).getByRole('row', { name: /Tackles/ })).getByText('1st of 2')
    ).toBeInTheDocument();
  });
});
