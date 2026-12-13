'use client';

import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';

import { floatingStyles, focusInset, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { isNavActive, type NavigationItem } from './navigationConfig';
import { TabText } from './TabText';

export function NavDropdown({
  item,
  pathname,
}: {
  item: NavigationItem;
  pathname: string | null | undefined;
}) {
  const isActive =
    isNavActive(pathname, item.href) ||
    (item.submenu?.some((subItem) => isNavActive(pathname, subItem.href)) ?? false);

  return (
    <Menu as="div" className="relative">
      {({ open }) => (
        <>
          <MenuButton
            className={`inline-flex min-h-10 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition ${focusInset} ${
              isActive
                ? 'border-foreground font-bold text-foreground'
                : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="hidden text-current sm:block" aria-hidden="true">
              {item.icon}
            </span>
            <TabText text={item.name} />
            <svg
              aria-hidden="true"
              className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </MenuButton>

          <MenuItems
            portal
            anchor="bottom end"
            className={cn(
              floatingStyles(),
              'z-[120] w-80 max-w-[calc(100vw-1rem)] origin-top-right overflow-hidden p-2 [--anchor-gap:0.5rem] focus:outline-none'
            )}
          >
            {item.submenu?.map((subItem) => {
              const isSubActive = isNavActive(pathname, subItem.href);
              return (
                <MenuItem key={subItem.name}>
                  <Link
                    href={subItem.href}
                    aria-current={isSubActive ? 'page' : undefined}
                    className={cn(menuItemStyles(), 'items-start py-3')}
                  >
                    <span className="mt-0.5 shrink-0" aria-hidden="true">
                      {subItem.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{subItem.name}</span>
                      <span className="mt-0.5 block font-sans text-xs font-normal leading-5 text-muted-foreground">
                        {subItem.description}
                      </span>
                    </span>
                  </Link>
                </MenuItem>
              );
            })}
          </MenuItems>
        </>
      )}
    </Menu>
  );
}
