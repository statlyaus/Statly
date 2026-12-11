'use client';

import { useEffect, useState } from 'react';
import type { League, LeagueMember, LeagueMemberNotificationSettings } from '@/types/leagues';
import { buttonStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { MAX_TEAM_SYMBOL_ZOOM, MIN_TEAM_SYMBOL_ZOOM } from '@/lib/teamSymbol';
import {
  getTeamInitials,
  getTeamLogoImageStyle,
  getTeamLogoPositionValue,
  getTeamLogoZoomValue,
  isRecord,
} from '../leagueTabPanelUtils';
import type { LeagueSettingsMessage } from './leagueSettingsNormalize';
import {
  readFileAsDataUrl,
  resizeTeamSymbolDataUrl,
  TEAM_SYMBOL_UPLOAD_MAX_BYTES,
  TEAM_SYMBOL_UPLOAD_TYPES,
} from './teamSymbolUpload';

type TeamNotificationToggleKey = 'tradePush' | 'waiverPush' | 'draftReminder' | 'scoringAlerts';

const DEFAULT_MEMBER_NOTIFICATION_SETTINGS: LeagueMemberNotificationSettings = {
  tradePush: true,
  waiverPush: true,
  draftReminder: true,
  scoringAlerts: true,
};

function getMemberNotificationSettings(member?: LeagueMember): LeagueMemberNotificationSettings {
  return {
    ...DEFAULT_MEMBER_NOTIFICATION_SETTINGS,
    ...member?.notificationSettings,
  };
}

function toSafeImagePreviewSrc(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function TeamSettingsPanel({
  league,
  currentUserId,
  currentMember,
  onMemberChange,
}: {
  league: League;
  currentUserId?: string;
  currentMember?: LeagueMember;
  onMemberChange?: (member: LeagueMember) => void;
}) {
  const [teamName, setTeamName] = useState(currentMember?.teamName ?? '');
  const [notificationSettings, setNotificationSettings] =
    useState<LeagueMemberNotificationSettings>(() => getMemberNotificationSettings(currentMember));
  const [teamSettingsMessage, setTeamSettingsMessage] = useState<LeagueSettingsMessage | null>(
    null
  );
  const [isSavingTeamSettings, setIsSavingTeamSettings] = useState(false);
  const [teamSymbolUrl, setTeamSymbolUrl] = useState(currentMember?.teamLogoUrl ?? '');
  const [teamSymbolPositionX, setTeamSymbolPositionX] = useState(
    getTeamLogoPositionValue(currentMember?.teamLogoPositionX)
  );
  const [teamSymbolPositionY, setTeamSymbolPositionY] = useState(
    getTeamLogoPositionValue(currentMember?.teamLogoPositionY)
  );
  const [teamSymbolZoom, setTeamSymbolZoom] = useState(
    getTeamLogoZoomValue(currentMember?.teamLogoZoom)
  );
  const [pendingTeamSymbolUploadDataUrl, setPendingTeamSymbolUploadDataUrl] = useState<
    string | null
  >(null);
  const [teamSymbolMessage, setTeamSymbolMessage] = useState<LeagueSettingsMessage | null>(null);
  const [isSavingTeamSymbol, setIsSavingTeamSymbol] = useState(false);

  useEffect(() => {
    setTeamName(currentMember?.teamName ?? '');
    setNotificationSettings(getMemberNotificationSettings(currentMember));
    setTeamSymbolUrl(currentMember?.teamLogoUrl ?? '');
    setTeamSymbolPositionX(getTeamLogoPositionValue(currentMember?.teamLogoPositionX));
    setTeamSymbolPositionY(getTeamLogoPositionValue(currentMember?.teamLogoPositionY));
    setTeamSymbolZoom(getTeamLogoZoomValue(currentMember?.teamLogoZoom));
    setPendingTeamSymbolUploadDataUrl(null);
  }, [
    currentMember?.notificationSettings,
    currentMember?.teamLogoPositionX,
    currentMember?.teamLogoPositionY,
    currentMember?.teamLogoUrl,
    currentMember?.teamLogoZoom,
    currentMember?.teamName,
  ]);

  const updateNotificationSetting = (key: TeamNotificationToggleKey, value: boolean) => {
    setNotificationSettings((current) => ({ ...current, [key]: value }));
  };

  const mergeMemberResponse = (payload: unknown, fallback: LeagueMember): LeagueMember => {
    return isRecord(payload) && isRecord(payload.data) && isRecord(payload.data.member)
      ? ({ ...fallback, ...payload.data.member } as LeagueMember)
      : fallback;
  };

  const saveTeamSettings = async () => {
    if (!currentUserId || !currentMember) return;

    try {
      setIsSavingTeamSettings(true);
      setTeamSettingsMessage(null);
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/members/me`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            teamName,
            notificationSettings,
          }),
        },
        currentUserId
      );
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? `status ${response.status}`);
      }

      const nextMember = mergeMemberResponse(payload, {
        ...currentMember,
        teamName: teamName.trim(),
        notificationSettings,
      });
      setTeamName(nextMember.teamName);
      setNotificationSettings(getMemberNotificationSettings(nextMember));
      onMemberChange?.(nextMember);
      setTeamSettingsMessage({ type: 'success', text: 'Team settings saved.' });
    } catch (error) {
      setTeamSettingsMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to save team settings.',
      });
    } finally {
      setIsSavingTeamSettings(false);
    }
  };

  const saveTeamSymbol = async (
    nextTeamSymbolUrl: string,
    nextPositionX = teamSymbolPositionX,
    nextPositionY = teamSymbolPositionY,
    nextZoom = teamSymbolZoom
  ) => {
    if (!currentUserId || !currentMember) return;

    const normalizedPositionX = getTeamLogoPositionValue(nextPositionX);
    const normalizedPositionY = getTeamLogoPositionValue(nextPositionY);
    const normalizedZoom = getTeamLogoZoomValue(nextZoom);

    try {
      setIsSavingTeamSymbol(true);
      setTeamSymbolMessage(null);
      const shouldResizePendingUpload =
        pendingTeamSymbolUploadDataUrl && nextTeamSymbolUrl === pendingTeamSymbolUploadDataUrl;
      const teamLogoUrlForSave = shouldResizePendingUpload
        ? await resizeTeamSymbolDataUrl(
            pendingTeamSymbolUploadDataUrl,
            normalizedPositionX,
            normalizedPositionY,
            normalizedZoom
          )
        : nextTeamSymbolUrl;
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/members/me`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            teamLogoUrl: teamLogoUrlForSave,
            teamLogoPositionX: normalizedPositionX,
            teamLogoPositionY: normalizedPositionY,
            teamLogoZoom: normalizedZoom,
          }),
        },
        currentUserId
      );
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? `status ${response.status}`);
      }

      const nextMember = mergeMemberResponse(payload, {
        ...currentMember,
        teamLogoUrl: teamLogoUrlForSave || undefined,
        teamLogoPositionX: normalizedPositionX,
        teamLogoPositionY: normalizedPositionY,
        teamLogoZoom: normalizedZoom,
      });

      setTeamSymbolUrl(nextMember.teamLogoUrl ?? '');
      setTeamSymbolPositionX(getTeamLogoPositionValue(nextMember.teamLogoPositionX));
      setTeamSymbolPositionY(getTeamLogoPositionValue(nextMember.teamLogoPositionY));
      setTeamSymbolZoom(getTeamLogoZoomValue(nextMember.teamLogoZoom));
      setPendingTeamSymbolUploadDataUrl(null);
      onMemberChange?.(nextMember);
      setTeamSymbolMessage({ type: 'success', text: 'Team symbol saved.' });
    } catch (error) {
      setTeamSymbolMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to save team symbol.',
      });
    } finally {
      setIsSavingTeamSymbol(false);
    }
  };

  const handleTeamSymbolUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!TEAM_SYMBOL_UPLOAD_TYPES.has(file.type)) {
      setTeamSymbolMessage({ type: 'error', text: 'Upload a PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > TEAM_SYMBOL_UPLOAD_MAX_BYTES) {
      setTeamSymbolMessage({ type: 'error', text: 'Upload an image smaller than 2 MB.' });
      return;
    }

    try {
      setTeamSymbolMessage(null);
      const dataUrl = await readFileAsDataUrl(file);
      setPendingTeamSymbolUploadDataUrl(dataUrl);
      setTeamSymbolUrl(dataUrl);
    } catch (error) {
      setTeamSymbolMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to upload team symbol.',
      });
    }
  };

  if (!currentMember) {
    return (
      <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
        Join this league to manage team settings.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Team Settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your team name, identity, and league notifications.
        </p>
      </div>

      {teamSettingsMessage && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            teamSettingsMessage.type === 'success'
              ? 'border-border bg-muted text-foreground'
              : 'border-destructive-text/30 bg-destructive-soft text-destructive-text'
          }`}
        >
          {teamSettingsMessage.text}
        </div>
      )}

      <section className="rounded-lg border border-border bg-card p-5">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] lg:items-start">
          <div>
            <h3 className="text-base font-semibold text-foreground">Team details</h3>
            <div className="mt-4 grid gap-4">
              <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                Team name
                <input
                  type="text"
                  value={teamName}
                  onChange={(event) => setTeamName(event.target.value)}
                  className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ['tradePush', 'Trade offers'],
                    ['waiverPush', 'Waiver updates'],
                    ['draftReminder', 'Draft reminders'],
                    ['scoringAlerts', 'Scoring alerts'],
                  ] satisfies Array<[TeamNotificationToggleKey, string]>
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex min-h-10 items-center gap-3 rounded-md border border-border bg-muted px-3 text-sm font-medium text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={notificationSettings[key]}
                      onChange={(event) => updateNotificationSetting(key, event.target.checked)}
                      className="size-4 rounded border-border text-brand-bar focus:ring-brand-bar"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void saveTeamSettings()}
                  disabled={isSavingTeamSettings}
                  className={buttonStyles({ variant: 'primary' })}
                >
                  {isSavingTeamSettings ? 'Saving...' : 'Save team settings'}
                </button>
              </div>
            </div>
          </div>

          <div className="relative flex aspect-square w-full max-w-sm items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted shadow-sm">
            {toSafeImagePreviewSrc(teamSymbolUrl) ? (
              <img
                src={toSafeImagePreviewSrc(teamSymbolUrl) ?? undefined}
                alt={`${currentMember.teamName} symbol preview`}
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
                {getTeamInitials(currentMember.teamName)}
              </span>
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,transparent_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%+0.5px),transparent_calc(50%+0.5px)),linear-gradient(to_bottom,transparent_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%-0.5px),color-mix(in_srgb,var(--background)_72%,transparent)_calc(50%+0.5px),transparent_calc(50%+0.5px))] mix-blend-difference"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-xl border border-background/45 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_18%,transparent)]"
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <div className="grid gap-6 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] lg:items-start">
          <div>
            <h3 className="text-base font-semibold text-foreground">Team identity</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Position the image used for your team across {league.name}.
            </p>
          </div>

          <div className="flex flex-col gap-5">
            {teamSymbolMessage && (
              <div
                role="status"
                className={`rounded-lg border px-4 py-3 text-sm ${
                  teamSymbolMessage.type === 'success'
                    ? 'border-border bg-muted text-foreground'
                    : 'border-destructive-text/30 bg-destructive-soft text-destructive-text'
                }`}
              >
                {teamSymbolMessage.text}
              </div>
            )}

            <div className="grid gap-4">
              <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                Team symbol URL
                <input
                  type="url"
                  value={teamSymbolUrl.startsWith('data:') ? '' : teamSymbolUrl}
                  placeholder="https://example.com/team-symbol.png"
                  onChange={(event) => {
                    setPendingTeamSymbolUploadDataUrl(null);
                    setTeamSymbolUrl(event.target.value);
                  }}
                  className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                  Upload team symbol
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => void handleTeamSymbolUpload(event.target.files?.[0])}
                    className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-md file:border-0 file:bg-muted file:px-4 file:py-2 file:text-sm file:font-semibold file:text-foreground"
                  />
                </label>
                <div className="flex gap-2">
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
                    onClick={() => void saveTeamSymbol('')}
                    disabled={isSavingTeamSymbol}
                    className={buttonStyles()}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>

            <div className="grid gap-4">
              <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                Zoom
                <div className="flex items-center gap-3">
                  <span className="w-10 text-xs text-muted-foreground">1x</span>
                  <input
                    type="range"
                    min={MIN_TEAM_SYMBOL_ZOOM}
                    max={MAX_TEAM_SYMBOL_ZOOM}
                    step="0.05"
                    value={teamSymbolZoom}
                    onChange={(event) =>
                      setTeamSymbolZoom(getTeamLogoZoomValue(Number(event.target.value)))
                    }
                    className="w-full accent-brand-bar"
                  />
                  <span className="w-12 text-right text-xs text-muted-foreground">
                    {teamSymbolZoom.toFixed(2)}x
                  </span>
                </div>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                Horizontal centre
                <div className="flex items-center gap-3">
                  <span className="w-10 text-xs text-muted-foreground">Left</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={teamSymbolPositionX}
                    onChange={(event) =>
                      setTeamSymbolPositionX(getTeamLogoPositionValue(Number(event.target.value)))
                    }
                    className="w-full accent-brand-bar"
                  />
                  <span className="w-10 text-right text-xs text-muted-foreground">Right</span>
                </div>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                Vertical centre
                <div className="flex items-center gap-3">
                  <span className="w-10 text-xs text-muted-foreground">Top</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={teamSymbolPositionY}
                    onChange={(event) =>
                      setTeamSymbolPositionY(getTeamLogoPositionValue(Number(event.target.value)))
                    }
                    className="w-full accent-brand-bar"
                  />
                  <span className="w-10 text-right text-xs text-muted-foreground">Bottom</span>
                </div>
              </label>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
