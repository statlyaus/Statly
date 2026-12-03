import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClubMenu } from '@/components/aflTradesHome/ClubMenu';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const clubs = [
  { slug: 'geelong', name: 'Geelong' },
  { slug: 'western-bulldogs', name: 'Western Bulldogs' },
];

const menu = () => screen.getByRole('combobox', { name: 'See your club’s trades' });
const choose = (value: string) => {
  (menu() as HTMLSelectElement).value = value;
  fireEvent.change(menu());
};

describe('the home hero club menu', () => {
  beforeEach(() => {
    push.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('says what it does before a club is chosen, and lists the clubs', () => {
    render(<ClubMenu clubs={clubs} />);
    expect(menu()).toHaveDisplayValue('See your club’s trades');
    expect(screen.getByRole('option', { name: 'Western Bulldogs' })).toHaveValue(
      'western-bulldogs'
    );
  });

  it('opens the club page once the choice has rested', () => {
    render(<ClubMenu clubs={clubs} />);
    choose('geelong');
    vi.advanceTimersByTime(399);
    expect(push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(push).toHaveBeenCalledWith('/afl/trades/clubs/geelong');
  });

  it('opens only the last club picked in quick succession', () => {
    render(<ClubMenu clubs={clubs} />);
    choose('geelong');
    vi.advanceTimersByTime(200);
    choose('western-bulldogs');
    vi.runAllTimers();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades/clubs/western-bulldogs');
  });

  it('opens a waiting pointer choice at once when focus leaves, and only once', () => {
    render(<ClubMenu clubs={clubs} />);
    choose('geelong');
    fireEvent.blur(menu());
    expect(push).toHaveBeenCalledTimes(1);
    fireEvent.blur(menu());
    vi.runAllTimers();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('opens a keyboard choice only on Enter, however long the listener pauses', () => {
    render(<ClubMenu clubs={clubs} />);
    fireEvent.keyDown(menu(), { key: 'ArrowDown' });
    choose('geelong');
    vi.advanceTimersByTime(5000);
    fireEvent.keyDown(menu(), { key: 'ArrowDown' });
    choose('western-bulldogs');
    fireEvent.blur(menu());
    vi.advanceTimersByTime(5000);
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(menu(), { key: 'Enter' });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades/clubs/western-bulldogs');
  });

  it('shows a Go button for a keyboard choice the open list kept from Enter', () => {
    render(<ClubMenu clubs={clubs} />);
    expect(screen.queryByRole('button', { name: 'Go' })).toBeNull();
    fireEvent.keyDown(menu(), { key: ' ' });
    fireEvent.keyDown(menu(), { key: 'Enter' });
    expect(push).not.toHaveBeenCalled();
    choose('geelong');
    vi.advanceTimersByTime(5000);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades/clubs/geelong');
    expect(screen.queryByRole('button', { name: 'Go' })).toBeNull();
  });

  it('goes back to its label after opening a club, so the same club can be picked again', () => {
    render(<ClubMenu clubs={clubs} />);
    choose('geelong');
    vi.advanceTimersByTime(400);
    expect(menu()).toHaveDisplayValue('See your club’s trades');
    choose('geelong');
    vi.advanceTimersByTime(400);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('without scripts, sends the club to the trades list', () => {
    const { container } = render(<ClubMenu clubs={clubs} />);
    const form = container.querySelector('form')!;
    expect(form).toHaveAttribute('action', '/afl/trades');
    expect(form).toHaveAttribute('method', 'get');
    expect(menu()).toHaveAttribute('name', 'club');
  });
});
