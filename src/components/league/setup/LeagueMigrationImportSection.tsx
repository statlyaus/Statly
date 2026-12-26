// cspell:words Ballers Bayside Bazza Bontempelli Daicos Lachie Tommo
'use client';

import { useId, useState, type ReactElement } from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import {
  COACH_NAME_MAX_LENGTH,
  parseMigrationPaste,
  type ParsedMigrationSlot,
} from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';
import {
  LEAGUE_CONSTRAINTS,
  type MigrationLegacyBadge,
  type MigrationSlotInput,
} from '@/types/leagues';

export interface MigrationImportPayload {
  ownerTeamName?: string;
  migrationSlots: MigrationSlotInput[];
}

interface EditableMigrationRow extends ParsedMigrationSlot {
  key: string;
}

interface LeagueMigrationImportSectionProps {
  teamCount: number;
  disabled?: boolean;
  onTeamCountSuggest?: (nextTeamCount: number) => void;
  onChange: (payload: MigrationImportPayload) => void;
}

let nextRowSeq = 1;
function makeRowKey(): string {
  nextRowSeq += 1;
  return `mig-row-${nextRowSeq}`;
}

export function LeagueMigrationImportSection({
  teamCount,
  disabled = false,
  onTeamCountSuggest,
  onChange,
}: LeagueMigrationImportSectionProps): ReactElement {
  const pasteId = useId();
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState<EditableMigrationRow[]>([]);
  const [ownerRowKey, setOwnerRowKey] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const emitChange = (nextRows: EditableMigrationRow[], nextOwnerKey: string | null) => {
    const ownerRow = nextRows.find((row) => row.key === nextOwnerKey) ?? null;
    const ownerTeamName = ownerRow?.teamName.trim() || undefined;
    const migrationSlots: MigrationSlotInput[] = nextRows
      .filter((row) => row.key !== ownerRow?.key && row.teamName.trim().length > 0)
      .map((row) => ({
        teamName: row.teamName.trim(),
        placeholderCoach: row.placeholderCoach?.trim() || null,
        prevFinishRank: row.prevFinishRank,
        legacyBadge: row.legacyBadge,
      }));
    onChange({ ownerTeamName, migrationSlots });
  };

  const handleParsePaste = () => {
    if (disabled) return;
    const parsed = parseMigrationPaste(pasteText);
    if (parsed.length === 0) {
      setImportNotice(
        'No team names found. Paste one team per line (for example: "1. Bayside Ballers - Lachie").'
      );
      return;
    }

    const editable: EditableMigrationRow[] = parsed.map((slot) => ({
      ...slot,
      key: makeRowKey(),
    }));
    const defaultOwnerKey = editable[0]?.key ?? null;
    setRows(editable);
    setOwnerRowKey(defaultOwnerKey);
    setImportNotice(null);

    if (editable.length > teamCount && onTeamCountSuggest) {
      onTeamCountSuggest(editable.length);
    }
    emitChange(editable, defaultOwnerKey);
  };

  const handleAddBlankRow = () => {
    if (disabled || rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max) return;
    const newRow: EditableMigrationRow = {
      key: makeRowKey(),
      teamName: '',
      placeholderCoach: null,
      prevFinishRank: null,
      legacyBadge: null,
    };
    const nextRows = [...rows, newRow];
    const nextOwnerKey = ownerRowKey ?? newRow.key;
    setRows(nextRows);
    setOwnerRowKey(nextOwnerKey);
    emitChange(nextRows, nextOwnerKey);
  };

  const handleUpdateRow = (key: string, patch: Partial<ParsedMigrationSlot>) => {
    if (disabled) return;
    const nextRows = rows.map((row) => (row.key === key ? { ...row, ...patch } : row));
    setRows(nextRows);
    emitChange(nextRows, ownerRowKey);
  };

  const handleRemoveRow = (key: string) => {
    if (disabled) return;
    const nextRows = rows.filter((row) => row.key !== key);
    const nextOwnerKey = ownerRowKey === key ? (nextRows[0]?.key ?? null) : ownerRowKey;
    setRows(nextRows);
    setOwnerRowKey(nextOwnerKey);
    emitChange(nextRows, nextOwnerKey);
  };

  const handleSelectOwnerRow = (key: string) => {
    if (disabled) return;
    setOwnerRowKey(key);
    emitChange(rows, key);
  };

  const handleClearAll = () => {
    if (disabled) return;
    setRows([]);
    setOwnerRowKey(null);
    setPasteText('');
    setImportNotice(null);
    onChange({ ownerTeamName: undefined, migrationSlots: [] });
  };

  const unclaimedCount = rows.filter(
    (row) => row.key !== ownerRowKey && row.teamName.trim().length > 0
  ).length;
  const overCapacity = unclaimedCount > Math.max(teamCount - 1, 0);

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={pasteId} className="text-sm font-semibold text-foreground">
          Paste teams or last season&apos;s ladder
        </label>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Paste from AFL Fantasy, SuperCoach, Ultimate Footy, WhatsApp, or a spreadsheet. We&apos;ll
          pre-build each team so your mates can claim theirs in one tap — no emails needed.
        </p>
        <textarea
          id={pasteId}
          value={pasteText}
          disabled={disabled}
          onChange={(event) => setPasteText(event.target.value)}
          placeholder={
            '1. Daicos & Chill - Lachie\n2. Bontempelli FC - Bazza\n3. Spoon Collectors - Tommo'
          }
          className={cn(fieldStyles({ size: 'area' }), 'mt-2 font-sans')}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || !pasteText.trim()}
            onClick={handleParsePaste}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Import teams
          </button>
          <button
            type="button"
            disabled={disabled || rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max}
            onClick={handleAddBlankRow}
            className={buttonStyles({ variant: 'ghost', size: 'sm' })}
          >
            Add team manually
          </button>
          {rows.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleClearAll}
              className={buttonStyles({ variant: 'ghost', size: 'sm' })}
            >
              Clear imported teams
            </button>
          )}
        </div>
      </div>

      {importNotice && (
        <div role="note" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-xs')}>
          {importNotice}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">
              Review imported teams ({rows.length} total · {unclaimedCount} waiting for mates to
              claim)
            </p>
            <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
              Pick which team is yours
            </span>
          </div>

          {overCapacity && (
            <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-3 text-xs')}>
              You have {rows.length} teams listed for a {teamCount}-team league. Increase the number
              of teams above or remove {rows.length - teamCount} row(s).
            </div>
          )}

          <div className="space-y-3">
            {rows.map((row, index) => {
              const isOwner = row.key === ownerRowKey;
              return (
                <div
                  key={row.key}
                  className="grid gap-2 border-b border-border pb-3 last:border-b-0 sm:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto_auto] sm:items-center"
                >
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={isOwner}
                    onClick={() => handleSelectOwnerRow(row.key)}
                    className={cn(chipStyles({ picked: isOwner }), 'px-3 text-xs')}
                  >
                    {isOwner ? 'Your team' : `Team ${index + 1}`}
                  </button>

                  <input
                    type="text"
                    aria-label={`Team ${index + 1} name`}
                    value={row.teamName}
                    disabled={disabled}
                    maxLength={LEAGUE_CONSTRAINTS.teamName.maxLength}
                    placeholder="Team name (3-30 chars)"
                    onChange={(event) => handleUpdateRow(row.key, { teamName: event.target.value })}
                    className={fieldStyles({ size: 'sm' })}
                  />

                  <input
                    type="text"
                    aria-label={`Team ${index + 1} coach nickname`}
                    value={row.placeholderCoach ?? ''}
                    disabled={disabled}
                    maxLength={COACH_NAME_MAX_LENGTH}
                    placeholder="Coach nickname (optional)"
                    onChange={(event) =>
                      handleUpdateRow(row.key, {
                        placeholderCoach: event.target.value || null,
                      })
                    }
                    className={fieldStyles({ size: 'sm' })}
                  />

                  <select
                    aria-label={`Team ${index + 1} last season badge`}
                    value={row.legacyBadge ?? ''}
                    disabled={disabled}
                    onChange={(event) =>
                      handleUpdateRow(row.key, {
                        legacyBadge: (event.target.value || null) as MigrationLegacyBadge | null,
                      })
                    }
                    className={fieldStyles({ size: 'sm' })}
                  >
                    <option value="">No badge</option>
                    <option value="REIGNING_PREMIER">Reigning premier</option>
                    <option value="WOODEN_SPOON">Wooden spoon</option>
                  </select>

                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove ${row.teamName || `team ${index + 1}`}`}
                    onClick={() => handleRemoveRow(row.key)}
                    className={buttonStyles({ variant: 'ghost', size: 'xs' })}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
