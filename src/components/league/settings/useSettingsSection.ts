'use client';

import { useCallback, useEffect, useState, type MouseEvent } from 'react';

import { useIsPhone } from '@/hooks/useIsPhone';

export interface SettingsSectionLink {
  /** The section's element id, which is also its link's `#hash`. */
  id: string;
  label: string;
}

/**
 * Which settings section a phone shows. Every section stays on the page, and the others are only
 * hidden below md, so an unsaved edit survives a change of section. A wider screen shows them all and
 * its links jump down the page as before.
 */
export function useSettingsSection(sections: readonly SettingsSectionLink[]) {
  const isPhone = useIsPhone();
  const [current, setCurrent] = useState(sections[0].id);

  const openFromHash = useCallback(() => {
    const hash = window.location.hash.slice(1);
    if (sections.some(({ id }) => id === hash)) setCurrent(hash);
  }, [sections]);

  // A link from anywhere else on the page, or a shared address, opens the section it names.
  useEffect(() => {
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [openFromHash]);

  const onSelect = (event: MouseEvent, id: string) => {
    if (!isPhone || event.metaKey || event.ctrlKey || event.shiftKey) return;
    // The section swaps in under the links, so there is nowhere to jump, and Back leaves settings.
    event.preventDefault();
    setCurrent(id);
    window.history.replaceState(null, '', `#${id}`);
  };

  return {
    current,
    onSelect,
    /** The class for a section's own element. */
    sectionClass: (id: string) => (id === current ? undefined : 'max-md:hidden'),
  };
}
