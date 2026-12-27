import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialReportCase } from '@/types/social';

import SocialReportsPanel from './SocialReportsPanel';

const { authenticatedFetch } = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch }));

const URL = '/api/leagues/league-1/social/reports';

function reportCase(overrides: Partial<SocialReportCase> = {}): SocialReportCase {
  return {
    contentType: 'message',
    contentId: 'message-1',
    place: 'direct-message',
    authorName: 'Magpies',
    state: 'unchanged',
    copies: [{ text: 'Rude words at https://bad.example' }],
    reports: [
      {
        id: 'report-1',
        reason: 'threats',
        details: 'Second time',
        reporterName: 'Hawks',
        reportedAt: '2026-12-13T01:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200 });
const refuse = (status: number, message: string) =>
  new Response(JSON.stringify({ success: false, error: { message } }), { status });

/** Lists `lists` in turn (the last one repeats) and answers every decision with `resolve`. */
function serve(lists: SocialReportCase[][], resolve: () => Response = () => ok({ closed: 1 })) {
  let loads = 0;
  authenticatedFetch.mockImplementation(async (url: string) => {
    if (url === URL) return ok({ cases: lists[Math.min(loads++, lists.length - 1)] });
    if (url === `${URL}/resolve`) return resolve();
    throw new Error(`unexpected ${url}`);
  });
}

const renderPanel = () => render(<SocialReportsPanel leagueId="league-1" currentUserId="user-1" />);
const decisions = () =>
  authenticatedFetch.mock.calls
    .filter(([url]) => url === `${URL}/resolve`)
    .map(([, init]) => JSON.parse(init.body));

describe('SocialReportsPanel', () => {
  beforeEach(() => {
    authenticatedFetch.mockReset();
  });

  it('shows what was reported, why and by whom, with a reported link as plain text', async () => {
    serve([[reportCase()]]);
    renderPanel();
    expect(screen.getByText('Loading reports…')).toBeInTheDocument();

    const card = await screen.findByRole('article', { name: 'Direct message from Magpies' });
    expect(within(card).getByText('Rude words at https://bad.example')).toBeInTheDocument();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('One report');
    expect(card).toHaveTextContent('Threats · Hawks ·');
    expect(card).toHaveTextContent('Second time');
  });

  it('closes a report about a coach, with nothing to take down', async () => {
    const user = userEvent.setup();
    serve([
      [
        reportCase({
          contentType: 'member',
          contentId: 'member-2',
          place: 'coach',
          copies: [{ text: 'Magpies' }],
        }),
      ],
    ]);
    renderPanel();

    const card = await screen.findByRole('article', { name: 'Coach: Magpies' });
    expect(within(card).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: /^Close report/ }));

    expect(await screen.findByText('Report closed.')).toBeInTheDocument();
    expect(decisions()).toEqual([
      { contentType: 'member', contentId: 'member-2', action: 'dismiss' },
    ]);
  });

  it('leaves the reporter out when the server does', async () => {
    const [report] = reportCase().reports;
    serve([[reportCase({ reports: [{ ...report, reporterName: null }] })]]);
    renderPanel();
    const card = await screen.findByRole('article');
    expect(card).toHaveTextContent('Threats · 13 Dec');
  });

  it('removes only after a confirm that says it cannot be undone, then focuses the heading', async () => {
    serve([[reportCase()]]);
    const user = userEvent.setup();
    renderPanel();
    const remove = await screen.findByRole('button', { name: 'Remove message from Magpies' });

    await user.click(remove);
    const dialog = screen.getByRole('alertdialog', { name: 'Remove this message?' });
    expect(dialog).toHaveTextContent('This cannot be undone.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(decisions()).toEqual([]);
    expect(remove).toHaveFocus();

    await user.click(remove);
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove message' })
    );
    expect(await screen.findByText('Message removed and its reports closed.')).toBeInTheDocument();
    expect(decisions()).toEqual([
      { contentType: 'message', contentId: 'message-1', action: 'remove' },
    ]);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByText(/^No reports to review/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reports' })).toHaveFocus();
  });

  it('dismisses in one step and keeps the other cases', async () => {
    serve([
      [reportCase(), reportCase({ contentType: 'post', contentId: 'message-1', place: 'post' })],
    ]);
    const user = userEvent.setup();
    renderPanel();
    await user.click(
      await screen.findByRole('button', {
        name: 'Dismiss report about the message from Magpies',
      })
    );
    expect(await screen.findByText('Report dismissed. The message stays up.')).toBeInTheDocument();
    // The same id on another kind of content is another case.
    expect(screen.getByRole('article', { name: 'Post from Magpies' })).toBeInTheDocument();
  });

  it.each([
    ['deleted-by-author', 'Deleted by the author'],
    ['removed', 'Already taken down'],
  ] as const)('offers only to close a report on %s content', async (state, label) => {
    serve([[reportCase({ state })]]);
    const user = userEvent.setup();
    renderPanel();
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Close report/ }));
    expect(await screen.findByText('Report closed.')).toBeInTheDocument();
    expect(decisions()).toMatchObject([{ action: 'dismiss' }]);
  });

  it('labels an edit, and shows both versions when reports straddle it', async () => {
    serve([[reportCase({ state: 'edited', copies: [{ text: 'Before' }, { text: 'After' }] })]]);
    renderPanel();
    expect(await screen.findByText('Edited since')).toBeInTheDocument();
    expect(screen.getByText('When first reported')).toBeInTheDocument();
    expect(screen.getByText('Reported again after an edit')).toBeInTheDocument();
  });

  it('says so and reloads when another commissioner got there first', async () => {
    serve([[reportCase()], []], () =>
      refuse(409, 'Another commissioner has already handled this report.')
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Dismiss report/ }));

    expect(
      await screen.findByText('Another commissioner has already handled this report.')
    ).toBeInTheDocument();
    expect(await screen.findByText(/^No reports to review/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reports' })).toHaveFocus();
  });

  it('keeps the case and says what failed when a decision does not go through', async () => {
    serve([[reportCase()]], () => refuse(500, 'League social content is temporarily unavailable'));
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Dismiss report/ }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The report was not closed.');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByRole('button', { name: /^Dismiss report/ })).toBeEnabled();
  });

  it('offers a retry when the list cannot load', async () => {
    authenticatedFetch.mockResolvedValueOnce(refuse(500, 'Down'));
    const user = userEvent.setup();
    renderPanel();
    expect(await screen.findByRole('alert')).toHaveTextContent('Reports could not load.');

    serve([[reportCase()]]);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article')).toBeInTheDocument();
  });
});
