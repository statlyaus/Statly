import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TeamSettingsPanel } from '@/components/league/settings/TeamSettingsPanel';
import type { League, LeagueMember } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

const league = { id: 'league-1', name: 'Premier' } as League;
const member = {
  userId: 'owner',
  teamName: 'Magpies',
  teamLogoUrl: 'https://example.com/symbol.png',
  teamLogoPositionX: 50,
  teamLogoPositionY: 50,
  teamLogoZoom: 1,
} as LeagueMember;

function renderPanel() {
  render(<TeamSettingsPanel league={league} currentUserId="owner" currentMember={member} />);
}

function leaveIsBlocked(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('team symbol file handling', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('says which image files it takes before anyone picks one', () => {
    renderPanel();

    expect(screen.getByLabelText('Upload team symbol')).toHaveAccessibleDescription(
      'PNG, JPEG or WebP, up to 2 MB.'
    );
  });

  it('marks unsaved symbol changes and warns before leaving until they are saved', async () => {
    authenticatedFetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { member: { ...member, teamLogoZoom: 1.5 } } })
      )
    );
    renderPanel();

    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
    expect(leaveIsBlocked()).toBe(false);

    fireEvent.change(screen.getByLabelText(/Zoom/), { target: { value: '1.5' } });

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(leaveIsBlocked()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Save team symbol' }));

    await waitFor(() => expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument());
    // The leave warning is removed in an effect, which can run after the text has gone.
    await waitFor(() => expect(leaveIsBlocked()).toBe(false));
  });

  it('keeps an unsaved symbol edit when the team name is saved', async () => {
    authenticatedFetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { member: { ...member, teamName: 'Swans' } } })
      )
    );
    function Harness() {
      const [current, setCurrent] = useState(member);
      return (
        <TeamSettingsPanel
          league={league}
          currentUserId="owner"
          currentMember={current}
          onMemberChange={setCurrent}
        />
      );
    }
    render(<Harness />);

    fireEvent.change(screen.getByLabelText(/Zoom/), { target: { value: '1.5' } });
    fireEvent.change(screen.getByLabelText('Team name'), { target: { value: 'Swans' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save team settings' }));

    await waitFor(() => expect(screen.getByText('Team settings saved.')).toBeInTheDocument());
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByLabelText(/Zoom/)).toHaveValue('1.5');
  });
});
