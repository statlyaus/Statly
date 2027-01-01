import { render } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { SocialMessage } from '@/types/social';

import ChatAnnouncer from './ChatAnnouncer';

const message = (minute: number, isOwn = false): SocialMessage => ({
  id: `m-${minute}`,
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: `Message ${minute} <@cats>`,
  author: { userId: 'u', displayName: 'Alex', teamName: 'Dogs' },
  createdAt: new Date(Date.UTC(2026, 3, 10, 10, minute)).toISOString(),
  moderationStatus: 'active',
  isOwn,
  mentions: [{ memberId: 'cats', teamName: 'Cats' }],
});

it('reads out what arrives at the end, and not what loads above or was there on opening', () => {
  const list = [message(10), message(11)];
  const { container, rerender } = render(<ChatAnnouncer messages={list} active />);
  expect(container).toHaveTextContent('');
  rerender(<ChatAnnouncer messages={[message(1), ...list]} active />);
  expect(container).toHaveTextContent('');

  rerender(<ChatAnnouncer messages={[...list, message(12)]} active />);
  expect(container).toHaveTextContent('Alex: Message 12 @Cats');
  rerender(<ChatAnnouncer messages={[...list, message(12), message(13), message(14)]} active />);
  expect(container).toHaveTextContent('2 new messages');
});
