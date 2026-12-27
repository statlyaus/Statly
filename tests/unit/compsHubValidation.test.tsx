import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createTippingComp: vi.fn(),
  joinTippingComp: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/lib/tippingClient', () => ({
  createTippingComp: mocks.createTippingComp,
  joinTippingComp: mocks.joinTippingComp,
}));

import { CompsHub } from '@/components/tipping/CompsHub';

describe('CompsHub tipping name validation', () => {
  it('focuses the tipping name input and shows an error when joining without a name', () => {
    render(<CompsHub comps={[]} initialCode="ABCD1234" initialDisplayName="" />);

    const joinButton = screen.getByRole('button', { name: 'Join comp' });
    expect(joinButton).toBeEnabled();

    fireEvent.click(joinButton);

    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveFocus();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your tipping name above first.');

    fireEvent.change(nameInput, { target: { value: 'Rob' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(nameInput).toHaveAttribute('aria-invalid', 'false');
  });

  it('focuses the tipping name input and shows an error when starting a comp without a name', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="" />);

    fireEvent.change(screen.getByLabelText('Comp name'), { target: { value: 'Office Footy' } });
    const startButton = screen.getByRole('button', { name: 'Start comp' });
    expect(startButton).toBeEnabled();

    fireEvent.click(startButton);

    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your tipping name above first.');
  });

  it('shows a compact tipping identity strip when pre-filled and expands on Change name', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    expect(screen.getByText('Robert Addison')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your tipping name')).toBeNull();
    expect(
      screen.getByText('Your weekly tips count automatically in every comp you join.')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Change name' }));
    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveValue('Robert Addison');

    fireEvent.change(nameInput, { target: { value: 'Robbo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Your tipping name')).toBeNull();
    expect(screen.getByText('Robbo')).toBeInTheDocument();
  });

  it('extracts an invite code when a full invite URL is pasted into Comp code', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    const codeInput = screen.getByLabelText('Comp code');
    fireEvent.change(codeInput, {
      target: { value: 'https://tipping.statly.com.au/tipping/comps?code=ab12cd34' },
    });

    expect(codeInput).toHaveValue('AB12CD34');
    expect(screen.getByText('Invite code extracted from the pasted link.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join comp' })).toBeEnabled();
  });

  it('highlights Join a comp as primary when opened from an invite link', () => {
    render(<CompsHub comps={[]} initialCode="K7M9P2Q4" initialDisplayName="Robert Addison" />);

    expect(screen.getByText('Invite link')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join comp' }).className).toContain(
      'bg-product-accent'
    );
    expect(screen.getByRole('button', { name: 'Start comp' }).className).not.toContain(
      'bg-product-accent'
    );
  });

  it('collapses scoring rules by default and updates the summary when customised', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    expect(
      screen.getByText('No points for missed tips · no perfect-round bonus')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Home team' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Customise' }));
    fireEvent.click(screen.getByRole('button', { name: 'Home team' }));
    fireEvent.click(screen.getByRole('button', { name: '+2' }));

    expect(
      screen.getByText('Home team for missed tips · +2 perfect-round bonus')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hide rules' }));
    expect(screen.queryByRole('button', { name: 'Home team' })).toBeNull();
  });
});

describe('CompsHub joining and starting', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    ['Join comp', mocks.joinTippingComp],
    ['Start comp', mocks.createTippingComp],
  ])('%s runs once however often it is clicked, and stays locked', async (name, request) => {
    request.mockResolvedValue({ ok: true, data: { id: 'comp-1' } });
    render(<CompsHub comps={[]} initialCode="K7M9P2Q4" initialDisplayName="Rob" />);
    fireEvent.change(screen.getByLabelText('Comp name'), { target: { value: 'Office Footy' } });
    const form = screen.getByRole('button', { name }).closest('form')!;

    // Two submits in one batch, before React can redraw the button as disabled.
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/tipping/comps/comp-1'));
    await act(async () => {});

    expect(form.querySelector('button[type="submit"]')).toBeDisabled();
    fireEvent.submit(form);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('unlocks after a refusal and says why', async () => {
    mocks.joinTippingComp.mockResolvedValue({ ok: false, error: 'No comp uses that code.' });
    render(<CompsHub comps={[]} initialCode="K7M9P2Q4" initialDisplayName="Rob" />);

    fireEvent.click(screen.getByRole('button', { name: 'Join comp' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not joined. No comp uses that code.'
    );
    expect(screen.getByRole('button', { name: 'Join comp' })).toBeEnabled();
    expect(screen.queryByRole('link', { name: 'Open comp' })).toBeNull();
  });

  it('links a tipster who is already in the comp to it', async () => {
    mocks.joinTippingComp.mockResolvedValue({
      ok: false,
      code: 'already-member',
      error: 'You are already in Office Footy.',
      compId: 'comp-1',
    });
    render(<CompsHub comps={[]} initialCode="K7M9P2Q4" initialDisplayName="Rob" />);

    fireEvent.click(screen.getByRole('button', { name: 'Join comp' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('You are already in Office Footy.');
    expect(screen.getByRole('link', { name: 'Open comp' })).toHaveAttribute(
      'href',
      '/tipping/comps/comp-1'
    );
  });
});

describe('CompsHub tips for a second comp', () => {
  it('asks only someone already in a comp, and sends the choice', async () => {
    mocks.joinTippingComp.mockResolvedValue({ ok: false, message: 'No.' });
    const { rerender } = render(
      <CompsHub comps={[]} initialCode="ABCD1234" initialDisplayName="Rob" />
    );
    expect(screen.queryByRole('radio')).toBeNull();

    rerender(<CompsHub comps={[]} offerOwnTips initialCode="ABCD1234" initialDisplayName="Rob" />);
    const [different] = screen.getAllByRole('radio', { name: /Pick different tips for this comp/ });
    fireEvent.click(different);
    fireEvent.click(screen.getByRole('button', { name: 'Join comp' }));
    await waitFor(() =>
      expect(mocks.joinTippingComp).toHaveBeenCalledWith({
        code: 'ABCD1234',
        displayName: 'Rob',
        ownTips: true,
      })
    );
  });
});
