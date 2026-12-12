'use client';

import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { alertStyles } from '@/components/ui/controlStyles';
import type { DraftManagerProps } from './draftManagerHelpers';
import { DraftManagerHeader } from './draftManager/DraftManagerHeader';
import { DraftSettingsModal } from './draftManager/DraftSettingsModal';
import { DraftSetupChecklist } from './draftManager/DraftSetupChecklist';
import { ExistingDraftCard } from './draftManager/ExistingDraftCard';
import { useDraftManager } from './draftManager/useDraftManager';

export default function DraftManager(props: DraftManagerProps) {
  const manager = useDraftManager(props);
  const { showDraftSettings, existingDraft, error } = manager;

  return (
    <div className="border border-border bg-card text-card-foreground">
      <DraftManagerHeader manager={manager} />

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className={`mx-6 mt-6 flex items-center space-x-2 p-4 ${alertStyles({ tone: 'error' })}`}
        >
          <ExclamationTriangleIcon className="h-5 w-5 text-destructive-text" />
          <span>{error}</span>
        </div>
      )}

      {/* Existing Draft Display */}
      {existingDraft && <ExistingDraftCard manager={manager} existingDraft={existingDraft} />}

      {/* Draft Creation Section */}
      {!existingDraft && <DraftSetupChecklist manager={manager} />}

      {/* Draft Settings Modal */}
      {showDraftSettings && <DraftSettingsModal manager={manager} />}
    </div>
  );
}
