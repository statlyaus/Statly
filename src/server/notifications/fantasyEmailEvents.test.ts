import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebaseAdmin', () => ({ adminAuth: {}, firebaseAdminIsDisabled: () => true }));

import { isEmailEnabledForSettings } from './fantasyEmailEvents';

describe('isEmailEnabledForSettings', () => {
  it('defaults to enabled when no notification settings are stored', () => {
    expect(isEmailEnabledForSettings(null, 'tradeAlerts')).toBe(true);
    expect(isEmailEnabledForSettings(undefined, 'waiverAlerts')).toBe(true);
    expect(isEmailEnabledForSettings({}, 'draftReminders')).toBe(true);
  });

  it('respects global emailNotifications opt-out', () => {
    expect(isEmailEnabledForSettings({ emailNotifications: false }, 'tradeAlerts')).toBe(false);
    expect(
      isEmailEnabledForSettings({ emailNotifications: false, tradeAlerts: true }, 'tradeAlerts')
    ).toBe(false);
  });

  it('respects per-category preference opt-out', () => {
    expect(isEmailEnabledForSettings({ tradeAlerts: false }, 'tradeAlerts')).toBe(false);
    expect(isEmailEnabledForSettings({ tradeAlerts: false }, 'waiverAlerts')).toBe(true);
  });
});
