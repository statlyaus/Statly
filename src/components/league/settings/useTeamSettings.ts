import { useEffect, useState } from 'react';
import type { League, LeagueMember, LeagueMemberNotificationSettings } from '@/types/leagues';
import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { DEFAULT_TEAM_SYMBOL_ZOOM } from '@/lib/teamSymbol';
import { getTeamLogoPositionValue, getTeamLogoZoomValue } from '../leagueTabPanelUtils';
import type { LeagueSettingsMessage } from './leagueSettingsNormalize';
import {
  readFileAsDataUrl,
  resizeTeamSymbolDataUrl,
  TEAM_SYMBOL_UPLOAD_MAX_BYTES,
  TEAM_SYMBOL_UPLOAD_TYPES,
} from './teamSymbolUpload';
import {
  getMemberNotificationSettings,
  mergeMemberResponse,
  type TeamNotificationToggleKey,
} from './teamSettingsModel';

/** The team symbol as last saved, to tell when the form has changes still to save. */
function savedTeamSymbolOf(member: LeagueMember | undefined) {
  return {
    url: member?.teamLogoUrl ?? '',
    positionX: getTeamLogoPositionValue(member?.teamLogoPositionX),
    positionY: getTeamLogoPositionValue(member?.teamLogoPositionY),
    zoom: getTeamLogoZoomValue(member?.teamLogoZoom),
  };
}

interface UseTeamSettingsOptions {
  league: League;
  currentUserId?: string;
  currentMember?: LeagueMember;
  onMemberChange?: (member: LeagueMember) => void;
}

/**
 * The viewer's team name, notifications and team symbol, each saved to the members/me route and
 * reset whenever the member changes.
 */
export function useTeamSettings({
  league,
  currentUserId,
  currentMember,
  onMemberChange,
}: UseTeamSettingsOptions) {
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
  const [savedTeamSymbol, setSavedTeamSymbol] = useState(() => savedTeamSymbolOf(currentMember));
  const hasUnsavedTeamSymbol =
    teamSymbolUrl !== savedTeamSymbol.url ||
    teamSymbolPositionX !== savedTeamSymbol.positionX ||
    teamSymbolPositionY !== savedTeamSymbol.positionY ||
    teamSymbolZoom !== savedTeamSymbol.zoom;

  const hasUnsavedTeamSettings =
    teamName.trim() !== (currentMember?.teamName ?? '') ||
    JSON.stringify(notificationSettings) !==
      JSON.stringify(getMemberNotificationSettings(currentMember));

  const memberTeamName = currentMember?.teamName;
  const memberNotificationSettings = currentMember?.notificationSettings;
  useEffect(() => {
    setTeamName(memberTeamName ?? '');
    setNotificationSettings(
      getMemberNotificationSettings({ notificationSettings: memberNotificationSettings })
    );
  }, [memberNotificationSettings, memberTeamName]);

  // Its own effect, so saving the team name doesn't wipe a symbol edit that isn't saved yet.
  useEffect(() => {
    setTeamSymbolUrl(currentMember?.teamLogoUrl ?? '');
    setTeamSymbolPositionX(getTeamLogoPositionValue(currentMember?.teamLogoPositionX));
    setTeamSymbolPositionY(getTeamLogoPositionValue(currentMember?.teamLogoPositionY));
    setTeamSymbolZoom(getTeamLogoZoomValue(currentMember?.teamLogoZoom));
    setPendingTeamSymbolUploadDataUrl(null);
    setSavedTeamSymbol({
      url: currentMember?.teamLogoUrl ?? '',
      positionX: getTeamLogoPositionValue(currentMember?.teamLogoPositionX),
      positionY: getTeamLogoPositionValue(currentMember?.teamLogoPositionY),
      zoom: getTeamLogoZoomValue(currentMember?.teamLogoZoom),
    });
  }, [
    currentMember?.teamLogoPositionX,
    currentMember?.teamLogoPositionY,
    currentMember?.teamLogoUrl,
    currentMember?.teamLogoZoom,
  ]);

  // Leaving with an unsaved team symbol would lose it.
  useEffect(() => {
    if (!hasUnsavedTeamSymbol) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedTeamSymbol]);

  const updateNotificationSetting = (key: TeamNotificationToggleKey, value: boolean) => {
    setNotificationSettings((current) => ({ ...current, [key]: value }));
  };

  const saveTeamSettings = async () => {
    if (!currentUserId || !currentMember) return;

    try {
      setIsSavingTeamSettings(true);
      setTeamSettingsMessage(null);
      // Left out unless it was changed here, so a page opened before an unsubscribe can't undo it.
      const savedEmails = getMemberNotificationSettings(currentMember).emailNotifications;
      const { emailNotifications, ...otherSettings } = notificationSettings;
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/members/me`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            teamName,
            notificationSettings:
              emailNotifications === savedEmails ? otherSettings : notificationSettings,
          }),
        },
        currentUserId
      );
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? REQUEST_FAILED_MESSAGE);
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

    const framedPositionX = getTeamLogoPositionValue(nextPositionX);
    const framedPositionY = getTeamLogoPositionValue(nextPositionY);
    const framedZoom = getTeamLogoZoomValue(nextZoom);
    const shouldResizePendingUpload =
      pendingTeamSymbolUploadDataUrl !== null &&
      nextTeamSymbolUrl === pendingTeamSymbolUploadDataUrl;
    // An upload is saved already cropped to its framing, so it is stored at the centre and full
    // size; keeping its framing too would zoom and shift it a second time wherever it shows.
    const normalizedPositionX = shouldResizePendingUpload ? 50 : framedPositionX;
    const normalizedPositionY = shouldResizePendingUpload ? 50 : framedPositionY;
    const normalizedZoom = shouldResizePendingUpload ? DEFAULT_TEAM_SYMBOL_ZOOM : framedZoom;

    try {
      setIsSavingTeamSymbol(true);
      setTeamSymbolMessage(null);
      const teamLogoUrlForSave = shouldResizePendingUpload
        ? await resizeTeamSymbolDataUrl(
            pendingTeamSymbolUploadDataUrl,
            framedPositionX,
            framedPositionY,
            framedZoom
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
        throw new Error(payload.error ?? REQUEST_FAILED_MESSAGE);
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
      setSavedTeamSymbol(savedTeamSymbolOf(nextMember));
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

  const clearTeamSymbolDraft = () => {
    setPendingTeamSymbolUploadDataUrl(null);
    setTeamSymbolUrl('');
    setTeamSymbolMessage(null);
  };

  const revertTeamSymbol = () => {
    setTeamSymbolUrl(savedTeamSymbol.url);
    setTeamSymbolPositionX(savedTeamSymbol.positionX);
    setTeamSymbolPositionY(savedTeamSymbol.positionY);
    setTeamSymbolZoom(savedTeamSymbol.zoom);
    setPendingTeamSymbolUploadDataUrl(null);
    setTeamSymbolMessage(null);
  };

  return {
    teamName,
    setTeamName,
    notificationSettings,
    updateNotificationSetting,
    teamSettingsMessage,
    isSavingTeamSettings,
    hasUnsavedTeamSettings,
    saveTeamSettings,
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
  };
}

export type TeamSettingsForm = ReturnType<typeof useTeamSettings>;
