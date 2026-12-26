import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SettingsSectionNav } from './SettingsSectionNav';
import { useSettingsSection, type SettingsSectionLink } from './useSettingsSection';

const SECTIONS: readonly SettingsSectionLink[] = [
  { id: 'part-one', label: 'One' },
  { id: 'part-two', label: 'Two' },
];

function Settings() {
  const { current, onSelect, sectionClass } = useSettingsSection(SECTIONS);
  return (
    <>
      <SettingsSectionNav
        label="Sections"
        sections={SECTIONS}
        current={current}
        onSelect={onSelect}
      />
      <div id="part-one" data-testid="one" className={sectionClass('part-one')}>
        <input aria-label="Name" />
      </div>
      <div id="part-two" data-testid="two" className={sectionClass('part-two')}>
        <p>Rules</p>
      </div>
    </>
  );
}

function setScreen(phone: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** jsdom applies no CSS, so a section a phone hides is known by its class. */
const shownOnPhone = () =>
  ['one', 'two'].filter((id) => !screen.getByTestId(id).classList.contains('max-md:hidden'));
const link = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name });

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('settings sections', () => {
  it('shows a phone one section at a time and keeps an unsaved edit in the others', () => {
    setScreen(true);
    render(<Settings />);
    expect(shownOnPhone()).toEqual(['one']);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Unsaved' } });

    fireEvent.click(link('Two'));

    expect(shownOnPhone()).toEqual(['two']);
    expect(link('Two')).toHaveAttribute('aria-current', 'true');
    expect(link('One')).not.toHaveAttribute('aria-current');
    expect(window.location.hash).toBe('#part-two');
    expect(screen.getByLabelText('Name')).toHaveValue('Unsaved');
  });

  it('opens the section a link names', () => {
    setScreen(true);
    window.history.replaceState(null, '', '#part-two');
    render(<Settings />);
    expect(shownOnPhone()).toEqual(['two']);

    const follow = (hash: string) =>
      act(() => {
        window.history.replaceState(null, '', hash);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
    follow('#part-one');
    expect(shownOnPhone()).toEqual(['one']);
    follow('#part-two');
    expect(shownOnPhone()).toEqual(['two']);
    follow('#somewhere-else');
    expect(shownOnPhone()).toEqual(['two']);
  });

  it('leaves the links as plain jumps on a wider screen, with no current one', () => {
    setScreen(false);
    render(<Settings />);

    expect(fireEvent.click(link('Two'))).toBe(true);
    expect(link('One')).not.toHaveAttribute('aria-current');
    expect(link('Two')).toHaveAttribute('href', '#part-two');
  });
});
