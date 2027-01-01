import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { LeagueSocialShellProps } from '@/components/league/social/LeagueSocialShell';

import SocialPageClient from './SocialPageClient';

const shell = vi.hoisted(() => ({ props: null as unknown }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/components/league/LeagueTabNav', () => ({ LeagueTabNav: () => null }));
vi.mock('@/components/league/LeaguePhoneTabBar', () => ({ LeaguePhoneTabBar: () => null }));
vi.mock('@/components/league/useLeagueSocialUnread', () => ({ useLeagueSocialUnread: () => 0 }));
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  activityDiscussionContext: vi.fn(),
  useLeagueSocialWidget: () => ({ open: vi.fn() }),
}));
vi.mock('@/components/league/social', () => ({
  DM_INBOX: 'inbox',
  LeagueSocialShell: (props: unknown) => {
    shell.props = props;
    return null;
  },
}));

const BOARD = '/leagues/league-1/social?view=board';
const CHAT = '/leagues/league-1/social?view=chat';
const address = () => window.location.pathname + window.location.search;
const props = () => shell.props as LeagueSocialShellProps;

/** Opens the page at an address. The result runs a change, then renders the address it left. */
function openPage(at: string, view: 'board' | 'chat'): (change: () => void) => void {
  window.history.pushState(null, '', at);
  const page = () => (
    <SocialPageClient
      leagueId="league-1"
      leagueName="Access League"
      userId="user-1"
      initialView={view}
      settingsAccess={{ isAdmin: false, canAccessCompetitionRules: false }}
    />
  );
  const { rerender } = render(page());
  return (change) => {
    act(change);
    rerender(page());
  };
}

beforeEach(() => {
  shell.props = null;
});

it('gives a discussion its own address, and closing it goes back to the list', async () => {
  const show = openPage(BOARD, 'board');
  const entries = window.history.length;

  show(() => props().onPostChange?.('post-1'));
  expect(address()).toBe(`${BOARD}&post=post-1`);
  expect(window.history.length).toBe(entries + 1);
  expect(props().postId).toBe('post-1');

  show(() => props().onPostChange?.(null));
  await waitFor(() => expect(address()).toBe(BOARD));
  expect(window.history.length).toBe(entries + 1);
});

it('closes a discussion that was opened from a link without leaving the page', () => {
  const show = openPage(`${BOARD}&post=post-1`, 'board');
  const entries = window.history.length;

  show(() => props().onPostChange?.(null));

  expect(address()).toBe(BOARD);
  expect(window.history.length).toBe(entries);
});

it('steps from league chat to the inbox to a conversation, and back out again', async () => {
  const show = openPage(CHAT, 'chat');

  show(() => props().onDmChange?.('inbox'));
  expect(address()).toBe(`${CHAT}&dm=inbox`);
  show(() => props().onDmChange?.('conversation-1'));
  expect(address()).toBe(`${CHAT}&dm=conversation-1`);

  show(() => props().onDmChange?.('inbox'));
  await waitFor(() => expect(address()).toBe(`${CHAT}&dm=inbox`));
  show(() => props().onDmChange?.(null));
  await waitFor(() => expect(address()).toBe(CHAT));
});
