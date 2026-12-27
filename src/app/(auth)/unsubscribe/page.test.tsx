import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ readEmailSubscription: vi.fn() }));

vi.mock('@/server/notifications/emailUnsubscribe', () => mocks);

import UnsubscribePage from './page';

const league = { id: 'league-1', name: 'Sunday Footy' };

async function open(params: Record<string, string>) {
  render(await UnsubscribePage({ searchParams: Promise.resolve(params) }));
}

describe('unsubscribe page', () => {
  beforeEach(() => vi.resetAllMocks());

  it('asks before turning emails off, and names the league', async () => {
    mocks.readEmailSubscription.mockResolvedValue({ state: 'on', league });
    await open({ token: 'a.b' });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Stop league emails?');
    expect(screen.getByText(/league emails from Sunday Footy/)).toBeInTheDocument();
    const form = screen.getByRole('button', { name: 'Turn off league emails' }).closest('form');
    expect(form).toHaveAttribute('method', 'post');
    expect(form).toHaveAttribute('action', '/api/notifications/unsubscribe?token=a.b');
  });

  it('says when the change did not save', async () => {
    mocks.readEmailSubscription.mockResolvedValue({ state: 'on', league });
    await open({ token: 'a.b', failed: '1' });
    expect(screen.getByRole('alert')).toHaveTextContent('Your league emails are still on.');
  });

  it('confirms once emails are off and links to where to turn them back on', async () => {
    mocks.readEmailSubscription.mockResolvedValue({ state: 'off', league });
    await open({ token: 'a.b', failed: '1' });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('League emails are off');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open team settings' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=team-settings'
    );
  });

  it('names tip reminders for a tipping link, and never league emails', async () => {
    mocks.readEmailSubscription.mockResolvedValue({ state: 'on', topic: 'tipping', league: null });
    await open({ token: 'a.b' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Stop tip reminders?');
    expect(screen.getByRole('button', { name: 'Turn off tip reminders' })).toBeInTheDocument();
    expect(screen.queryByText(/league emails|trade emails/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open My tips' })).toHaveAttribute(
      'href',
      'https://tipping.statly.com.au/tipping/play'
    );
  });

  it('explains an expired or broken link', async () => {
    mocks.readEmailSubscription.mockResolvedValue({ state: 'invalid' });
    await open({});
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'This link no longer works'
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
