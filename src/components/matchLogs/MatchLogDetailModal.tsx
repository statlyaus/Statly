'use client';

import { Calendar } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import Modal from '@/components/ui/Modal';
import { formatRound, getResultBadge } from './matchLogFormat';
import type { MatchLog } from '@/types/matchLogs';
import type { MatchLogTableState } from './useMatchLogTableState';

/** Detail view for one selected match. */
export function MatchLogDetailModal({
  table,
  selectedMatch,
}: {
  table: MatchLogTableState;
  selectedMatch: MatchLog;
}) {
  const { setSelectedMatch } = table;

  return (
    <Modal
      isOpen
      onClose={() => setSelectedMatch(null)}
      size="xl"
      title={`${selectedMatch.season ? `${selectedMatch.season} ` : ''}Round ${formatRound(selectedMatch.round)} vs ${selectedMatch.opponent}`}
      footer={
        <button
          type="button"
          onClick={() => setSelectedMatch(null)}
          className={buttonStyles({ variant: 'outline', size: 'md' })}
        >
          Close
        </button>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6 pt-4">
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Statly value</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {typeof selectedMatch.totalValue === 'number'
              ? selectedMatch.totalValue.toFixed(2)
              : '-'}
          </div>
        </div>
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Goals</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {selectedMatch.goals ?? '-'}
          </div>
        </div>
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Disposals</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {selectedMatch.disposals ?? '-'}
          </div>
        </div>
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Marks</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {selectedMatch.marks ?? '-'}
          </div>
        </div>
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Tackles</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {selectedMatch.tackles ?? '-'}
          </div>
        </div>
        <div className="bg-muted p-3">
          <div className="text-xs font-medium text-muted-foreground">Result</div>
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {getResultBadge(selectedMatch.result)}
          </div>
        </div>
      </div>

      {(selectedMatch.venue || selectedMatch.matchDate) && (
        <div className="bg-muted p-4 mb-4">
          <h4 className="font-semibold mb-2">Match details</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
            {selectedMatch.venue && (
              <div className="flex items-center gap-2">
                <Calendar aria-hidden="true" className="w-4 h-4 text-muted-foreground" />
                <span>Venue: {selectedMatch.venue}</span>
              </div>
            )}
            {!selectedMatch.venue && (
              <div className="flex items-center gap-2">
                <Calendar aria-hidden="true" className="w-4 h-4 text-muted-foreground" />
                <span>Venue unavailable</span>
              </div>
            )}
            {selectedMatch.matchDate && (
              <div className="flex items-center gap-2">
                <Calendar aria-hidden="true" className="w-4 h-4 text-muted-foreground" />
                <span>Date: {selectedMatch.matchDate}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
