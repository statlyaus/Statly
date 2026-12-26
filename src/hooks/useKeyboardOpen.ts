'use client';

import { useEffect, useState } from 'react';

/** More than a browser's address bar takes when it slides away, less than any on-screen keyboard. */
const KEYBOARD_MIN_HEIGHT = 150;

/**
 * True while an on-screen keyboard has shrunk the page, as it does on Android. An iPhone leaves the
 * page its full height and draws the keyboard over the bottom edge, so this stays false there.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let width = window.innerWidth;
    let fullHeight = window.innerHeight;
    const measure = () => {
      // A new width is a turned phone or a resized window, so the height starts again.
      if (window.innerWidth !== width) fullHeight = 0;
      width = window.innerWidth;
      fullHeight = Math.max(fullHeight, window.innerHeight);
      // Splitting the screen shortens the page too, but only a keyboard has a field to type in.
      const isTyping = document.activeElement?.matches('input, textarea, [contenteditable]');
      setOpen(Boolean(isTyping) && fullHeight - window.innerHeight > KEYBOARD_MIN_HEIGHT);
    };
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return open;
}
