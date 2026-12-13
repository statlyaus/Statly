'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';

import { focusOutlineInset } from '@/components/ui/controlStyles';

import { isNavActive, type NavigationItem } from './navigationConfig';

export function NavDropdown({
  item,
  pathname,
}: {
  item: NavigationItem;
  pathname: string | null | undefined;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const isActive =
    isNavActive(pathname, item.href) ||
    (item.submenu?.some((subItem) => isNavActive(pathname, subItem.href)) ?? false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen]);

  return (
    <div ref={dropdownRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls={menuId}
        className={`inline-flex min-h-10 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition ${focusOutlineInset} ${
          isActive
            ? 'border-foreground font-bold text-foreground'
            : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
        }`}
      >
        <span className="hidden text-current sm:block">{item.icon}</span>
        <span>{item.name}</span>
        <svg
          aria-hidden="true"
          focusable="false"
          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      <AnimatePresence>
        {isOpen ? (
          <motion.div
            id={menuId}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="ground-white absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-md border border-border bg-card shadow-md"
          >
            <div className="border-b border-border bg-muted px-4 py-3">
              <p className="text-xs font-semibold text-muted-foreground">{item.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
            </div>
            <div className="p-2">
              {item.submenu?.map((subItem) => {
                const isSubActive = isNavActive(pathname, subItem.href);
                return (
                  <Link
                    key={subItem.name}
                    href={subItem.href}
                    onClick={() => setIsOpen(false)}
                    aria-current={isSubActive ? 'page' : undefined}
                    className={`flex items-start gap-3 rounded-md px-3 py-3 transition ${
                      isSubActive
                        ? 'bg-accent text-brand-bar'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span className="mt-0.5">{subItem.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{subItem.name}</span>
                      <span className="mt-1 block text-xs leading-5 opacity-80">
                        {subItem.description}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
