import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authenticatedFetch } = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch }));

import { ProcessDueClaims } from '@/components/waivers/ProcessDueClaims';

const onProcessed = vi.fn(async () => undefined);

async function run(confirm = true): Promise<void> {
  const user = userEvent.setup();
  render(<ProcessDueClaims leagueId="league-1" userId="user-1" onProcessed={onProcessed} />);
  await user.click(screen.getByRole('button', { name: 'Process due claims' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Process due claims?' });
  await user.click(
    within(dialog).getByRole('button', { name: confirm ? 'Process due claims' : 'Cancel' })
  );
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('ProcessDueClaims', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('says it settles only due claims, and runs nothing until confirmed', async () => {
    await run(false);

    expect(screen.getByText(/Settles claims that are due now/)).toBeInTheDocument();
    expect(authenticatedFetch).not.toHaveBeenCalled();
  });

  it('runs waivers through the league endpoint, counts the outcomes and reads the lists again', async () => {
    authenticatedFetch.mockResolvedValue(
      answer({
        processed: 3,
        results: [{ status: 'SUCCESSFUL' }, { status: 'FAILED' }, { status: 'FAILED' }],
      })
    );
    await run();

    expect(await screen.findByRole('status')).toHaveTextContent(
      '3 claims settled: 1 awarded, 2 not awarded.'
    );
    expect(authenticatedFetch).toHaveBeenCalledExactlyOnceWith(
      '/api/leagues/league-1/waivers/process',
      { method: 'POST' },
      'user-1'
    );
    expect(onProcessed).toHaveBeenCalledOnce();
  });

  it('says nothing was settled when no claim was due', async () => {
    authenticatedFetch.mockResolvedValue(answer({ processed: 0, results: [] }));
    await run();

    expect(await screen.findByRole('status')).toHaveTextContent('No claims were settled.');
  });

  it('says another run is under way', async () => {
    authenticatedFetch.mockResolvedValue(answer({ error: 'already running' }, 409));
    await run();

    expect(await screen.findByRole('alert')).toHaveTextContent('Another waiver run is under way');
    expect(onProcessed).not.toHaveBeenCalled();
  });

  it('reads the lists again after a run that stopped part way', async () => {
    authenticatedFetch.mockResolvedValue(answer({ error: 'boom' }, 500));
    await run();

    expect(await screen.findByRole('alert')).toHaveTextContent('The run did not finish.');
    expect(onProcessed).toHaveBeenCalledOnce();
  });
});
