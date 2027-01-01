import { render, screen, within } from '@testing-library/react';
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

  it('outlines only messages that mention the viewer, under current team names', () => {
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
    expect(mention).toHaveClass('border-primary', 'bg-card');
    expect(within(mention).getByText('Mentions you')).toBeInTheDocument();
    expect(within(mention).getByText('@My Team')).toHaveClass('bg-product-accent');
    expect(within(mention).getByText('@Cats')).toHaveAttribute('data-mention');
    expect(within(mention).getByText('@former member')).toHaveAttribute('data-mention');
    expect(mention).not.toHaveTextContent('<@');
    // A hand-typed @name is plain text and outlines nothing.
    expect(typed).toHaveAccessibleName('Message from Alex Smith');
    expect(typed.querySelector('[data-mention]')).toBeNull();
    expect(ownMessage).toHaveClass('bg-secondary');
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

  it('lets a member dismiss a send error and returns focus to the composer', async () => {
    const user = userEvent.setup();
    const onDismissSubmitError = vi.fn();
    render(
      <LeagueChatPanel
        messages={[]}
        status={{
          hasEarlierMessages: false,
          loading: false,
          loadingEarlier: false,
          sending: false,
          submitError: 'Connection interrupted',
        }}
        permissions={{ canPublish: true, canManage: false }}
        composer={{ onDismissSubmitError }}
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

    await user.click(screen.getByRole('button', { name: 'Dismiss send error' }));

    expect(onDismissSubmitError).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message league chat' })).toHaveFocus();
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
      expect(own.querySelector('.flex-row-reverse')).not.toBeNull();
      expect(other.querySelector('.flex-row-reverse')).toBeNull();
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
      expect(screen.getAllByRole('article')[1]).toHaveTextContent('Edited');
    });
  });
});
