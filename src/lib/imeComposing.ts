import type { KeyboardEvent } from 'react';

/**
 * Whether this key press confirms text in an input method (Japanese, Chinese, Korean) rather than
 * acting on the field. Safari ends the composition before the confirming Enter arrives, so there only
 * the key code, 229, still says so.
 */
export function isImeComposing(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
}
