'use client';

import Image from 'next/image';
import { motion } from 'framer-motion';
import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline';
import { getTeamAbbreviation, getTeamLogo } from '@/lib/teamLogos';
import type { SortDirection, SortField } from './matchLogTableTypes';

export const OpponentCell = ({ opponent }: { opponent: string }) => {
  const logo = getTeamLogo(opponent);
  const abbreviation = getTeamAbbreviation(opponent);

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background p-1">
        <Image
          src={logo}
          alt=""
          aria-hidden="true"
          width={24}
          height={24}
          className="h-6 w-6 object-contain"
          unoptimized={logo.endsWith('.svg')}
        />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold text-foreground">{opponent}</span>
        <span className="block text-xs font-medium uppercase text-muted-foreground">
          {abbreviation}
        </span>
      </span>
    </div>
  );
};

export const SortButton = ({
  field,
  children,
  align = 'left',
  sortField,
  sortDirection,
  onSort,
}: {
  field: SortField;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  children: React.ReactNode;
  align?: 'left' | 'center' | 'right';
}) => (
  <button
    onClick={() => onSort(field)}
    className={`flex w-full items-center gap-1 font-medium transition-colors duration-200 hover:text-primary ${
      align === 'right'
        ? 'justify-end text-right'
        : align === 'center'
          ? 'justify-center text-center'
          : 'justify-start text-left'
    }`}
    aria-label={`Sort by ${field}`}
  >
    {children}
    {sortField === field && (
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.2 }}>
        {sortDirection === 'asc' ? (
          <ChevronUpIcon className="w-4 h-4" />
        ) : (
          <ChevronDownIcon className="w-4 h-4" />
        )}
      </motion.div>
    )}
  </button>
);
