import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TeamSettingsPanel } from '@/components/league/settings/TeamSettingsPanel';
import type { League, LeagueMember } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
const resizeMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

vi.mock('@/components/league/settings/teamSymbolUpload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/league/settings/teamSymbolUpload')>()),
  resizeTeamSymbolDataUrl: resizeMock,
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

const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'crest.png', { type: 'image/png' });

function renderPanel() {
  render(<TeamSettingsPanel league={league} currentUserId="owner" currentMember={member} />);
  return screen.getByRole('group', { name: 'Team symbol' });
}

function previewSrc(): string | null {
  return screen.queryByAltText('Magpies symbol preview')?.getAttribute('src') ?? null;
}

describe('team symbol preview takes an image the way an image well does', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    resizeMock.mockReset();
  });

  it('says it takes a dropped or pasted image', () => {
    const well = renderPanel();

    expect(well).toHaveAccessibleDescription(
      'Drop or paste a PNG, JPEG or WebP image here, or press Delete to clear it.'
    );
  });

  it('shows an image dropped on it as an unsaved change', async () => {
    const well = renderPanel();

    fireEvent.drop(well, { dataTransfer: { files: [png()], types: ['Files'] } });

    await waitFor(() => expect(previewSrc()).toMatch(/^data:image\/png;base64,/));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('shows an image pasted onto it as an unsaved change', async () => {
    const well = renderPanel();

    fireEvent.paste(well, { clipboardData: { files: [png()] } });

    await waitFor(() => expect(previewSrc()).toMatch(/^data:image\/png;base64,/));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('turns away a dropped file it cannot use and says which ones it takes', async () => {
    const well = renderPanel();
    const gif = new File(['GIF89a'], 'crest.gif', { type: 'image/gif' });

    fireEvent.drop(well, { dataTransfer: { files: [gif], types: ['Files'] } });

    expect(await screen.findByText('Upload a PNG, JPEG, or WebP image.')).toBeInTheDocument();
    expect(previewSrc()).toBe('https://example.com/symbol.png');
  });

  it('clears the symbol on Delete without saving it yet', () => {
    const well = renderPanel();

    fireEvent.keyDown(well, { key: 'Delete' });

    expect(previewSrc()).toBeNull();
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(authenticatedFetchMock).not.toHaveBeenCalled();
  });

  it('saves an upload at the centre and full size, since its framing is already in the picture', async () => {
    resizeMock.mockResolvedValue('data:image/webp;base64,AAAA');
    authenticatedFetchMock.mockImplementation(
      async (_url: string, init: { body: string }) =>
        new Response(
          JSON.stringify({
            success: true,
            data: { member: { ...member, ...JSON.parse(init.body) } },
          })
        )
    );
    const well = renderPanel();

    fireEvent.drop(well, { dataTransfer: { files: [png()], types: ['Files'] } });
    await waitFor(() => expect(previewSrc()).toMatch(/^data:image\/png;base64,/));
    fireEvent.change(screen.getByLabelText(/Zoom/), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save team symbol' }));

    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(1));
    expect(resizeMock).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/png/), 50, 50, 2);
    expect(JSON.parse(authenticatedFetchMock.mock.calls[0][1].body)).toEqual({
      teamLogoUrl: 'data:image/webp;base64,AAAA',
      teamLogoPositionX: 50,
      teamLogoPositionY: 50,
      teamLogoZoom: 1,
    });
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument());
    expect(screen.getByLabelText(/Zoom/)).toHaveValue('1');
  });
});
