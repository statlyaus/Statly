import { useId, useState, type DragEvent } from 'react';
import { focusOutline } from '@/components/ui/controlStyles';
import { getTeamInitials, getTeamLogoImageStyle } from '../leagueTabPanelUtils';
import { toSafeImagePreviewSrc } from './teamSettingsModel';
import type { TeamSettingsForm } from './useTeamSettings';

const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');

/**
 * The team symbol preview, editable the way Apple's image well is (HIG image views): drop or paste
 * an image onto it, or press Delete to clear it. Each is an unsaved change until Save team symbol.
 * Copying or dragging the picture out is the browser's own image behaviour.
 */
export function TeamSymbolWell({
  form,
  teamName,
}: {
  form: TeamSettingsForm;
  teamName: string;
}): React.JSX.Element {
  const {
    teamSymbolUrl,
    setTeamSymbolUrl,
    teamSymbolPositionX,
    teamSymbolPositionY,
    teamSymbolZoom,
    setPendingTeamSymbolUploadDataUrl,
    handleTeamSymbolUpload,
    isSavingTeamSymbol,
  } = form;
  const [dropping, setDropping] = useState(false);
  const hintId = useId();
  const previewSrc = toSafeImagePreviewSrc(teamSymbolUrl);

  const allowDrop = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    setDropping(true);
  };

  return (
    <div className="grid w-full max-w-sm gap-2">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- an image well takes paste and Delete while focused. */}
      <div
        role="group"
        aria-label="Team symbol"
        aria-describedby={hintId}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focus is how paste and Delete reach the well.
        tabIndex={0}
        onDragEnter={allowDrop}
        onDragOver={allowDrop}
        onDragLeave={() => setDropping(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDropping(false);
          void handleTeamSymbolUpload(event.dataTransfer.files[0]);
        }}
        onPaste={(event) => {
          const file = event.clipboardData.files[0];
          if (!file) return;
          event.preventDefault();
          void handleTeamSymbolUpload(file);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Delete' && event.key !== 'Backspace') return;
          if (event.metaKey || event.ctrlKey || event.altKey || isSavingTeamSymbol) return;
          event.preventDefault();
          setPendingTeamSymbolUploadDataUrl(null);
          setTeamSymbolUrl('');
        }}
        className={`relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-cut border bg-muted shadow-sm ${focusOutline} ${
          dropping
            ? 'border-product-ring outline-[3px] outline-dashed outline-ring'
            : 'border-border'
        }`}
      >
        {previewSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- Renders local data-URL or user-supplied image preview with live framing transforms.
          <img
            src={previewSrc}
            alt={`${teamName} symbol preview`}
            referrerPolicy="no-referrer"
            style={getTeamLogoImageStyle({
              teamLogoPositionX: teamSymbolPositionX,
              teamLogoPositionY: teamSymbolPositionY,
              teamLogoZoom: teamSymbolZoom,
            })}
            className="h-full w-full object-cover will-change-transform"
          />
        ) : (
          <span className="text-5xl font-semibold text-foreground">
            {getTeamInitials(teamName)}
          </span>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,transparent_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%+0.5px),transparent_calc(50%+0.5px)),linear-gradient(to_bottom,transparent_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%+0.5px),transparent_calc(50%+0.5px))] mix-blend-difference"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-cut border border-background/45 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_18%,transparent)]"
        />
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        Drop or paste a PNG, JPEG or WebP image here, or press Delete to clear it.
      </p>
    </div>
  );
}
