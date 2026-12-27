export type LeagueEmailPreferenceKey =
  'tradeAlerts' | 'waiverAlerts' | 'draftReminder' | 'lineupReminder' | 'bloodsuckerAlerts';

/** Whether a member's stored notification settings allow league emails. Unset means yes. */
export function isEmailEnabledForSettings(
  rawSettings: unknown,
  preferenceKey?: LeagueEmailPreferenceKey
): boolean {
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) return true;
  const settings = rawSettings as Record<string, unknown>;
  if (settings.emailNotifications === false) return false;
  return !(preferenceKey && settings[preferenceKey] === false);
}
