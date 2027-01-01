import { render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import type { SocialMessage } from '@/types/social';

import LeagueChatPanel from './LeagueChatPanel';

const message = (number: number): SocialMessage => ({
  id: `message-${number}`,
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: `Line ${number}`,
  author: { userId: 'user-2', memberId: 'member-2', displayName: 'Alex', teamName: 'Magpies' },
  createdAt: new Date(Date.UTC(2026, 6, 19, 10, number)).toISOString(),
  moderationStatus: 'active',
  isOwn: false,
});

/** A chat that gives one older message a page, down to the first. */
function PagedChat({ newest, linked }: { newest: number; linked: string }): React.JSX.Element {
  const [oldest, setOldest] = useState(newest);
  const messages = Array.from({ length: newest - oldest + 1 }, (_, index) =>
    message(oldest + index)
  );
  return (
    <LeagueChatPanel
      messages={messages}
      linkedMessageId={linked}
      status={{
        hasEarlierMessages: oldest > 1,
        loading: false,
        loadingEarlier: false,
        sending: false,
      }}
      permissions={{ canPublish: true, canManage: false }}
      actions={{
        onRetry: () => {},
        onLoadEarlier: () => setOldest((current) => current - 1),
        onSend: async () => {},
        onReport: async () => {},
        onBlock: async () => {},
        onRemove: async () => {},
      }}
    />
  );
}

describe('a link to one chat message', () => {
  it('loads earlier pages until the message is there, then focuses it', async () => {
    render(<PagedChat newest={6} linked="message-2" />);

    await waitFor(() => expect(screen.getByText('Line 2').closest('article')).toHaveFocus());
    expect(screen.queryByText('Line 1')).not.toBeInTheDocument();
  });

  it('says so when the message is no longer in the chat', async () => {
    render(<PagedChat newest={3} linked="message-gone" />);

    expect(await screen.findByText('That message is no longer in this chat.')).toBeInTheDocument();
  });

  it('stops after ten pages and leaves the rest to the reader', async () => {
    render(<PagedChat newest={40} linked="message-1" />);

    expect(await screen.findByText(/That message is further back/)).toBeInTheDocument();
    expect(screen.getByText('Line 30')).toBeInTheDocument();
    expect(screen.queryByText('Line 29')).not.toBeInTheDocument();
  });
});
