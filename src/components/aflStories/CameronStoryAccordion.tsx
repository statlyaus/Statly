'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface AccordionContextValue {
  readonly open: readonly boolean[];
  readonly allOpen: boolean;
  toggle(chapter: number): void;
  toggleAll(): void;
}

const AccordionContext = createContext<AccordionContextValue | null>(null);

function useAccordion(): AccordionContextValue {
  const value = useContext(AccordionContext);
  if (value === null) {
    throw new Error('CameronStoryAccordion controls must be rendered inside CameronStoryAccordion');
  }
  return value;
}

const CHAPTER_HASH = /^#ch([1-9]\d*)$/u;

function chapterIndexFromHash(hash: string | null): number | null {
  const match = hash ? CHAPTER_HASH.exec(hash) : null;
  return match ? Number(match[1]) - 1 : null;
}

/**
 * Tiny client island for the Jeremy Cameron story page's chapter accordions.
 * Keeps the static masthead, SVG collages, timeline, and prose server-rendered while opening the
 * target chapter on `#chN` anchor clicks or hash navigation.
 */
export function CameronStoryAccordion({
  chapterCount,
  className,
  children,
}: {
  chapterCount: number;
  className: string;
  children: ReactNode;
}) {
  const articleRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<readonly boolean[]>(() =>
    Array.from({ length: chapterCount }, () => false)
  );
  const allOpen = open.every(Boolean);

  useEffect(() => {
    const openChapter = (chapter: number) =>
      setOpen((now) => {
        if (chapter < 0 || chapter >= now.length || now[chapter]) return now;
        return now.map((was, index) => (index === chapter ? true : was));
      });

    const openFromHash = () => {
      const chapter = chapterIndexFromHash(window.location.hash);
      if (chapter !== null) openChapter(chapter);
    };
    openFromHash();

    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href^="#ch"]');
      if (!link) return;
      const chapter = chapterIndexFromHash(link.getAttribute('href'));
      if (chapter !== null) openChapter(chapter);
    };

    const article = articleRef.current;
    article?.addEventListener('click', handleClick);
    window.addEventListener('hashchange', openFromHash);
    return () => {
      article?.removeEventListener('click', handleClick);
      window.removeEventListener('hashchange', openFromHash);
    };
  }, []);

  const toggle = (chapter: number) =>
    setOpen((now) => now.map((was, index) => (index === chapter ? !was : was)));

  const toggleAll = () => setOpen(Array.from({ length: chapterCount }, () => !allOpen));

  return (
    <AccordionContext.Provider value={{ open, allOpen, toggle, toggleAll }}>
      <article ref={articleRef} className={className}>
        {children}
      </article>
    </AccordionContext.Provider>
  );
}

export function CameronToggleAllButton() {
  const { allOpen, toggleAll } = useAccordion();
  return (
    <button type="button" className="sc-more sc-label print:hidden" onClick={toggleAll}>
      {allOpen ? 'Close all chapters' : 'Open all chapters'}
    </button>
  );
}

export function CameronChapterToggle({
  chapterIndex,
  controlsId,
}: {
  chapterIndex: number;
  controlsId: string;
}) {
  const { open, toggle } = useAccordion();
  const isOpen = Boolean(open[chapterIndex]);
  return (
    <button
      type="button"
      className="sc-more sc-label print:hidden"
      aria-expanded={isOpen}
      aria-controls={controlsId}
      onClick={() => toggle(chapterIndex)}
    >
      {isOpen ? 'Close chapter' : 'Read the chapter'}
      <ChevronDown
        aria-hidden="true"
        size={16}
        strokeWidth={2.4}
        style={{
          transform: `rotate(${isOpen ? 180 : 0}deg)`,
          transition: 'transform 200ms',
        }}
      />
    </button>
  );
}

export function CameronChapterWords({
  chapterIndex,
  id,
  children,
}: {
  chapterIndex: number;
  id: string;
  children: ReactNode;
}) {
  const { open } = useAccordion();
  return (
    <div
      id={id}
      hidden={!open[chapterIndex]}
      className="print:block"
      style={{ borderTop: '2px solid var(--sc-ink)', paddingTop: '2rem' }}
    >
      {children}
    </div>
  );
}
