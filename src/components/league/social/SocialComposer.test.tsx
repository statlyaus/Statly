import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialComposerDraftScope } from './socialComposerDraft';
import SocialComposer from './SocialComposer';

const leagueScope: SocialComposerDraftScope = {
  userId: 'user-1',
  leagueId: 'league-1',
  leagueSeasonId: 'season-1',
  surface: { type: 'league-chat' },
};

function setFinePointer(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches,
      media: '(pointer: fine)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderComposer(
  overrides: Partial<React.ComponentProps<typeof SocialComposer>> = {}
): ReturnType<typeof render> {
  return render(
    <SocialComposer
      label="League message"
      placeholder="Message"
      submitLabel="Send message"
      maxLength={1000}
      submitOnEnter
      compact
      onSubmit={vi.fn()}
      {...overrides}
    />
  );
}

describe('SocialComposer', () => {
  beforeEach(() => {
    localStorage.clear();
    setFinePointer(true);
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.requestAnimationFrame = (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    };
  });

  it('puts a picked emoji at the caret and returns to the message box', async () => {
    const user = userEvent.setup();
    renderComposer({ emoji: true });
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'League message' });
    await user.type(box, 'Go Dees');
    box.setSelectionRange(2, 2);

    await user.click(screen.getByRole('button', { name: 'Add an emoji', hidden: true }));
    // The arrows move along a row and down a column.
    expect(screen.getByRole('button', { name: 'Tears of joy' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Smirk' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Fire' }));

    expect(box).toHaveValue('Go🔥 Dees');
    expect(box).toHaveFocus();
    expect(box.selectionStart).toBe(4);
    expect(screen.queryByRole('dialog', { name: 'Choose an emoji' })).not.toBeInTheDocument();
  });

  it('replaces selected text, even with the same emoji in a full message', async () => {
    const user = userEvent.setup();
    renderComposer({ emoji: true, maxLength: 5 });
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'League message' });
    const pickFire = async () => {
      await user.click(screen.getByRole('button', { name: 'Add an emoji', hidden: true }));
      await user.click(screen.getByRole('button', { name: 'Fire' }));
    };
    await user.type(box, 'Hello');
    box.setSelectionRange(0, 2);
    await pickFire();
    expect(box).toHaveValue('🔥llo');

    box.setSelectionRange(0, 2);
    await pickFire();
    expect(box).toHaveValue('🔥llo');
    expect(box).toHaveFocus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([2, 2]);
  });

  it('never lets an emoji take a message past its limit', async () => {
    const user = userEvent.setup();
    renderComposer({ emoji: true, maxLength: 5 });
    const box = screen.getByRole('textbox', { name: 'League message' });
    await user.type(box, 'Four');

    await user.click(screen.getByRole('button', { name: 'Add an emoji', hidden: true }));
    await user.click(screen.getByRole('button', { name: 'Fire' }));

    expect(box).toHaveValue('Four');
    expect(box).toHaveFocus();
  });

  it('leaves the plain draft alone when a queued discussion message moves the box back to it', async () => {
    const user = userEvent.setup();
    const scope = {
      userId: 'user-1',
      leagueId: 'league-1',
      leagueSeasonId: 'season-1',
      surface: { type: 'league-chat' as const },
    };
    function Chat() {
      const [discussing, setDiscussing] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setDiscussing(true)}>
            Discuss
          </button>
          <SocialComposer
            label="League message"
            placeholder="Message"
            submitLabel="Send message"
            maxLength={1000}
            submitOnEnter
            compact
            queued
            draftScope={discussing ? { ...scope, discussion: { type: 'trade', id: 't' } } : scope}
            onSubmit={() => setDiscussing(false)}
          />
        </>
      );
    }
    const view = render(<Chat />);
    const box = screen.getByRole('textbox', { name: 'League message' });
    await user.type(box, 'my plain draft');
    await user.click(screen.getByRole('button', { name: 'Discuss' }));
    expect(box).toHaveValue('');
    await user.type(box, 'nice trade{Enter}');
    expect(box).toHaveValue('my plain draft');
    view.unmount();
    render(<Chat />);
    expect(screen.getByRole('textbox', { name: 'League message' })).toHaveValue('my plain draft');
  });

  it('sends trimmed text with a stable attempt key and keeps Shift+Enter as a newline', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderComposer({ onSubmit });

    const input = screen.getByRole('textbox', { name: 'League message' });
    await user.type(input, 'First line{shift>}{enter}{/shift}Second line');
    expect(input).toHaveValue('First line\nSecond line');

    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledWith(
      'First line\nSecond line',
      expect.stringMatching(/^chat:/)
    );
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('distinguishes empty, enabled, loading, and error controls without opacity alone', async () => {
    const user = userEvent.setup();
    let rejectSubmission: ((error: Error) => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSubmission = reject;
        })
    );
    renderComposer({ onSubmit });

    const send = screen.getByRole('button', { name: 'Send message' });
    expect(send).toBeDisabled();
    expect(send).toHaveClass('disabled:text-muted-foreground');

    await user.type(screen.getByRole('textbox', { name: 'League message' }), 'State check');
    expect(send).toBeEnabled();
    expect(send).toHaveClass('bg-product-accent', 'text-product-accent-foreground');

    await user.click(send);
    const loading = screen.getByRole('button', { name: 'Sending message' });
    expect(loading).toBeDisabled();
    expect(loading).toHaveClass('cursor-wait', 'bg-product-accent');

    await act(async () => rejectSubmission?.(new Error('Connection interrupted')));
    const retry = await screen.findByRole('button', { name: 'Retry sending message' });
    expect(retry).toHaveClass('border-destructive', 'bg-card', 'text-destructive-text');
  });

  it('does not submit empty, touch-return, or active IME composition events', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const rendered = renderComposer({ onSubmit });
    const input = screen.getByRole('textbox', { name: 'League message' });

    await user.type(input, '   {Enter}');
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, 'IME message');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    // Safari has already ended the composition by now; only the key code says so.
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(onSubmit).not.toHaveBeenCalled();

    rendered.unmount();
    setFinePointer(false);
    renderComposer({ onSubmit });
    const touchInput = screen.getByRole('textbox', { name: 'League message' });
    await user.type(touchInput, 'Touch message');
    expect(fireEvent.keyDown(touchInput, { key: 'Enter' })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('caps autosizing at four lines and reveals the counter only near the limit', () => {
    renderComposer();
    const input = screen.getByRole('textbox', { name: 'League message' });
    Object.defineProperty(input, 'scrollHeight', { configurable: true, value: 180 });

    fireEvent.change(input, { target: { value: 'a'.repeat(799) } });
    expect(screen.queryByText('799 / 1,000')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a'.repeat(800) } });
    expect(screen.getByText('800 / 1,000')).toBeInTheDocument();
    expect(input).toHaveStyle({ height: '96px' });

    fireEvent.change(input, { target: { value: 'a'.repeat(1000) } });
    expect(screen.getByText('1,000 / 1,000 · Limit reached')).toHaveClass('text-destructive-text');
  });

  it('preserves scoped drafts across unmounts and isolates Draft Room drafts', async () => {
    const user = userEvent.setup();
    const rendered = renderComposer({ draftScope: leagueScope });
    const input = screen.getByRole('textbox', { name: 'League message' });
    await user.type(input, 'League draft');
    rendered.unmount();

    const restored = renderComposer({ draftScope: leagueScope });
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'League message' })).toHaveValue('League draft')
    );
    restored.rerender(
      <SocialComposer
        label="League message"
        placeholder="Message"
        submitLabel="Send message"
        maxLength={1000}
        submitOnEnter
        compact
        draftScope={{
          ...leagueScope,
          surface: { type: 'draft-chat', draftId: 'draft-1' },
        }}
        onSubmit={vi.fn()}
      />
    );
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'League message' })).toHaveValue('')
    );
  });

  it('retains failed content and reuses the original idempotency key for retry', async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('Connection interrupted'))
      .mockResolvedValueOnce(undefined);
    renderComposer({ onSubmit, draftScope: leagueScope });

    const input = screen.getByRole('textbox', { name: 'League message' });
    await user.type(input, 'Retry this');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Connection interrupted');
    expect(input).toHaveValue('Retry this');
    const firstAttemptKey = onSubmit.mock.calls[0]?.[1];
    await user.click(screen.getByRole('button', { name: 'Retry sending message' }));

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1]?.[1]).toBe(firstAttemptKey);
    expect(input).toHaveValue('');
  });

  it('guards rapid repeated activation while a submission is pending', async () => {
    const user = userEvent.setup();
    let resolveSubmission: (() => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmission = resolve;
        })
    );
    renderComposer({ onSubmit });

    await user.type(screen.getByRole('textbox', { name: 'League message' }), 'Only once');
    const send = screen.getByRole('button', { name: 'Send message' });
    await user.dblClick(send);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sending message' })).toBeDisabled();

    await act(async () => resolveSubmission?.());
  });

  it('preserves the draft and explains when sending is unavailable offline', async () => {
    const user = userEvent.setup();
    renderComposer({ draftScope: leagueScope });
    await user.type(screen.getByRole('textbox', { name: 'League message' }), 'Offline draft');

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);
    expect(
      screen.getByRole('button', { name: 'Sending unavailable while offline' })
    ).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'League message' })).toHaveValue('Offline draft');
  });

  describe('mention picker', () => {
    const members = [
      { memberId: 'member-2', teamName: 'Hawks' },
      { memberId: 'member-3', teamName: 'Hawks Reserves' },
      { memberId: 'member-4', teamName: 'Cats' },
    ];

    it('lists matching teams after @ and sends the picked one as a mention', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderComposer({ onSubmit, mentionMembers: members });

      const input = screen.getByRole('textbox', { name: 'League message' });
      expect(input).toHaveAttribute('aria-autocomplete', 'list');
      await user.type(input, 'Hi @haw');

      const listbox = screen.getByRole('listbox', { name: 'Teams to mention' });
      expect(input).toHaveAttribute('aria-controls', listbox.id);
      const options = screen.getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual(['Hawks', 'Hawks Reserves']);
      expect(options[0]).toHaveAttribute('aria-selected', 'true');
      expect(input).toHaveAttribute('aria-activedescendant', options[0].id);

      await user.keyboard('{ArrowDown}');
      expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
      // Enter picks the option; it does not send.
      await user.keyboard('{Enter}');
      expect(onSubmit).not.toHaveBeenCalled();
      expect(input).toHaveValue('Hi @Hawks Reserves ');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      await user.type(input, 'and @Hawks are up{Enter}');
      // Only picked names become mentions; the typed "@Hawks" stays text.
      expect(onSubmit).toHaveBeenCalledWith(
        'Hi <@member-3> and @Hawks are up',
        expect.stringMatching(/^chat:/)
      );
    });

    it('picks with a click and closes with Escape', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      renderComposer({ onSubmit, mentionMembers: members });

      const input = screen.getByRole('textbox', { name: 'League message' });
      await user.type(input, '@ca');
      await user.click(screen.getByRole('option', { name: 'Cats' }));
      expect(input).toHaveValue('@Cats ');
      expect(input).toHaveFocus();

      await user.type(input, '@ha');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(onSubmit).toHaveBeenCalledWith('<@member-4> @ha', expect.any(String));
    });

    it('never opens without members', async () => {
      const user = userEvent.setup();
      renderComposer();

      const input = screen.getByRole('textbox', { name: 'League message' });
      await user.type(input, '@ha');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(input).not.toHaveAttribute('aria-autocomplete');
    });
  });
});
