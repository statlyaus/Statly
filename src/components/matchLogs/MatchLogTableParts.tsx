'use client';

import { motion } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { focusOutline } from '@/components/ui/controlStyles';
import type { SortDirection, SortField } from './matchLogTableTypes';

export const OpponentCell = ({ opponent }: { opponent: string }) => {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <ClubSquare club={opponent} />
      <span className="min-w-0 truncate font-semibold text-foreground">{opponent}</span>
    </div>
  );
};

export const SortButton = ({
  field,
  label,
  children,
  align = 'left',
  sortField,
  sortDirection,
  onSort,
}: {
  field: SortField;
  label?: string;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  children: React.ReactNode;
  align?: 'left' | 'center' | 'right';
}) => (
  <button
    type="button"
    onClick={() => onSort(field)}
    className={`flex w-full items-center gap-1 rounded-cut font-medium transition-colors duration-200 hover:text-primary ${focusOutline} ${
      align === 'right'
        ? 'justify-end text-right'
        : align === 'center'
          ? 'justify-center text-center'
          : 'justify-start text-left'
    }`}
  >
    {children}
    <span className="sr-only">, sort by {label ?? field}</span>
    {sortField === field && (
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.2 }}>
        {sortDirection === 'asc' ? (
          <ChevronUp aria-hidden="true" className="w-4 h-4" />
        ) : (
          <ChevronDown aria-hidden="true" className="w-4 h-4" />
        )}
      </motion.div>
    )}
  </button>
);
