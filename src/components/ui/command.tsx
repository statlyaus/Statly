'use client';

import {
  useEffect,
  useRef,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

import { fieldStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

export function Command({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;

      const items = Array.from(
        root.querySelectorAll<HTMLButtonElement>('[data-command-item="true"]:not(:disabled)')
      );
      if (items.length === 0) return;

      const activeElement = document.activeElement;
      const currentIndex = items.findIndex((item) => item === activeElement);
      const input = root.querySelector<HTMLInputElement>('[data-command-input="true"]');

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        items[nextIndex]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (currentIndex === 0 && input) {
          input.focus();
        } else {
          const prevIndex =
            currentIndex <= 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
          items[prevIndex]?.focus();
        }
      } else if (event.key === 'Home' && currentIndex >= 0) {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === 'End' && currentIndex >= 0) {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    root.addEventListener('keydown', handleKeyDown);
    return () => root.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      ref={rootRef}
      className={cn('flex h-full w-full flex-col overflow-hidden', className)}
      {...props}
    />
  );
}

export function CommandInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      data-command-input="true"
      className={cn(fieldStyles({ size: 'sm' }), className)}
      {...props}
    />
  );
}

export function CommandList({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('max-h-80 overflow-auto', className)} {...props} />;
}

export function CommandEmpty({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('px-3 py-4 text-sm text-muted-foreground', className)}>{children}</div>;
}

export function CommandGroup({ className, children }: { className?: string; children: ReactNode }) {
  // p-2 keeps a row's focus outline (7px out) inside the scrolling list.
  return <div className={cn('p-2', className)}>{children}</div>;
}

export function CommandItem({ className, children, ...props }: HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      data-command-item="true"
      className={cn(menuItemStyles(), className)}
      {...props}
    >
      {children}
    </button>
  );
}
