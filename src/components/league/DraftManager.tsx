'use client';

import { AlertTriangle } from 'lucide-react';
import { alertStyles } from '@/components/ui/controlStyles';
import type { DraftManagerProps } from './draftManagerHelpers';
import { DraftManagerHeader } from './draftManager/DraftManagerHeader';
import { DraftSettingsModal } from './draftManager/DraftSettingsModal';
import { DraftSetupChecklist } from './draftManager/DraftSetupChecklist';
import { ExistingDraftCard } from './draftManager/ExistingDraftCard';
import { useDraftManager } from './draftManager/useDraftManager';

export default function DraftManager(props: DraftManagerProps) {
  const manager = useDraftManager(props);
  const { showDraftSettings, existingDraft, isLoadingDraft, error } = manager;

  return (
    <div className="border border-border bg-card text-card-foreground">
      <DraftManagerHeader manager={manager} />

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className={`mx-6 mb-6 max-md:mx-4 max-md:mb-4 flex items-center space-x-2 p-4 ${alertStyles({ tone: 'error' })}`}
        >
          <AlertTriangle aria-hidden="true" className="h-5 w-5 text-destructive-text" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Draft Status */}
      {isLoadingDraft && !existingDraft && (
        <div
          role="status"
          aria-busy="true"
          className="space-y-4 border-t border-border p-6 max-md:p-4"
        >
          <p className="text-sm text-muted-foreground">Loading draft details…</p>
          <div className="animate-pulse motion-reduce:animate-none space-y-3">
            <div className="h-6 w-48 bg-muted" />
            <div className="h-20 bg-muted" />
            <div className="h-12 w-40 bg-muted" />
          </div>
        </div>
      )}

      {/* Existing Draft Display */}
      {!isLoadingDraft && existingDraft && (
        <ExistingDraftCard manager={manager} existingDraft={existingDraft} />
      )}

      {/* Draft Creation Section */}
      {!isLoadingDraft && !existingDraft && <DraftSetupChecklist manager={manager} />}

      {/* Draft Settings Modal */}
      {showDraftSettings && <DraftSettingsModal manager={manager} />}
    </div>
  );
}
