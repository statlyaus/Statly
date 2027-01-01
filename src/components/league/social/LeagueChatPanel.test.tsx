import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { SocialMessage } from '@/types/social';

import LeagueChatPanel, { type LeagueChatPanelProps } from './LeagueChatPanel';

const memberMessage: SocialMessage = {
  id: 'message-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: 'Review https://statly.dev/trade before voting.',
  author: {
    userId: 'user-1',
    memberId: 'member-1',
    displayName: 'Alex Smith',
    teamName: 'Smith Squad',
  },
  createdAt: '2026-07-19T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: false,
};

const systemMessage: SocialMessage = {
  ...memberMessage,
  id: 'message-2',
  type: 'system',
  content: 'Player drafted',
  author: null,
  createdAt: '2026-07-19T10:01:00.000Z',
};

const gifMessage: SocialMessage = {
  ...memberMessage,
  id: 'message-giphy',
  content: '',
  gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
};

function renderPanel(messages: SocialMessage[] = [], extra: Partial<LeagueChatPanelProps> = {}) {
  return render(
    <LeagueChatPanel
      messages={messages}
      status={{
        hasEarlierMessages: false,
        loading: false,
        loadingEarlier: false,
        sending: false,
      }}
      permissions={{ canPublish: true, canManage: false }}
      actions={{
        onRetry: vi.fn(),
        onLoadEarlier: vi.fn(),
        onSend: vi.fn(),
        onReport: vi.fn(),
        onBlock: vi.fn(),
        onRemove: vi.fn(),
      }}
      {...extra}
    />
  );
}

describe('LeagueChatPanel', () => {
  it('renders the empty state and an accessible composer', () => {
    renderPanel();
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message league chat' })).toHaveAttribute(
      'maxlength',
      '1000'
    );
  });

  it('renders safe external links and keeps system activity out of member chat', () => {
    renderPanel([memberMessage, systemMessage]);
    expect(
      screen.getByRole('link', { name: 'https://statly.dev/trade (opens in a new tab)' })
    ).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByText('Player drafted')).not.toBeInTheDocument();
    expect(screen.getByText('Alex Smith')).toBeInTheDocument();
    expect(screen.getByText('Smith Squad')).toBeInTheDocument();
  });

  it('says why earlier messages did not load while others are on screen', () => {
    renderPanel([memberMessage], {
      status: {
        hasEarlierMessages: true,
        loading: false,
        loadingEarlier: false,
        sending: false,
        earlierError: 'You are offline.',
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('You are offline.');
    expect(screen.getByRole('button', { name: 'Load earlier messages' })).toBeEnabled();
  });

  it('groups consecutive messages from the same author into one identity block', () => {
    renderPanel([
      memberMessage,
      {
        ...memberMessage,
        id: 'message-follow-up',
        content: 'One more detail.',
        createdAt: '2026-07-19T10:02:00.000Z',
      },
    ]);

    expect(screen.getAllByText('Alex Smith')).toHaveLength(1);
    expect(screen.getByText('One more detail.')).toBeInTheDocument();
  });

  it('links each coach to their team page, unless they have left the league', () => {
    renderPanel([
      memberMessage,
      {
        ...memberMessage,
        id: 'message-left',
        author: {
          userId: 'user-9',
          memberId: 'member-9',
          displayName: 'Former member',
          teamName: 'Old Squad',
        },
      },
    ]);

    expect(screen.getByRole('link', { name: 'Alex Smith Smith Squad' })).toHaveAttribute(
      'href',
      '/leagues/league-1/teams/member-1'
    );
    expect(screen.getByText('Former member')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Former member/ })).not.toBeInTheDocument();
  });

  it('tints only messages that mention the viewer, under current team names', () => {
    renderPanel(
      [
        {
          ...memberMessage,
          content: '<@member-me> please review, cc <@member-3> and <@gone>.',
          mentions: [
            { memberId: 'member-me', teamName: 'My Team' },
            { memberId: 'member-3', teamName: 'Cats' },
          ],
        },
        {
          ...memberMessage,
          id: 'message-typed',
          content: '@Alex typed by hand',
          createdAt: '2026-07-19T10:01:00.000Z',
          mentions: [],
        },
        {
          ...memberMessage,
          id: 'message-own',
          content: 'I will take a look.',
          createdAt: '2026-07-19T10:02:00.000Z',
          isOwn: true,
        },
      ],
      { viewerMemberId: 'member-me' }
    );

    const [mention, typed, ownMessage] = screen.getAllByRole('article');
    expect(mention).toHaveAccessibleName('Message mentioning you from Alex Smith');
    expect(mention).toHaveClass('bg-secondary');
    expect(within(mention).getByText('@My Team')).toHaveAttribute('data-mention');
    expect(within(mention).getByText('@Cats')).toHaveAttribute('data-mention');
    expect(within(mention).getByText('@former member')).toHaveAttribute('data-mention');
    expect(mention).not.toHaveTextContent('<@');
    // A hand-typed @name is plain text and tints nothing.
    expect(typed).toHaveAccessibleName('Message from Alex Smith');
    expect(typed.querySelector('[data-mention]')).toBeNull();
    expect(typed).not.toHaveClass('bg-secondary');
    expect(ownMessage).toHaveClass('ground-cobalt');
  });

  it('opens the report dialog above the chat pop-up, which fills a phone screen at z-60', async () => {
    const user = userEvent.setup();
    renderPanel([memberMessage]);

    await user.click(screen.getByRole('button', { name: /^Message options for/ }));
    await user.click(screen.getByRole('button', { name: 'Report' }));

    const layer = screen
      .getByRole('dialog', { name: 'Report message' })
      .closest<HTMLElement>('[style*="z-index"]');
    expect(Number(layer?.style.zIndex)).toBeGreaterThan(60);
  });

  it('renders a durable GIPHY fallback when the Web SDK key is not configured', async () => {
    renderPanel([gifMessage]);

    expect(
      await screen.findByRole('link', { name: 'View GIF on GIPHY (opens in a new tab)' })
    ).toHaveAttribute('href', 'https://giphy.com/gifs/xT9IgG50Fb7Mi0prBC');
  });

  it('does not resolve or render GIF media after a message is removed', () => {
    renderPanel([
      {
        ...gifMessage,
        deletedAt: '2026-07-19T10:05:00.000Z',
        moderationStatus: 'removed',
      },
    ]);

    expect(screen.getByText('Message removed')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GIF/i })).not.toBeInTheDocument();
  });

  it('sends and clears structured discussion context only after a successful message', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const onClearComposerContext = vi.fn();
    render(
      <LeagueChatPanel
        messages={[]}
        status={{
          hasEarlierMessages: false,
          loading: false,
          loadingEarlier: false,
          sending: false,
        }}
        permissions={{ canPublish: true, canManage: false }}
        composer={{
          context: {
            type: 'player',
            id: 'player-1',
            title: 'Jordan Example',
            subtitle: 'MID · Statly United',
            metadata: { status: 'Available' },
          },
          onClearContext: onClearComposerContext,
        }}
        actions={{
          onRetry: vi.fn(),
          onLoadEarlier: vi.fn(),
          onSend,
          onReport: vi.fn(),
          onBlock: vi.fn(),
          onRemove: vi.fn(),
        }}
      />
    );

    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Message league chat' }), 'Worth a look');
    await user.keyboard('{Enter}');

    expect(onSend).toHaveBeenCalledWith({
      content: 'Worth a look',
      context: expect.objectContaining({ type: 'player', id: 'player-1' }),
      idempotencyKey: expect.stringMatching(/^chat:/),
    });
    expect(onClearComposerContext).toHaveBeenCalledTimes(1);
    // While it is being written the card is not a link, so a press cannot leave the message behind.
    expect(screen.getByText('Jordan Example')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Jordan Example' })).not.toBeInTheDocument();
    expect(screen.queryByText('Available')).not.toBeInTheDocument();
  });

  it('shows a read-only explanation without composer affordances before standards acceptance', () => {
    render(
      <LeagueChatPanel
        messages={[]}
        status={{
          hasEarlierMessages: false,
          loading: false,
          loadingEarlier: false,
          sending: false,
        }}
        permissions={{ canPublish: false, canManage: false }}
        actions={{
          onRetry: vi.fn(),
          onLoadEarlier: vi.fn(),
          onSend: vi.fn(),
          onReport: vi.fn(),
          onBlock: vi.fn(),
          onRemove: vi.fn(),
        }}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Accept the community standards above before sending messages.'
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a GIF' })).not.toBeInTheDocument();
  });

  it('shows a read-only mute explanation without a disabled composer', () => {
    const mutedUntil = '2099-01-01T00:00:00.000Z';
    render(
      <LeagueChatPanel
        messages={[]}
        status={{
          hasEarlierMessages: false,
          loading: false,
          loadingEarlier: false,
          sending: false,
        }}
        permissions={{ canPublish: true, canManage: false, mutedUntil }}
        actions={{
          onRetry: vi.fn(),
          onLoadEarlier: vi.fn(),
          onSend: vi.fn(),
          onReport: vi.fn(),
          onBlock: vi.fn(),
          onRemove: vi.fn(),
        }}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'You can read chat, but cannot send until'
    );
    expect(screen.getByRole('time')).toHaveAttribute('datetime', mutedUntil);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows a message at once, keeps the box free, and keeps a failed one with its reason', async () => {
    const user = userEvent.setup();
    let fail: (error: Error) => void = () => {};
    const onSend = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        })
    );
    const onDismissSubmitError = vi.fn();
    render(
      <LeagueChatPanel
        messages={[memberMessage]}
        status={{ hasEarlierMessages: false, loading: false, loadingEarlier: false, sending: true }}
        permissions={{ canPublish: true, canManage: false }}
        composer={{ onDismissSubmitError }}
        actions={{
          onRetry: vi.fn(),
          onLoadEarlier: vi.fn(),
          onSend,
          onReport: vi.fn(),
          onBlock: vi.fn(),
          onRemove: vi.fn(),
        }}
      />
    );
    const box = screen.getByRole('textbox', { name: 'Message league chat' });
    await user.type(box, 'Go Pies{Enter}');
    expect(screen.getByRole('article', { name: 'Your message, sending' })).toHaveTextContent(
      'Go Pies'
    );
    expect(box).toHaveValue('');
    await user.type(box, 'next');
    expect(box).toHaveValue('next');

    await act(async () => fail(new Error('Connection interrupted')));
    expect(screen.getByRole('alert')).toHaveTextContent('Not sent. Connection interrupted');
    expect(box).toHaveValue('next');
    expect(onDismissSubmitError).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    expect(onSend.mock.calls[1][0]).toEqual(onSend.mock.calls[0][0]);
  });

  it('marks where the coach left off, and keeps the mark once the chat is read', () => {
    const other = (id: string, minute: number): SocialMessage => ({
      ...memberMessage,
      id,
      content: id,
      createdAt: new Date(Date.UTC(2026, 6, 15, 1, minute)).toISOString(),
    });
    const panel = (unread: number | undefined, visible = true) => (
      <LeagueChatPanel
        messages={[other('read', 1), other('first new', 2), other('second new', 3)]}
        status={{
          hasEarlierMessages: false,
          loading: false,
          loadingEarlier: false,
          sending: false,
          unread,
        }}
        permissions={{ canPublish: true, canManage: false }}
        visible={visible}
        actions={{
          onRetry: vi.fn(),
          onLoadEarlier: vi.fn(),
          onSend: vi.fn(),
          onReport: vi.fn(),
          onBlock: vi.fn(),
          onRemove: vi.fn(),
        }}
      />
    );
    const { rerender } = render(panel(2));
    const line = screen.getByText('New messages').closest('li');
    expect(line?.nextElementSibling).toHaveTextContent('first new');
    rerender(panel(0));
    expect(screen.getByText('New messages')).toBeInTheDocument();
    rerender(panel(0, false));
    rerender(panel(0));
    expect(screen.queryByText('New messages')).not.toBeInTheDocument();
  });

  describe('own message actions', () => {
    const ownMessage: SocialMessage = { ...memberMessage, id: 'own-1', isOwn: true };

    function renderOwn(
      overrides: Partial<React.ComponentProps<typeof LeagueChatPanel>> = {},
      messages: SocialMessage[] = [ownMessage],
      container?: HTMLElement
    ) {
      const onEdit = vi.fn().mockResolvedValue(undefined);
      const onDelete = vi.fn().mockResolvedValue(undefined);
      render(
        <LeagueChatPanel
          messages={messages}
          status={{
            hasEarlierMessages: false,
            loading: false,
            loadingEarlier: false,
            sending: false,
          }}
          permissions={{ canPublish: true, canManage: false }}
          actions={{
            onRetry: vi.fn(),
            onLoadEarlier: vi.fn(),
            onSend: vi.fn(),
            onReport: vi.fn(),
            onBlock: vi.fn(),
            onRemove: vi.fn(),
            onEdit,
            onDelete,
          }}
          {...overrides}
        />,
        { container }
      );
      return { onEdit, onDelete };
    }

    async function openOptions(user: ReturnType<typeof userEvent.setup>, index = 0) {
      await user.click(screen.getAllByRole('button', { name: /^Message options for/ })[index]);
    }

    it('reacts from the options, and takes a reaction back from under the message', async () => {
      const user = userEvent.setup();
      const onReact = vi.fn().mockResolvedValue(undefined);
      const reacted: SocialMessage = {
        ...memberMessage,
        reactions: [
          {
            emoji: '🔥',
            coaches: [
              { memberId: 'me', teamName: 'Mine' },
              { memberId: 'cats', teamName: 'Cats' },
            ],
          },
        ],
      };
      const actions = {
        onRetry: vi.fn(),
        onLoadEarlier: vi.fn(),
        onSend: vi.fn(),
        onReport: vi.fn(),
        onBlock: vi.fn(),
        onRemove: vi.fn(),
        onReact,
      };
      renderOwn({ actions, viewerMemberId: 'me' }, [reacted]);

      const fire = screen.getByRole('button', { name: 'Fire: You, Cats' });
      expect(fire).toHaveAttribute('aria-pressed', 'true');
      await user.click(fire);
      expect(onReact).toHaveBeenLastCalledWith(memberMessage.id, '🔥', false);

      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Laugh' }));
      expect(onReact).toHaveBeenLastCalledWith(memberMessage.id, '😂', true);
      expect(screen.queryByRole('group', { name: 'React' })).not.toBeInTheDocument();

      onReact.mockRejectedValueOnce(new Error('You are muted.'));
      await user.click(fire);
      expect(await screen.findByRole('alert')).toHaveTextContent('You are muted.');
    });

    it('closes the options on Escape without passing it on to the chat panel', async () => {
      const user = userEvent.setup();
      renderOwn({}, [ownMessage]);
      const unused = vi.fn((event: KeyboardEvent) => !event.defaultPrevented);
      window.addEventListener('keydown', unused);
      await openOptions(user);
      await user.keyboard('{Escape}');
      window.removeEventListener('keydown', unused);
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
      expect(unused).toHaveLastReturnedWith(false);
    });

    it('closes the options on a tap elsewhere or Escape inside the phone chat sheet, a dialog itself', async () => {
      const user = userEvent.setup();
      const sheet = document.body.appendChild(document.createElement('div'));
      sheet.setAttribute('role', 'dialog');
      renderOwn({}, [ownMessage], sheet);
      const edit = () => screen.queryByRole('button', { name: 'Edit' });

      await openOptions(user);
      await user.click(screen.getByRole('region', { name: 'League chat' }));
      expect(edit()).not.toBeInTheDocument();

      await openOptions(user);
      await user.keyboard('{Escape}');
      expect(edit()).not.toBeInTheDocument();
      sheet.remove();
    });

    it('keeps actions behind one options button per message', async () => {
      const user = userEvent.setup();
      renderOwn({}, [ownMessage, { ...memberMessage, id: 'other-1' }]);

      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /report/i })).not.toBeInTheDocument();

      const own = screen.getByRole('button', { name: 'Message options for your message' });
      expect(own).toHaveAttribute('aria-expanded', 'false');
      await user.click(own);
      expect(own).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /report/i })).not.toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Message options for Alex Smith’s message' })
      );
      expect(screen.getByRole('button', { name: /report/i })).toBeInTheDocument();
      expect(own).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    });

    it('puts the member’s own messages on the right and labels them "You"', () => {
      renderOwn({}, [
        { ...memberMessage, id: 'other-1' },
        {
          ...ownMessage,
          author: { userId: 'user-me', memberId: 'member-me', displayName: 'Me', teamName: 'Mine' },
          createdAt: '2026-07-19T10:03:00.000Z',
        },
      ]);

      const [other, own] = screen.getAllByRole('listitem');
      expect(other).toHaveTextContent('Alex Smith');
      expect(own).toHaveTextContent('You');
      expect(own).not.toHaveTextContent('Alex Smith');
      expect(own.querySelector('.justify-end')).not.toBeNull();
      expect(other.querySelector('.justify-end')).toBeNull();
    });

    it('saves an edit with Enter and closes the editor', async () => {
      const user = userEvent.setup();
      const { onEdit } = renderOwn();

      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const editor = screen.getByRole('textbox', { name: 'Edit your message' });
      expect(editor).toHaveFocus();
      await user.clear(editor);
      await user.type(editor, 'Corrected take{Enter}');

      expect(onEdit).toHaveBeenCalledWith('own-1', 'Corrected take');
      expect(screen.queryByRole('textbox', { name: 'Edit your message' })).not.toBeInTheDocument();
    });

    it('edits mentions as team names and saves them back as mentions', async () => {
      const user = userEvent.setup();
      const { onEdit } = renderOwn({}, [
        {
          ...ownMessage,
          content: 'Ping <@member-3>',
          mentions: [{ memberId: 'member-3', teamName: 'Cats' }],
        },
      ]);

      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const editor = screen.getByRole('textbox', { name: 'Edit your message' });
      expect(editor).toHaveValue('Ping @Cats');
      await user.type(editor, ' again{Enter}');

      expect(onEdit).toHaveBeenCalledWith('own-1', 'Ping <@member-3> again');
    });

    it('cancels an edit with Escape and keeps the editor open with the reason when saving fails', async () => {
      const user = userEvent.setup();
      const { onEdit } = renderOwn();

      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('textbox', { name: 'Edit your message' })).not.toBeInTheDocument();
      expect(onEdit).not.toHaveBeenCalled();

      onEdit.mockRejectedValueOnce(new Error('You are posting too quickly'));
      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.type(screen.getByRole('textbox', { name: 'Edit your message' }), ' again{Enter}');

      expect(await screen.findByRole('alert')).toHaveTextContent('You are posting too quickly');
      expect(screen.getByRole('textbox', { name: 'Edit your message' })).toBeEnabled();
    });

    it('deletes only after confirmation', async () => {
      const user = userEvent.setup();
      const { onDelete } = renderOwn();

      await openOptions(user);
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      expect(onDelete).not.toHaveBeenCalled();
      const confirm = screen.getByRole('group', { name: 'Delete your message' });
      expect(confirm).toHaveTextContent('The league will see “Message removed”.');

      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onDelete).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Delete' }));
      await user.click(
        within(screen.getByRole('group', { name: 'Delete your message' })).getByRole('button', {
          name: 'Delete',
        })
      );
      expect(onDelete).toHaveBeenCalledWith('own-1');
    });

    it('offers delete but not edit on a GIF-only message', async () => {
      const user = userEvent.setup();
      renderOwn({}, [{ ...gifMessage, id: 'own-gif', isOwn: true }]);

      await openOptions(user);
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });

    it('offers a muted member delete but not edit, and no options on a removed message', async () => {
      const user = userEvent.setup();
      renderOwn(
        {
          permissions: {
            canPublish: true,
            canManage: false,
            mutedUntil: '2099-01-01T00:00:00.000Z',
          },
        },
        [ownMessage, { ...ownMessage, id: 'own-removed', moderationStatus: 'removed' }]
      );

      expect(screen.getAllByRole('button', { name: /^Message options for/ })).toHaveLength(1);
      await openOptions(user);
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });

    it('marks an edited continuation message, not only the first of a run', () => {
      renderOwn({}, [
        ownMessage,
        {
          ...ownMessage,
          id: 'own-2',
          content: 'Second thought.',
          createdAt: '2026-07-19T10:01:00.000Z',
          editedAt: '2026-07-19T10:02:00.000Z',
        },
      ]);

      expect(screen.getAllByText('Edited')).toHaveLength(1);
      expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Edited');
    });
  });
});
