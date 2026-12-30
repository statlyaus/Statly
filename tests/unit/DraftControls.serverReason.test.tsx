import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DraftControls from '@/components/draft/DraftControls';

vi.mock('@/lib/authenticatedFetch', () => ({
  fetchWithSignInRecovery: vi.fn(
    async (send: (headers: Headers) => Promise<Response>, headers: Headers) => {
      headers.set('Authorization', 'Bearer test-token');
      return send(headers);
    }
  ),
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  // Confirm straight away: this test is about what happens after the commissioner confirms.
  useConfirmDialog: () => ({
    confirm: async () => true,
    requestText: async () => null,
    dialog: null,
  }),
}));

function refusal(message: string, status: number, code: string) {
  return new Response(
    JSON.stringify({ success: false, error: { message, code }, timestamp: 'now' }),
    { status, headers: { 'content-type': 'application/json' } }
  );
}

describe('DraftControls server reasons', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("shows the server's reason when a pause is refused", async () => {
    fetchMock.mockResolvedValue(
      refusal('Commissioner access required to pause drafts', 403, 'FORBIDDEN')
    );
    render(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);

    await userEvent.click(screen.getByRole('button', { name: 'Pause draft' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Commissioner access required to pause drafts'
      )
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/drafts/draft-1/pause',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('says any commissioner can resume a paused draft, not only the one who paused it', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { message: 'Draft paused successfully' } }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }
      )
    );
    render(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);

    await userEvent.click(screen.getByRole('button', { name: 'Pause draft' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Draft paused. A commissioner can resume it.'
      )
    );
    expect(screen.queryByText(/Only you can resume/u)).toBeNull();
  });

  it("shows the server's reason when a resume is refused", async () => {
    fetchMock.mockResolvedValue(refusal('Only paused drafts can be resumed', 400, 'BAD_REQUEST'));
    render(<DraftControls draftId="draft-1" draftStatus="PAUSED" isLeagueOwner />);

    await userEvent.click(screen.getByRole('button', { name: 'Resume draft' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Only paused drafts can be resumed')
    );
  });

  it('shows the result beside the button, not in a corner toast', async () => {
    fetchMock.mockResolvedValue(refusal('Failed to pause draft', 500, 'INTERNAL_ERROR'));
    render(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);

    const button = screen.getByRole('button', { name: 'Pause draft' });
    await userEvent.click(button);

    const alert = await screen.findByRole('alert');
    expect(button.parentElement).toContainElement(alert);
    expect(alert.closest('.fixed')).toBeNull();
    expect(alert).toHaveTextContent("The draft didn't pause, so the clock is still running.");
    expect(alert).toHaveTextContent('Try again, or reload the page if it keeps happening.');
    expect(alert).not.toHaveTextContent('Failed to pause draft:');
  });

  it('keeps a failure on screen until the commissioner tries again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fetchMock
        .mockResolvedValueOnce(refusal('Only live drafts can be paused', 400, 'BAD_REQUEST'))
        .mockReturnValueOnce(new Promise(() => {}));
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);

      await user.click(screen.getByRole('button', { name: 'Pause draft' }));
      await screen.findByRole('alert');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(screen.getByRole('alert')).toHaveTextContent('Only live drafts can be paused');

      await user.click(screen.getByRole('button', { name: 'Pause draft' }));
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a pause success once someone resumes the draft', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const { rerender } = render(
      <DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Pause draft' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Draft paused.'));

    rerender(<DraftControls draftId="draft-1" draftStatus="PAUSED" isLeagueOwner />);
    expect(screen.getByRole('status')).toHaveTextContent('Draft paused.');

    rerender(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('hides a pause failure that lands after another commissioner paused the draft', async () => {
    let refuse: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        refuse = resolve;
      })
    );
    const { rerender } = render(
      <DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Pause draft' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    rerender(<DraftControls draftId="draft-1" draftStatus="PAUSED" isLeagueOwner />);
    await act(async () => {
      refuse(refusal('Only live drafts can be paused', 400, 'BAD_REQUEST'));
    });

    expect(screen.queryByRole('alert')).toBeNull();

    rerender(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('still says it is resuming when the live status gets there first', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { rerender } = render(
      <DraftControls draftId="draft-1" draftStatus="PAUSED" isLeagueOwner />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Resume draft' }));
    expect(await screen.findByText('Resuming…')).toBeInTheDocument();

    rerender(<DraftControls draftId="draft-1" draftStatus="LIVE" isLeagueOwner />);
    expect(screen.getByText('Resuming…')).toBeInTheDocument();
    expect(screen.queryByText('Pausing…')).toBeNull();
  });
});
