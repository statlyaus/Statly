import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShareButton } from './ShareButton';

const mocks = vi.hoisted(() => ({ copyText: vi.fn<(text: string) => Promise<boolean>>() }));
vi.mock('@/lib/copyText', () => ({ copyText: mocks.copyText }));

const nav = navigator as Navigator & { share?: unknown };

afterEach(() => {
  delete nav.share;
  mocks.copyText.mockReset();
});

function renderButton() {
  render(<ShareButton title="A trade" text="What happened." url="/afl/trades/7" />);
  return screen.getByRole('button', { name: 'Share' });
}

describe('ShareButton', () => {
  it('opens the share sheet with the title, text and full link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    nav.share = share;
    fireEvent.click(renderButton());

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: 'A trade',
        text: 'What happened.',
        url: `${window.location.origin}/afl/trades/7`,
      })
    );
    expect(mocks.copyText).not.toHaveBeenCalled();
  });

  it('does nothing more when the sheet is closed', async () => {
    nav.share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    fireEvent.click(renderButton());

    await waitFor(() => expect(nav.share).toHaveBeenCalled());
    expect(mocks.copyText).not.toHaveBeenCalled();
  });

  it('copies the link where there is no share sheet, and says so', async () => {
    mocks.copyText.mockResolvedValue(true);
    fireEvent.click(renderButton());

    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
    expect(mocks.copyText).toHaveBeenCalledWith(`${window.location.origin}/afl/trades/7`);
    expect(screen.getByText('Link copied', { selector: '[aria-live]' })).toBeInTheDocument();
  });

  it('shows the link selected to copy by hand when copying fails', async () => {
    mocks.copyText.mockResolvedValue(false);
    fireEvent.click(renderButton());

    const field = await screen.findByRole('textbox', {
      name: 'Copy failed. Select the link and copy it.',
    });
    expect(field).toHaveValue(`${window.location.origin}/afl/trades/7`);
    expect(field).toHaveFocus();
  });
});
