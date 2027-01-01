import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import DraftControls from '@/components/draft/DraftControls';
import SocialRemoveButton from '@/components/league/social/SocialRemoveButton';
import SocialReportButton from '@/components/league/social/SocialReportButton';
import { TeamIdentitySection } from '@/components/league/settings/TeamIdentitySection';
import Modal from '@/components/ui/Modal';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import WaiverFAABSystem from '@/components/waivers/WaiverFAABSystem';
import type { League } from '@/types/leagues';

vi.mock('@/lib/api', () => ({
  fetchApi: vi.fn().mockResolvedValue({ ok: true }),
}));

describe('Wave 2 modality, sheets, alerts, panels and undo regressions', () => {
  it('dismisses Modal when clicking the overlay container and makes tall content scrollable', async () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen onClose={onClose} title="Match log">
        <div>Detailed log body</div>
      </Modal>
    );

    const dialog = screen.getByRole('dialog', { name: 'Match log' });
    expect(dialog.className).toContain('max-h-[90dvh]');
    expect(dialog.parentElement).not.toBeNull();

    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes Popover on Escape, stops propagation to window, and restores focus to trigger', async () => {
    const user = userEvent.setup();
    const windowEscape = vi.fn();
    window.addEventListener('keydown', windowEscape);

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger>Switch league</PopoverTrigger>
          <PopoverContent>
            <button type="button">Inside popover</button>
          </PopoverContent>
        </Popover>
      );
    }

    try {
      render(<Harness />);
      const trigger = screen.getByRole('button', { name: 'Switch league' });
      await user.click(trigger);

      const insideButton = screen.getByRole('button', { name: 'Inside popover' });
      insideButton.focus();
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
      expect(windowEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', windowEscape);
    }
  });

  it('opens SocialReportButton inside a keyboard-dismissible Modal dialog', async () => {
    const user = userEvent.setup();
    const onReport = vi.fn().mockResolvedValue(undefined);
    render(<SocialReportButton label="message" onReport={onReport} />);

    await user.click(screen.getByRole('button', { name: 'Report' }));
    expect(screen.getByRole('dialog', { name: 'Report message' })).toHaveAttribute(
      'aria-modal',
      'true'
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses ConfirmDialog alertdialog for SocialRemoveButton and requires a moderation reason', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn().mockResolvedValue(undefined);
    render(<SocialRemoveButton label="post" onRemove={onRemove} />);

    await user.click(screen.getByRole('button', { name: 'Remove post' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Remove post?')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Moderation reason'), 'Off-topic spam');
    await user.click(within(dialog).getByRole('button', { name: 'Remove post' }));

    await waitFor(() => {
      expect(onRemove).toHaveBeenCalledWith('Off-topic spam');
    });
  });

  it('uses sentence-case titles and specific verb labels in DraftControls pause and resume dialogs', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />
    );

    await user.click(screen.getByRole('button', { name: 'Pause draft' }));
    const pauseDialog = await screen.findByRole('alertdialog');
    expect(within(pauseDialog).getByText('Pause this draft?')).toBeInTheDocument();
    expect(within(pauseDialog).getByRole('button', { name: 'Pause draft' })).toBeInTheDocument();
    await user.click(within(pauseDialog).getByRole('button', { name: 'Cancel' }));

    rerender(<DraftControls draftId="draft-1" draftStatus="PAUSED" isLeagueOwner />);
    await user.click(screen.getByRole('button', { name: 'Resume draft' }));
    const resumeDialog = await screen.findByRole('alertdialog');
    expect(within(resumeDialog).getByText('Resume this draft?')).toBeInTheDocument();
    expect(within(resumeDialog).getByRole('button', { name: 'Resume draft' })).toBeInTheDocument();
  });

  it('clears team symbol locally and shows Revert when unsaved changes exist', async () => {
    const user = userEvent.setup();
    const saveTeamSymbol = vi.fn().mockResolvedValue(undefined);
    const clearTeamSymbolDraft = vi.fn();
    const revertTeamSymbol = vi.fn();

    render(
      <TeamIdentitySection
        teamName="Cats"
        league={{ id: 'l-1', name: 'Premier League' } as League}
        form={{
          teamName: 'Cats',
          setTeamName: vi.fn(),
          notificationSettings: {
            tradePush: true,
            waiverPush: true,
            draftReminder: true,
            scoringAlerts: true,
          },
          updateNotificationSetting: vi.fn(),
          teamSettingsMessage: null,
          isSavingTeamSettings: false,
          hasUnsavedTeamSettings: false,
          saveTeamSettings: vi.fn(),
          teamSymbolUrl: 'https://example.com/crest.png',
          setTeamSymbolUrl: vi.fn(),
          teamSymbolPositionX: 50,
          setTeamSymbolPositionX: vi.fn(),
          teamSymbolPositionY: 50,
          setTeamSymbolPositionY: vi.fn(),
          teamSymbolZoom: 1,
          setTeamSymbolZoom: vi.fn(),
          setPendingTeamSymbolUploadDataUrl: vi.fn(),
          teamSymbolMessage: null,
          isSavingTeamSymbol: false,
          hasUnsavedTeamSymbol: true,
          saveTeamSymbol,
          clearTeamSymbolDraft,
          revertTeamSymbol,
          handleTeamSymbolUpload: vi.fn(),
        }}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(clearTeamSymbolDraft).toHaveBeenCalledTimes(1);
    expect(saveTeamSymbol).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Revert' }));
    expect(revertTeamSymbol).toHaveBeenCalledTimes(1);
  });

  it('confirms before cancelling a pending waiver claim', async () => {
    const user = userEvent.setup();
    const onCancelClaim = vi.fn().mockResolvedValue({ ok: true });

    render(
      <WaiverFAABSystem
        budget={{ currentBalance: 80, totalBudget: 100, minimumBid: 1 }}
        playerPool={{ availablePlayers: [], rosterDropOptions: [] }}
        userClaims={[
          {
            id: 'claim-1',
            playerId: 'p-1',
            playerName: 'Nick Daicos',
            playerPosition: 'MID',
            playerTeam: 'COL',
            bidAmount: 25,
            priority: 1,
            status: 'pending',
            submittedAt: new Date('2026-04-01T00:00:00Z'),
            userId: 'u-1',
            userName: 'You',
          },
        ]}
        actions={{ onCancelClaim }}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Cancel claim for Nick Daicos' }));
    expect(onCancelClaim).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Cancel waiver claim for Nick Daicos?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel claim' }));

    await waitFor(() => {
      expect(onCancelClaim).toHaveBeenCalledWith('claim-1');
    });
    // The pressed button goes with the claim, so focus moves to what happened.
    expect(screen.getByText('Claim for Nick Daicos cancelled.')).toHaveFocus();
  });
});
