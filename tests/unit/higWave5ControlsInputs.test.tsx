import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { WinsDeckControls } from '@/components/aflTradesHome/WinsDeckControls';
import type { WinsDeckCard } from '@/components/aflTradesHome/winsDeckModel';
import { AuthPasswordFields } from '@/components/auth/AuthPasswordFields';
import type { AuthFormState } from '@/components/auth/useAuthForm';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '@/components/league/settings/leagueSettingsNormalize';
import { TeamDetailsSection } from '@/components/league/settings/TeamDetailsSection';
import { TeamIdentitySection } from '@/components/league/settings/TeamIdentitySection';
import type { TeamSettingsForm } from '@/components/league/settings/useTeamSettings';
import SocialPreferencesPanel from '@/components/league/social/SocialPreferencesPanel';
import { ShareButton } from '@/components/ui/ShareButton';
import type { League, LeagueMember } from '@/types/leagues';

describe('Wave 5 controls and inputs', () => {
  describe('ShareButton', () => {
    it('ignores InvalidStateError and double-taps without falling back to clipboard', async () => {
      const shareDeferred: { resolve?: () => void } = {};
      const shareMock = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            shareDeferred.resolve = resolve;
          })
      );
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: shareMock,
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: writeTextMock },
      });

      render(<ShareButton url="/afl/trades/1" title="Test trade" />);
      const button = screen.getByRole('button', { name: 'Share' });

      fireEvent.click(button);
      fireEvent.click(button);

      expect(shareMock).toHaveBeenCalledTimes(1);
      expect(writeTextMock).not.toHaveBeenCalled();

      shareDeferred.resolve?.();
      await waitFor(() => {
        expect(button).toHaveTextContent('Share');
      });
      expect(writeTextMock).not.toHaveBeenCalled();
    });

    it('does not copy to clipboard when navigator.share rejects with InvalidStateError', async () => {
      const shareMock = vi
        .fn()
        .mockRejectedValue(new DOMException('Share already in progress', 'InvalidStateError'));
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: shareMock,
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: writeTextMock },
      });

      render(<ShareButton url="/afl/trades/1" title="Test trade" />);
      const button = screen.getByRole('button', { name: 'Share' });
      fireEvent.click(button);

      await waitFor(() => {
        expect(shareMock).toHaveBeenCalledTimes(1);
      });
      expect(writeTextMock).not.toHaveBeenCalled();
      expect(button).toHaveTextContent('Share');
    });
  });

  describe('league draft date timezone conversion', () => {
    it('converts instants to and from the selected Australian league time zone', () => {
      // 2026-03-01T08:30:00.000Z is 19:30 AEDT (UTC+11) in Australia/Melbourne
      const local = toDateTimeLocalValue('2026-03-01T08:30:00.000Z', 'Australia/Melbourne');
      expect(local).toBe('2026-03-01T19:30');

      const roundTrip = fromDateTimeLocalValue(local, 'Australia/Melbourne');
      expect(roundTrip).toBe('2026-03-01T08:30:00.000Z');
    });
  });

  describe('AuthPasswordFields', () => {
    it('renders password strength as a meter and links confirm password errors', () => {
      const form = {
        showPasswordError: false,
        isSignup: true,
        password: 'StrongPassword123!',
        setPassword: vi.fn(),
        confirmPassword: 'DifferentPassword',
        setConfirmPassword: vi.fn(),
        showPassword: false,
        setShowPassword: vi.fn(),
        showConfirmPassword: false,
        setShowConfirmPassword: vi.fn(),
        setTouched: vi.fn(),
        validation: {
          email: { isValid: true, message: '' },
          password: { isValid: true, message: '' },
        },
      } as unknown as AuthFormState;

      render(<AuthPasswordFields form={form} />);

      const meter = screen.getByRole('meter', { name: 'Password strength' });
      expect(meter).toHaveAttribute('aria-valuemin', '0');
      expect(meter).toHaveAttribute('aria-valuemax', '100');
      expect(meter).toHaveAttribute('aria-valuetext');

      const confirmInput = screen.getByLabelText('Confirm password');
      expect(confirmInput).toHaveAttribute('aria-invalid', 'true');
      expect(confirmInput).toHaveAttribute('aria-describedby', 'confirmPassword-error');
      expect(screen.getByText('Passwords do not match')).toHaveAttribute(
        'id',
        'confirmPassword-error'
      );
    });
  });

  describe('TeamIdentitySection sliders', () => {
    it('labels the zoom scale max and sets aria-valuetext on all three sliders', () => {
      const form = {
        teamSymbolUrl: '',
        setTeamSymbolUrl: vi.fn(),
        teamSymbolPositionX: 40,
        setTeamSymbolPositionX: vi.fn(),
        teamSymbolPositionY: 65,
        setTeamSymbolPositionY: vi.fn(),
        teamSymbolZoom: 1.5,
        setTeamSymbolZoom: vi.fn(),
        setPendingTeamSymbolUploadDataUrl: vi.fn(),
        teamSymbolMessage: null,
        isSavingTeamSymbol: false,
        hasUnsavedTeamSymbol: false,
        saveTeamSymbol: vi.fn(),
        handleTeamSymbolUpload: vi.fn(),
        effectiveTeamSymbolUrl: '',
      } as unknown as TeamSettingsForm;

      const league = { id: 'l1', name: 'Test League' } as League;
      render(<TeamIdentitySection teamName="Tigers" form={form} league={league} />);

      const sliders = screen.getAllByRole('slider');
      expect(sliders).toHaveLength(3);
      expect(sliders[0]).toHaveAttribute('aria-valuetext', '1.50x');
      expect(sliders[1]).toHaveAttribute('aria-valuetext', '40% from left');
      expect(sliders[2]).toHaveAttribute('aria-valuetext', '65% from top');
      expect(screen.getByText('3x')).toBeInTheDocument();
    });
  });

  describe('Toggles accessibility', () => {
    it('groups TeamDetailsSection notification checkboxes in a fieldset with legend', () => {
      const form = {
        teamName: 'Bayside',
        setTeamName: vi.fn(),
        notificationSettings: {
          tradePush: true,
          waiverPush: false,
          draftReminder: true,
          scoringAlerts: false,
        },
        updateNotificationSetting: vi.fn(),
        isSavingTeamSettings: false,
        saveTeamSettings: vi.fn(),
        teamSymbolUrl: '',
        effectiveTeamSymbolUrl: '',
        teamSymbolPositionX: 50,
        teamSymbolPositionY: 50,
        teamSymbolZoom: 1,
      } as unknown as TeamSettingsForm;
      const member = { teamName: 'Bayside' } as LeagueMember;

      render(<TeamDetailsSection form={form} currentMember={member} />);

      expect(screen.getByRole('group', { name: 'League notifications' })).toBeInTheDocument();
    });

    it('toggles SocialPreferencesPanel checkbox when clicking its label text', () => {
      render(
        <SocialPreferencesPanel
          preferences={{
            chatInApp: true,
            boardPosts: true,
            ownPostReplies: true,
            announcements: true,
            tradeDiscussions: false,
            mentions: true,
            systemActivityInApp: false,
          }}
          onSave={vi.fn().mockResolvedValue(undefined)}
          onClose={vi.fn()}
        />
      );

      const checkbox = screen.getByRole('checkbox', { name: 'Mentions' });
      expect(checkbox).toBeChecked();
      fireEvent.click(screen.getByText('Notify me when another member mentions me.'));
      expect(checkbox).not.toBeChecked();
    });
  });

  describe('WinsDeckControls page control', () => {
    it('moves focus on arrow keys and includes club and year in the live counter', () => {
      const cards: WinsDeckCard[] = [
        {
          tradeId: 't1',
          year: 2021,
          clubName: 'Adelaide',
          heading: '2021 trade',
          net: '+14.2',
          href: '/afl/trades/t1',
          fromColour: '#000',
          toColour: '#111',
          points: [],
          scaleTop: 14.2,
          rows: [],
          roundedSumDiffers: false,
        },
        {
          tradeId: 't2',
          year: 2022,
          clubName: 'Geelong',
          heading: '2022 trade',
          net: '+11.8',
          href: '/afl/trades/t2',
          fromColour: '#000',
          toColour: '#111',
          points: [],
          scaleTop: 14.2,
          rows: [],
          roundedSumDiffers: false,
        },
      ];
      const onChoose = vi.fn();

      render(
        <WinsDeckControls
          cards={cards}
          open={0}
          still
          turning={false}
          onTogglePause={vi.fn()}
          onChoose={onChoose}
          onArrowKey={vi.fn()}
        />
      );

      expect(screen.getByText(/2021 Adelaide/)).toBeInTheDocument();

      const firstSegment = screen.getByRole('button', { name: 'Show win 1: 2021 Adelaide' });
      const secondSegment = screen.getByRole('button', { name: 'Show win 2: 2022 Geelong' });
      firstSegment.focus();
      fireEvent.keyDown(firstSegment, { key: 'ArrowRight' });

      expect(onChoose).toHaveBeenCalledWith(1);
      expect(secondSegment).toHaveFocus();
    });
  });
});
