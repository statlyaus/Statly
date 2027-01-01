'use client';

import React, {
  type ButtonHTMLAttributes,
  createContext,
  type HTMLAttributes,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { floatingStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

const VIEWPORT_MARGIN = 8;
const POPOVER_GAP = 8;
/** The gap for a 44px control in the 64px app header, which lands the panel 8px below the header. */
export const HEADER_POPOVER_GAP = 18;

const FOCUSABLE_SELECTOR = [
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'button:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

type PopoverContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerRef: React.MutableRefObject<HTMLButtonElement | null>;
  contentRef: React.MutableRefObject<HTMLDivElement | null>;
};

const PopoverContext = createContext<PopoverContextValue | null>(null);

type PopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

export function Popover({ open, onOpenChange, children }: PopoverProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (contentRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      onOpenChange(false);
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onOpenChange, open]);

  const contextValue = useMemo<PopoverContextValue>(
    () => ({
      open,
      setOpen: onOpenChange,
      triggerRef,
      contentRef,
    }),
    [onOpenChange, open]
  );

  return <PopoverContext.Provider value={contextValue}>{children}</PopoverContext.Provider>;
}

type PopoverTriggerProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  className?: string;
  children: ReactNode;
};

export function PopoverTrigger({ className, children, onClick, ...props }: PopoverTriggerProps) {
  const context = useContext(PopoverContext);
  if (!context) {
    throw new Error('PopoverTrigger must be used within Popover');
  }

  return (
    <button
      ref={context.triggerRef}
      type="button"
      {...props}
      aria-haspopup="dialog"
      aria-expanded={context.open}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          context.setOpen(!context.open);
        }
      }}
      className={className}
    >
      {children}
    </button>
  );
}

type PopoverContentProps = HTMLAttributes<HTMLDivElement> & {
  className?: string;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  /** Space between the trigger and the panel, in pixels. */
  gap?: number;
  children: ReactNode;
};

function computePopoverPosition(
  triggerRect: DOMRect,
  contentRect: DOMRect,
  align: 'start' | 'end',
  side: 'bottom' | 'top',
  gap: number
): { top: number; left: number } {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const belowTop = triggerRect.bottom + gap;
  const aboveTop = triggerRect.top - contentRect.height - gap;

  let top: number;
  if (side === 'top') {
    const fitsAbove = aboveTop >= VIEWPORT_MARGIN;
    const fitsBelow = belowTop + contentRect.height <= viewportHeight - VIEWPORT_MARGIN;
    top = fitsAbove || !fitsBelow ? aboveTop : belowTop;
  } else {
    const fitsBelow = belowTop + contentRect.height <= viewportHeight - VIEWPORT_MARGIN;
    const fitsAbove = aboveTop >= VIEWPORT_MARGIN;
    top = fitsBelow || !fitsAbove ? belowTop : aboveTop;
  }

  let left = align === 'end' ? triggerRect.right - contentRect.width : triggerRect.left;

  const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - contentRect.width - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - contentRect.height - VIEWPORT_MARGIN);
  left = Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft);
  top = Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop);

  return { top, left };
}

export function PopoverContent({
  className,
  align = 'start',
  side = 'bottom',
  gap = POPOVER_GAP,
  style,
  children,
  ...props
}: PopoverContentProps) {
  const context = useContext(PopoverContext);
  if (!context) {
    throw new Error('PopoverContent must be used within Popover');
  }

  const { open, triggerRef, contentRef } = context;
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const content = contentRef.current;
    if (!trigger || !content) return;
    setPosition(
      computePopoverPosition(
        trigger.getBoundingClientRect(),
        content.getBoundingClientRect(),
        align,
        side,
        gap
      )
    );
  }, [align, contentRef, gap, side, triggerRef]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const content = contentRef.current;
    if (!content) return;
    if (content.contains(document.activeElement)) return;
    const firstFocusable = content.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    if (firstFocusable) {
      firstFocusable.focus();
    } else {
      content.focus();
    }
  }, [contentRef, open]);

  if (!open) {
    return null;
  }

  const panel = (
    <div
      ref={contentRef}
      role="dialog"
      tabIndex={-1}
      {...props}
      style={{
        position: 'fixed',
        top: position?.top ?? 0,
        left: position?.left ?? 0,
        ...style,
      }}
      className={cn(
        floatingStyles(),
        'z-[120] min-w-[min(18rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] p-2 outline-none',
        className
      )}
    >
      {children}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(panel, document.body);
  }

  return panel;
}
