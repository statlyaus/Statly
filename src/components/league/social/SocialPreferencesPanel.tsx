'use client';

import { useId, useState } from 'react';

import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import type { SocialNotificationPreferences } from '@/types/social';

import { useReportUnsaved, type UnsavedChange } from '../settings/useReportUnsaved';

const preferenceLabels: Array<{
  key: keyof SocialNotificationPreferences;
  label: string;
  description: string;
}> = [
  {
    key: 'chatInApp',
    label: 'League chat',
    description: 'Show in-app activity for new chat messages.',
  },
  {
    key: 'boardPosts',
    label: 'All message-board posts',
    description: 'Notify me when any new discussion is created.',
  },
  {
    key: 'ownPostReplies',
    label: 'Replies to my posts',
    description: 'Notify me when someone replies to my discussion.',
  },
  {
    key: 'announcements',
    label: 'Commissioner announcements',
    description: 'Notify me about official league announcements.',
  },
  {
    key: 'tradeDiscussions',
    label: 'Trade discussions',
    description: 'Notify me about activity in the Trades category.',
  },
  {
    key: 'mentions',
    label: 'Mentions',
    description: 'Notify me when another member mentions me.',
  },
  {
    key: 'systemActivityInApp',
    label: 'League activity',
    description: 'Show draft, transaction, and scoring events in the Activity view.',
  },
];

export default function SocialPreferencesPanel({
  preferences,
  onSave,
  onClose,
  onUnsavedChange,
}: {
  preferences: SocialNotificationPreferences;
  onSave: (preferences: SocialNotificationPreferences) => Promise<void>;
  onClose?: () => void;
  onUnsavedChange?: UnsavedChange;
}): React.JSX.Element {
  const [draft, setDraft] = useState(preferences);
  const fieldPrefix = useId();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportUnsaved(
    preferenceLabels.some(({ key }) => draft[key] !== preferences[key]),
    onUnsavedChange
  );

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(draft);
      if (onClose) {
        onClose();
      } else {
        setSaved(true);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="social-preferences-heading"
      className="border-b border-border bg-card p-4 text-foreground"
    >
      <h2 id="social-preferences-heading" className="heading-card text-foreground">
        Social notifications
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose which league conversations contribute to your notifications.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {preferenceLabels.map((preference) => (
          <label
            key={preference.key}
            htmlFor={`${fieldPrefix}-${preference.key}`}
            className="grid min-h-16 cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 border border-border bg-card p-3"
          >
            <input
              id={`${fieldPrefix}-${preference.key}`}
              type="checkbox"
              aria-labelledby={`${fieldPrefix}-${preference.key}-label`}
              aria-describedby={`${fieldPrefix}-${preference.key}-description`}
              checked={draft[preference.key]}
              onChange={(event) => {
                setSaved(false);
                setDraft((current) => ({
                  ...current,
                  [preference.key]: event.target.checked,
                }));
              }}
              className={`row-span-2 mt-1 size-4 border-border text-brand-bar ${focusOutline}`}
            />
            <span
              id={`${fieldPrefix}-${preference.key}-label`}
              className="block text-sm font-semibold text-foreground"
            >
              {preference.label}
            </span>
            <span
              id={`${fieldPrefix}-${preference.key}-description`}
              className="mt-0.5 block text-xs leading-5 text-muted-foreground"
            >
              {preference.description}
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-destructive-text">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Social notification preferences saved.
        </p>
      ) : null}
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className={buttonStyles({ variant: 'primary' })}
        >
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
        {onClose ? (
          <button type="button" onClick={onClose} disabled={saving} className={buttonStyles()}>
            Cancel
          </button>
        ) : null}
      </div>
    </section>
  );
}
