// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  CameronChapterToggle,
  CameronChapterWords,
  CameronStoryAccordion,
  CameronToggleAllButton,
} from '@/components/aflStories/CameronStoryAccordion';

describe('CameronStoryAccordion', () => {
  const renderAccordion = () =>
    render(
      <CameronStoryAccordion chapterCount={2} className="sc">
        <a href="#ch2">Jump to chapter 2</a>
        <CameronToggleAllButton />
        <CameronChapterToggle chapterIndex={0} controlsId="ch1-words" />
        <CameronChapterWords chapterIndex={0} id="ch1-words">
          <p>Chapter 1 body</p>
        </CameronChapterWords>
        <CameronChapterToggle chapterIndex={1} controlsId="ch2-words" />
        <CameronChapterWords chapterIndex={1} id="ch2-words">
          <p>Chapter 2 body</p>
        </CameronChapterWords>
      </CameronStoryAccordion>
    );

  it('toggles individual chapters and all chapters', () => {
    renderAccordion();

    const buttons = screen.getAllByRole('button', { name: 'Read the chapter' });
    expect(buttons).toHaveLength(2);
    expect(document.getElementById('ch1-words')).toHaveAttribute('hidden');
    expect(document.getElementById('ch2-words')).toHaveAttribute('hidden');

    fireEvent.click(buttons[0]!);
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('ch1-words')).not.toHaveAttribute('hidden');
    expect(document.getElementById('ch2-words')).toHaveAttribute('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Open all chapters' }));
    expect(document.getElementById('ch1-words')).not.toHaveAttribute('hidden');
    expect(document.getElementById('ch2-words')).not.toHaveAttribute('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Close all chapters' }));
    expect(document.getElementById('ch1-words')).toHaveAttribute('hidden');
    expect(document.getElementById('ch2-words')).toHaveAttribute('hidden');
  });

  it('opens the target chapter when a #chN anchor is clicked', () => {
    renderAccordion();

    expect(document.getElementById('ch2-words')).toHaveAttribute('hidden');
    fireEvent.click(screen.getByRole('link', { name: 'Jump to chapter 2' }));
    expect(document.getElementById('ch2-words')).not.toHaveAttribute('hidden');
    expect(document.getElementById('ch1-words')).toHaveAttribute('hidden');
  });
});
