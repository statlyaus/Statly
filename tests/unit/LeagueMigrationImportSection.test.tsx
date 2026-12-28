// cspell:words Bazza Bontempelli Daicos Lachie Tommo
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  fetchApi: (...args: unknown[]) => fetchApiMock(...args),
}));

import { LeagueMigrationImportSection } from '@/components/league/setup/LeagueMigrationImportSection';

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
});
