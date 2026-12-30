// cspell:words Bazza Bontempelli Daicos Lachie Tommo
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  fetchApi: (...args: unknown[]) => fetchApiMock(...args),
}));

import {
  LeagueMigrationImportSection,
  type FlushedMigrationPasteResult,
} from '@/components/league/setup/LeagueMigrationImportSection';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

describe('LeagueMigrationImportSection', () => {
  beforeEach(() => {
    fetchApiMock.mockReset();
  });

  it('parses a pasted ladder, lets the commissioner pick their own team, and emits remaining migration slots', () => {
    const onChange = vi.fn();

    render(
      <LeagueMigrationImportSection
        teamCount={8}
        onTeamCountSuggest={vi.fn()}
        onChange={onChange}
      />
    );

    fireEvent.change(screen.getByLabelText(/Paste teams or last season's ladder/i), {
      target: {
        value: [
          '1. Daicos & Chill - Lachie',
          '2. Bontempelli FC - Bazza',
          '3. Spoon Collectors - Tommo',
        ].join('\n'),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Import teams/i }));

    expect(screen.getByDisplayValue('Daicos & Chill')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bontempelli FC')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Spoon Collectors')).toBeInTheDocument();

    expect(onChange).toHaveBeenLastCalledWith({
      ownerTeamName: 'Daicos & Chill',
      migrationSlots: [
        expect.objectContaining({ teamName: 'Bontempelli FC', placeholderCoach: 'Bazza' }),
        expect.objectContaining({
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          legacyBadge: 'WOODEN_SPOON',
        }),
      ],
    });
  });

  it('uploads or pastes a ladder screenshot, populates editable team rows, suggests league name and team count, and announces fallback errors', async () => {
    const onChange = vi.fn();
    const onTeamCountSuggest = vi.fn();
    const onLeagueNameSuggest = vi.fn();
    const onBusyChange = vi.fn();

    fetchApiMock.mockResolvedValueOnce({
      success: true,
      data: {
        leagueName: 'Bayside SuperCoach Draft',
        slots: [
          {
            teamName: 'Daicos & Chill',
            placeholderCoach: 'Lachie',
            prevFinishRank: 1,
            legacyBadge: 'REIGNING_PREMIER',
          },
          {
            teamName: 'Bontempelli FC',
            placeholderCoach: 'Bazza',
            prevFinishRank: 2,
            legacyBadge: null,
          },
          {
            teamName: 'Spoon Collectors',
            placeholderCoach: 'Tommo',
            prevFinishRank: 3,
            legacyBadge: 'WOODEN_SPOON',
          },
        ],
      },
    });

    render(
      <LeagueMigrationImportSection
        teamCount={2}
        onTeamCountSuggest={onTeamCountSuggest}
        onLeagueNameSuggest={onLeagueNameSuggest}
        onBusyChange={onBusyChange}
        onChange={onChange}
      />
    );

    const fileInput = screen.getByTestId('migration-screenshot-input');
    expect(fileInput).toHaveAttribute('tabindex', '-1');
    expect(fileInput).toHaveAttribute('aria-hidden', 'true');

    const screenshotFile = new File([PNG_BYTES], 'ladder.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [screenshotFile] } });

    await waitFor(() => {
      expect(fetchApiMock).toHaveBeenCalledWith(
        'leagues/migration-screenshot',
        expect.objectContaining({ method: 'POST' })
      );
    });

    expect(await screen.findByDisplayValue('Daicos & Chill')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bontempelli FC')).toBeInTheDocument();
    expect(onLeagueNameSuggest).toHaveBeenCalledWith('Bayside SuperCoach Draft');
    expect(onTeamCountSuggest).toHaveBeenCalledWith(3);
    expect(onBusyChange).toHaveBeenCalledWith(true);
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(onChange).toHaveBeenLastCalledWith({
      ownerTeamName: 'Daicos & Chill',
      migrationSlots: [
        expect.objectContaining({ teamName: 'Bontempelli FC', placeholderCoach: 'Bazza' }),
        expect.objectContaining({
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          legacyBadge: 'WOODEN_SPOON',
        }),
      ],
    });

    // Clipboard image paste anywhere inside the section + fallback error alert when 503
    fetchApiMock.mockRejectedValueOnce(
      new Error('Screenshot import is not configured right now. Paste your team list instead.')
    );
    fireEvent.paste(screen.getByRole('button', { name: /Upload ladder screenshot/i }), {
      clipboardData: {
        files: [screenshotFile],
        items: [],
      },
    });

    const noticeAlert = await screen.findByText(/Screenshot import is not configured right now/i);
    expect(noticeAlert).toHaveAttribute('role', 'alert');

    // Mixed spreadsheet clipboard (text/plain + PNG preview) must NOT trigger screenshot upload
    fetchApiMock.mockClear();
    fireEvent.paste(screen.getByLabelText(/Paste teams or last season's ladder/i), {
      clipboardData: {
        files: [screenshotFile],
        items: [],
        getData: (type: string) => (type === 'text/plain' ? '1\tDaicos & Chill\tLachie' : ''),
      },
    });
    expect(fetchApiMock).not.toHaveBeenCalled();
  });

  it('auto-imports teams and league name when opened with a #import hash handoff from the Companion extension', async () => {
    const { encodeMigrationImportHash } = await import('@/lib/leagues/migrationImportHash');
    const onChange = vi.fn();
    const onLeagueNameSuggest = vi.fn();
    const onTeamCountSuggest = vi.fn();

    window.history.replaceState(
      null,
      '',
      `/leagues/new${encodeMigrationImportHash({
        leagueName: 'AFL Fantasy Mates',
        teams: [
          { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
          { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
        ],
      })}`
    );

    render(
      <LeagueMigrationImportSection
        teamCount={8}
        onTeamCountSuggest={onTeamCountSuggest}
        onLeagueNameSuggest={onLeagueNameSuggest}
        onChange={onChange}
      />
    );

    expect(await screen.findByDisplayValue('Daicos & Chill')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bontempelli FC')).toBeInTheDocument();
    expect(onLeagueNameSuggest).toHaveBeenCalledWith('AFL Fantasy Mates');
    expect(window.location.hash).toBe('');
  });

  it('auto-parses unparsed pasteText on textarea blur so teams are not silently dropped', () => {
    const onChange = vi.fn();
    const onTeamCountSuggest = vi.fn();

    render(
      <LeagueMigrationImportSection
        teamCount={12}
        onTeamCountSuggest={onTeamCountSuggest}
        onChange={onChange}
      />
    );

    const textarea = screen.getByLabelText(/Paste teams or last season's ladder/i);
    fireEvent.change(textarea, {
      target: {
        value: '1. Daicos & Chill - Lachie\n2. Bontempelli FC - Bazza',
      },
    });
    fireEvent.blur(textarea);

    expect(screen.getByDisplayValue('Daicos & Chill')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Bontempelli FC')).toBeInTheDocument();
    expect(onTeamCountSuggest).toHaveBeenCalledWith(2);
    expect(onChange).toHaveBeenLastCalledWith({
      ownerTeamName: 'Daicos & Chill',
      migrationSlots: [
        expect.objectContaining({ teamName: 'Bontempelli FC', placeholderCoach: 'Bazza' }),
      ],
    });
  });

  describe('when the league is created with teams already listed', () => {
    const TWO_TEAMS = '1. Daicos & Chill - Lachie\n2. Bontempelli FC - Bazza';
    const THREE_TEAMS = `${TWO_TEAMS}\n3. Spoon Collectors - Tommo`;

    function setup() {
      const flushRef = createRef<() => FlushedMigrationPasteResult>();
      render(<LeagueMigrationImportSection teamCount={8} flushRef={flushRef} onChange={vi.fn()} />);
      const box = screen.getByLabelText(/Paste teams or last season's ladder/i);
      return {
        box,
        type: (value: string) => fireEvent.change(box, { target: { value } }),
        flush: () => {
          let result: FlushedMigrationPasteResult | undefined;
          act(() => {
            result = flushRef.current?.();
          });
          return result;
        },
      };
    }

    it('stops when lines were added after the automatic import, until they are imported', () => {
      const { box, type, flush } = setup();
      type(TWO_TEAMS);
      fireEvent.blur(box);
      expect(flush()?.status).toBe('none');

      type(THREE_TEAMS);
      fireEvent.blur(box);
      expect(flush()?.status).toBe('invalid');
      expect(screen.getByRole('alert')).toHaveTextContent(
        'The text in the paste box was not imported. Press Import teams to replace your list with it, or clear the box to keep your list as it is.'
      );
      // The listed teams stay as they were.
      expect(screen.queryByDisplayValue('Spoon Collectors')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Import teams' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(flush()).toMatchObject({
        status: 'none',
        migrationSlots: [{ teamName: 'Bontempelli FC' }, { teamName: 'Spoon Collectors' }],
      });
    });

    it('keeps the list when the box is cleared, and drops the notice', () => {
      const { box, type, flush } = setup();
      type(TWO_TEAMS);
      fireEvent.blur(box);
      type(THREE_TEAMS);
      expect(flush()?.status).toBe('invalid');

      type('');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(flush()).toMatchObject({
        status: 'none',
        ownerTeamName: 'Daicos & Chill',
        migrationSlots: [{ teamName: 'Bontempelli FC' }],
      });
    });

    it('stops when teams were pasted after one was added by hand', () => {
      const { box, type, flush } = setup();
      fireEvent.click(screen.getByRole('button', { name: 'Add team manually' }));
      type(TWO_TEAMS);
      fireEvent.blur(box);
      expect(flush()?.status).toBe('invalid');
    });

    it('does not stop for edits made in the rows, or for text a flush or screenshot replaced', async () => {
      const { type, flush } = setup();
      type(TWO_TEAMS);
      expect(flush()?.status).toBe('applied');
      fireEvent.change(screen.getByDisplayValue('Bontempelli FC'), {
        target: { value: 'The Bont Squad' },
      });
      expect(flush()?.status).toBe('none');

      type(THREE_TEAMS);
      fetchApiMock.mockResolvedValueOnce({
        success: true,
        data: {
          slots: [
            {
              teamName: 'From Photo',
              placeholderCoach: null,
              prevFinishRank: 1,
              legacyBadge: null,
            },
          ],
        },
      });
      fireEvent.change(screen.getByTestId('migration-screenshot-input'), {
        target: { files: [new File([PNG_BYTES], 'ladder.png', { type: 'image/png' })] },
      });
      expect(await screen.findByDisplayValue('From Photo')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText(/Paste teams/i)).toBeEnabled());
      expect(flush()?.status).toBe('none');
    });

    it('does not bring back teams that were removed one by one', () => {
      const { box, type, flush } = setup();
      type(TWO_TEAMS);
      fireEvent.blur(box);
      for (const button of screen.getAllByRole('button', { name: /^Remove/ })) {
        fireEvent.click(button);
      }
      expect(flush()).toMatchObject({ status: 'none', migrationSlots: [] });
    });

    it('starts again after Clear imported teams', () => {
      const { box, type, flush } = setup();
      type(TWO_TEAMS);
      fireEvent.blur(box);
      fireEvent.click(screen.getByRole('button', { name: 'Clear imported teams' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add team manually' }));
      type(TWO_TEAMS);
      expect(flush()?.status).toBe('invalid');
    });
  });
});
