import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { ApplyOnChangeForm } from '@/components/aflTradeStory/ApplyOnChangeForm';

function filters(values = { year: 'all', club: '' }) {
  return (
    <ApplyOnChangeForm action="/afl/trades" values={values} aria-label="Filter the trades">
      <label>
        Year
        <select name="year" defaultValue={values.year}>
          <option value="all">All years</option>
          <option value="2025">2025</option>
          <option value="2024">2024</option>
        </select>
      </label>
      <label>
        Club
        <select name="club" defaultValue={values.club}>
          <option value="">All clubs</option>
          <option value="geelong">Geelong</option>
        </select>
      </label>
      <input type="hidden" name="sort" value="biggest" />
    </ApplyOnChangeForm>
  );
}

const choose = (select: HTMLElement, value: string) => {
  (select as HTMLSelectElement).value = value;
  fireEvent.change(select);
};

describe('ApplyOnChangeForm', () => {
  beforeEach(() => {
    push.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('goes to the address the form would send once a choice has rested', () => {
    render(filters());
    choose(screen.getByRole('combobox', { name: 'Club' }), 'geelong');
    expect(push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=all&club=geelong&sort=biggest', {
      scroll: false,
    });
  });

  it('marks itself pending from the moment a choice is made', () => {
    render(filters());
    const form = screen.getByRole('form', { name: 'Filter the trades' });
    expect(form.querySelector('[data-filter-pending]')).toBeNull();
    choose(screen.getByRole('combobox', { name: 'Club' }), 'geelong');
    expect(form.querySelector('[data-filter-pending="list"]')).not.toBeNull();
  });

  it('makes one page from choices stepped through in quick succession', () => {
    render(filters());
    const year = screen.getByRole('combobox', { name: 'Year' });
    choose(year, '2025');
    vi.advanceTimersByTime(200);
    choose(year, '2024');
    vi.advanceTimersByTime(399);
    expect(push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=2024&club=&sort=biggest', {
      scroll: false,
    });
  });

  it('applies a waiting choice at once when focus leaves the select', () => {
    render(filters());
    const year = screen.getByRole('combobox', { name: 'Year' });
    choose(year, '2025');
    fireEvent.focusOut(year);
    expect(push).toHaveBeenCalledTimes(1);
    fireEvent.focusOut(year);
    vi.runAllTimers();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('keeps a newer choice when an earlier page lands before it applies', () => {
    const { rerender } = render(filters());
    const year = screen.getByRole('combobox', { name: 'Year' });
    choose(year, '2025');
    vi.advanceTimersByTime(400);
    choose(year, '2024');
    rerender(filters({ year: '2025', club: '' }));
    expect(year).toHaveValue('2024');
    vi.advanceTimersByTime(400);
    expect(push).toHaveBeenLastCalledWith('/afl/trades?year=2024&club=&sort=biggest', {
      scroll: false,
    });
  });

  it('shows the address’s choices again after going back', () => {
    const { rerender } = render(filters({ year: '2025', club: 'geelong' }));
    rerender(filters({ year: 'all', club: '' }));
    expect(screen.getByRole('combobox', { name: 'Year' })).toHaveValue('all');
    expect(screen.getByRole('combobox', { name: 'Club' })).toHaveValue('');
  });

  it('honours a select choice made before hydration instead of resetting it', () => {
    render(
      <ApplyOnChangeForm
        action="/afl/trades"
        values={{ year: 'all', club: '' }}
        aria-label="Filter the trades"
      >
        <label>
          Year
          <select name="year" defaultValue="2024">
            <option value="all">All years</option>
            <option value="2024">2024</option>
          </select>
        </label>
        <label>
          Club
          <select name="club" defaultValue="">
            <option value="">All clubs</option>
          </select>
        </label>
        <input type="hidden" name="sort" value="biggest" />
      </ApplyOnChangeForm>
    );

    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=2024&club=&sort=biggest', {
      scroll: false,
    });
    expect(screen.getByRole('combobox', { name: 'Year' })).toHaveValue('2024');
  });
});
