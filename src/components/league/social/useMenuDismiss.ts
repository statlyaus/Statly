import { useEffect, useEffectEvent, type RefObject } from 'react';

/** A report form, or the confirmation of a block or a removal, opens above the menu that asked. */
const DIALOG = '[role="dialog"], [role="alertdialog"]';

/** Closes an open menu on a press outside it, or on Escape, which also returns focus to its button. */
export function useMenuDismiss({
  open,
  triggerRef,
  insideRefs,
  onClose,
}: {
  open: boolean;
  triggerRef: RefObject<HTMLElement | null>;
  /** The menu, and anything else whose presses it handles itself. */
  insideRefs: readonly RefObject<HTMLElement | null>[];
  onClose: () => void;
}): void {
  // On a phone the chat panel is a dialog too, and it holds the menu.
  const inDialogAbove = (element: Element | null) => {
    const dialog = element?.closest(DIALOG);
    return Boolean(dialog && !dialog.contains(triggerRef.current));
  };

  const onPointerDown = useEffectEvent((event: PointerEvent) => {
    const target = event.target as Node | null;
    if (
      [triggerRef, ...insideRefs].some((ref) => ref.current?.contains(target)) ||
      (target instanceof Element && inDialogAbove(target))
    ) {
      return;
    }
    onClose();
  });

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || inDialogAbove(document.activeElement)) return;
    // The chat panel closes on an Escape nobody has used.
    event.preventDefault();
    onClose();
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => onPointerDown(event);
    const key = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
}
