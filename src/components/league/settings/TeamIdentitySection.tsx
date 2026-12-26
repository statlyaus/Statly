import { useId } from 'react';
import type { League } from '@/types/leagues';
import {
  alertStyles,
  buttonStyles,
  fieldStyles,
  focusOutline,
} from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { MAX_TEAM_SYMBOL_ZOOM, MIN_TEAM_SYMBOL_ZOOM } from '@/lib/teamSymbol';
import { getTeamLogoPositionValue, getTeamLogoZoomValue } from '../leagueTabPanelUtils';
import { TeamSymbolWell } from './TeamSymbolWell';
import type { TeamSettingsForm } from './useTeamSettings';

/** Team symbol URL or upload, save and clear, and the zoom and centre sliders. */
export function TeamIdentitySection({
  form,
  league,
  teamName,
}: {
  form: TeamSettingsForm;
  league: League;
  teamName: string;
}): React.JSX.Element {
  const titleId = useId();
  const isPhone = useIsPhone();
  const {
    teamSymbolUrl,
    setTeamSymbolUrl,
    teamSymbolPositionX,
    setTeamSymbolPositionX,
    teamSymbolPositionY,
    setTeamSymbolPositionY,
    teamSymbolZoom,
    setTeamSymbolZoom,
    setPendingTeamSymbolUploadDataUrl,
    teamSymbolMessage,
    isSavingTeamSymbol,
    hasUnsavedTeamSymbol,
    saveTeamSymbol,
    clearTeamSymbolDraft,
    revertTeamSymbol,
    handleTeamSymbolUpload,
  } = form;
  const uploadHintId = useId();
  const zoomId = useId();
  const positionXId = useId();
  const positionYId = useId();

  return (
    <section className="border border-border bg-card p-5 max-md:p-4" aria-labelledby={titleId}>
      <div className="grid gap-6 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] lg:items-start">
        <div>
          <h3 id={titleId} className="heading-card text-foreground">
            Team identity
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Position the image used for your team across {league.name}.
          </p>
        </div>

        <div className="flex flex-col gap-5">
          {teamSymbolMessage && (
            <div
              role="status"
              className={alertStyles({
                tone: teamSymbolMessage.type === 'success' ? 'success' : 'error',
                className: 'px-4 py-3 text-sm',
              })}
            >
              {teamSymbolMessage.text}
            </div>
          )}

          <div className="grid gap-4">
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Team symbol URL
              <input
                type="url"
                autoComplete="off"
                value={teamSymbolUrl.startsWith('data:') ? '' : teamSymbolUrl}
                placeholder="https://example.com/team-symbol.png"
                onChange={(event) => {
                  setPendingTeamSymbolUploadDataUrl(null);
                  setTeamSymbolUrl(event.target.value);
                }}
                className={fieldStyles()}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                  Upload team symbol
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-describedby={uploadHintId}
                    onChange={(event) => void handleTeamSymbolUpload(event.target.files?.[0])}
                    className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-cut file:border-0 file:bg-muted file:px-4 file:py-2 file:text-sm file:font-semibold file:text-foreground max-md:min-h-11 max-md:file:min-h-11"
                  />
                </label>
                <span id={uploadHintId} className="text-xs font-normal text-muted-foreground">
                  PNG, JPEG or WebP, up to 2 MB.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveTeamSymbol(teamSymbolUrl)}
                  disabled={isSavingTeamSymbol}
                  className={buttonStyles({ variant: 'primary' })}
                >
                  {isSavingTeamSymbol ? 'Saving...' : 'Save team symbol'}
                </button>
                <button
                  type="button"
                  onClick={clearTeamSymbolDraft}
                  disabled={isSavingTeamSymbol || !teamSymbolUrl}
                  className={buttonStyles()}
                >
                  Clear
                </button>
                {hasUnsavedTeamSymbol && (
                  <button
                    type="button"
                    onClick={revertTeamSymbol}
                    disabled={isSavingTeamSymbol}
                    className={buttonStyles()}
                  >
                    Revert
                  </button>
                )}
                <p aria-live="polite" className="text-sm text-muted-foreground">
                  {hasUnsavedTeamSymbol ? 'Unsaved changes' : ''}
                </p>
              </div>
            </div>
          </div>

          {/* On a phone the preview sits here, with the sliders that move it. Never on screen at
              first paint there, as Team details opens first. */}
          {isPhone ? (
            <div className="max-w-56">
              <TeamSymbolWell form={form} teamName={teamName} />
            </div>
          ) : null}

          <div className="grid gap-4">
            <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
              <span>
                <label htmlFor={zoomId}>Zoom</label>
                <span aria-hidden="true">
                  {' · '}
                  <span className="tabular-nums">{teamSymbolZoom.toFixed(2)}x</span>
                </span>
              </span>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="w-10 text-xs text-muted-foreground">
                  {MIN_TEAM_SYMBOL_ZOOM}x
                </span>
                <input
                  id={zoomId}
                  type="range"
                  min={MIN_TEAM_SYMBOL_ZOOM}
                  max={MAX_TEAM_SYMBOL_ZOOM}
                  step="0.05"
                  value={teamSymbolZoom}
                  aria-valuetext={`${teamSymbolZoom.toFixed(2)}x`}
                  onChange={(event) =>
                    setTeamSymbolZoom(getTeamLogoZoomValue(Number(event.target.value)))
                  }
                  className={`min-h-11 w-full accent-product-ring ${focusOutline}`}
                />
                <span aria-hidden="true" className="w-10 text-right text-xs text-muted-foreground">
                  {MAX_TEAM_SYMBOL_ZOOM}x
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
              <span>
                <label htmlFor={positionXId}>Horizontal centre</label>
                <span aria-hidden="true">
                  {' · '}
                  <span className="tabular-nums">{teamSymbolPositionX}%</span>
                </span>
              </span>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="w-10 text-xs text-muted-foreground">
                  Left
                </span>
                <input
                  id={positionXId}
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={teamSymbolPositionX}
                  aria-valuetext={`${teamSymbolPositionX}% from left`}
                  onChange={(event) =>
                    setTeamSymbolPositionX(getTeamLogoPositionValue(Number(event.target.value)))
                  }
                  className={`min-h-11 w-full accent-product-ring ${focusOutline}`}
                />
                <span aria-hidden="true" className="w-10 text-right text-xs text-muted-foreground">
                  Right
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
              <span>
                <label htmlFor={positionYId}>Vertical centre</label>
                <span aria-hidden="true">
                  {' · '}
                  <span className="tabular-nums">{teamSymbolPositionY}%</span>
                </span>
              </span>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="w-10 text-xs text-muted-foreground">
                  Top
                </span>
                <input
                  id={positionYId}
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={teamSymbolPositionY}
                  aria-valuetext={`${teamSymbolPositionY}% from top`}
                  onChange={(event) =>
                    setTeamSymbolPositionY(getTeamLogoPositionValue(Number(event.target.value)))
                  }
                  className={`min-h-11 w-full accent-product-ring ${focusOutline}`}
                />
                <span aria-hidden="true" className="w-10 text-right text-xs text-muted-foreground">
                  Bottom
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
