// cspell:words Ballers Bayside Bazza Bontempelli Daicos Lachie Tommo
'use client';

import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type Ref,
  type ReactElement,
} from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { fetchApi } from '@/lib/api';
import {
  COACH_NAME_MAX_LENGTH,
  parseMigrationPaste,
  type ParsedMigrationSlot,
} from '@/lib/leagues/migrationImport';
import {
  consumePendingMigrationImportHash,
  decodeMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';
import { prepareMigrationScreenshotDataUrl } from '@/lib/leagues/migrationScreenshotClient';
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

export interface FlushedMigrationPasteResult extends MigrationImportPayload {
  status: 'none' | 'applied' | 'invalid';
  suggestedTeamCount?: number;
}

interface EditableMigrationRow extends ParsedMigrationSlot {
  key: string;
}

interface LeagueMigrationImportSectionProps {
  teamCount: number;
  disabled?: boolean;
  flushRef?: Ref<() => FlushedMigrationPasteResult>;
  onTeamCountSuggest?: (nextTeamCount: number) => void;
  onLeagueNameSuggest?: (suggestedName: string) => void;
  onBusyChange?: (busy: boolean) => void;
  onChange: (payload: MigrationImportPayload) => void;
}

let nextRowSeq = 1;
function makeRowKey(): string {
  nextRowSeq += 1;
  return `mig-row-${nextRowSeq}`;
}

function extractClipboardImageFile(clipboardData: DataTransfer | null): File | null {
  if (!clipboardData) return null;
  let imageFile =
    Array.from(clipboardData.files ?? []).find((file) =>
      file.type.toLowerCase().startsWith('image/')
    ) ?? null;

  if (!imageFile) {
    for (const item of Array.from(clipboardData.items ?? [])) {
      if (item.kind === 'file' && item.type.toLowerCase().startsWith('image/')) {
        const asFile = item.getAsFile();
        if (asFile) {
          imageFile = asFile;
          break;
        }
      }
    }
  }
  if (!imageFile) return null;

  // Spreadsheet apps (Excel, Numbers, Calc) copy both TSV text/plain and a PNG preview bitmap;
  // let native text paste win unless text/plain is empty or merely echoes the copied filename.
  const plainText = clipboardData.getData?.('text/plain')?.trim() ?? '';
  if (plainText && plainText !== imageFile.name) {
    return null;
  }
  return imageFile;
}

export function LeagueMigrationImportSection({
  teamCount,
  disabled = false,
  flushRef,
  onTeamCountSuggest,
  onLeagueNameSuggest,
  onBusyChange,
  onChange,
}: LeagueMigrationImportSectionProps): ReactElement {
  const pasteId = useId();
  const noticeId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadSeqRef = useRef(0);
  // The paste box text when the rows were last filled; other text in the box was never imported.
  const importedPasteTextRef = useRef('');
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState<EditableMigrationRow[]>([]);
  const [ownerRowKey, setOwnerRowKey] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [isUploadingScreenshot, setIsUploadingScreenshot] = useState(false);

  const controlsDisabled = disabled || isUploadingScreenshot;

  const setUploadingState = (busy: boolean) => {
    setIsUploadingScreenshot(busy);
    onBusyChange?.(busy);
  };

  const toPayload = (
    nextRows: EditableMigrationRow[],
    nextOwnerKey: string | null
  ): MigrationImportPayload => {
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
    return { ownerTeamName, migrationSlots };
  };

  const emitChange = (nextRows: EditableMigrationRow[], nextOwnerKey: string | null) => {
    onChange(toPayload(nextRows, nextOwnerKey));
  };

  const applyImportedSlots = (
    slots: readonly ParsedMigrationSlot[],
    suggestedLeagueName?: string | null
  ) => {
    const editable: EditableMigrationRow[] = slots.map((slot) => ({
      ...slot,
      key: makeRowKey(),
    }));
    const defaultOwnerKey = editable[0]?.key ?? null;
    importedPasteTextRef.current = pasteText;
    setRows(editable);
    setOwnerRowKey(defaultOwnerKey);
    setImportNotice(null);

    if (editable.length > 0 && onTeamCountSuggest) {
      onTeamCountSuggest(editable.length);
    }
    if (suggestedLeagueName && onLeagueNameSuggest) {
      onLeagueNameSuggest(suggestedLeagueName);
    }
    emitChange(editable, defaultOwnerKey);
  };

  const applyImportedSlotsRef = useRef(applyImportedSlots);
  applyImportedSlotsRef.current = applyImportedSlots;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const fromHash = window.location.hash ? decodeMigrationImportHash(window.location.hash) : null;
    const decoded = fromHash ?? consumePendingMigrationImportHash();
    if (!decoded) return;
    // Clear any stashed copy if the URL hash itself satisfied the import.
    if (fromHash) {
      consumePendingMigrationImportHash();
    }
    applyImportedSlotsRef.current(decoded.slots, decoded.leagueName);
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  const handleParsePaste = () => {
    if (controlsDisabled) return;
    uploadSeqRef.current += 1;
    setUploadingState(false);
    const parsed = parseMigrationPaste(pasteText);
    if (parsed.length === 0) {
      setImportNotice(
        'No team names found. Paste one team per line (for example: "1. Bayside Ballers - Lachie").'
      );
      return;
    }
    applyImportedSlots(parsed);
  };

  const handlePasteBlur = () => {
    if (controlsDisabled || rows.length > 0 || !pasteText.trim()) return;
    const parsed = parseMigrationPaste(pasteText);
    if (parsed.length > 0) {
      applyImportedSlots(parsed);
    }
  };

  useImperativeHandle(flushRef, () => () => {
    if (controlsDisabled || !pasteText.trim()) {
      return { ...toPayload(rows, ownerRowKey), status: 'none' };
    }
    // Already imported: the rows now say what the person wants, even when they removed them all.
    if (pasteText.trim() === importedPasteTextRef.current.trim()) {
      return { ...toPayload(rows, ownerRowKey), status: 'none' };
    }
    if (rows.length > 0) {
      // Importing here would replace any edits made in the rows, so the person decides.
      setImportNotice(
        'The text in the paste box was not imported. Press Import teams to replace your list with it, or clear the box to keep your list as it is.'
      );
      return { status: 'invalid', migrationSlots: [] };
    }
    const parsed = parseMigrationPaste(pasteText);
    if (parsed.length === 0) {
      setImportNotice(
        'No team names found. Paste one team per line (for example: "1. Bayside Ballers - Lachie").'
      );
      return { status: 'invalid', migrationSlots: [] };
    }
    const editable: EditableMigrationRow[] = parsed.map((slot) => ({
      ...slot,
      key: makeRowKey(),
    }));
    const defaultOwnerKey = editable[0]?.key ?? null;
    importedPasteTextRef.current = pasteText;
    setRows(editable);
    setOwnerRowKey(defaultOwnerKey);
    setImportNotice(null);
    onTeamCountSuggest?.(editable.length);
    const payload = toPayload(editable, defaultOwnerKey);
    onChange(payload);
    return {
      ...payload,
      status: 'applied',
      suggestedTeamCount: editable.length,
    };
  });

  const processScreenshotFile = async (file: File) => {
    if (controlsDisabled) return;
    const seq = uploadSeqRef.current + 1;
    uploadSeqRef.current = seq;
    setUploadingState(true);
    setImportNotice(null);

    try {
      const imageDataUrl = await prepareMigrationScreenshotDataUrl(file);
      const response = (await fetchApi('leagues/migration-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl }),
      })) as {
        success?: boolean;
        data?: { leagueName?: string | null; slots?: ParsedMigrationSlot[] };
      } | null;

      if (uploadSeqRef.current !== seq) return;

      const payloadData = response?.data;
      const slots = Array.isArray(payloadData?.slots) ? payloadData.slots : [];

      if (slots.length === 0) {
        setImportNotice(
          'No fantasy team names were spotted in that screenshot. Try cropping closer to the ladder or paste the team list instead.'
        );
        return;
      }

      applyImportedSlots(slots, payloadData?.leagueName ?? null);
    } catch (error) {
      if (uploadSeqRef.current !== seq) return;
      setImportNotice(
        error instanceof Error
          ? error.message
          : 'Could not read that screenshot right now. Paste your team list instead.'
      );
    } finally {
      if (uploadSeqRef.current === seq) {
        setUploadingState(false);
      }
    }
  };

  const handleScreenshotInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void processScreenshotFile(file);
  };

  const handlePasteClipboard = (event: ClipboardEvent<HTMLElement>) => {
    const imageFile = extractClipboardImageFile(event.clipboardData);
    if (!imageFile) return;
    event.preventDefault();
    if (controlsDisabled) return;
    void processScreenshotFile(imageFile);
  };

  const handleAddBlankRow = () => {
    if (controlsDisabled || rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max) return;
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
    if (controlsDisabled) return;
    const nextRows = rows.map((row) => (row.key === key ? { ...row, ...patch } : row));
    setRows(nextRows);
    emitChange(nextRows, ownerRowKey);
  };

  const handleRemoveRow = (key: string) => {
    if (controlsDisabled) return;
    const nextRows = rows.filter((row) => row.key !== key);
    const nextOwnerKey = ownerRowKey === key ? (nextRows[0]?.key ?? null) : ownerRowKey;
    setRows(nextRows);
    setOwnerRowKey(nextOwnerKey);
    emitChange(nextRows, nextOwnerKey);
  };

  const handleSelectOwnerRow = (key: string) => {
    if (controlsDisabled) return;
    setOwnerRowKey(key);
    emitChange(rows, key);
  };

  const handleClearAll = () => {
    if (disabled) return;
    uploadSeqRef.current += 1;
    setUploadingState(false);
    setRows([]);
    setOwnerRowKey(null);
    setPasteText('');
    importedPasteTextRef.current = '';
    setImportNotice(null);
    onChange({ ownerTeamName: undefined, migrationSlots: [] });
  };

  const unclaimedCount = rows.filter(
    (row) => row.key !== ownerRowKey && row.teamName.trim().length > 0
  ).length;
  const overCapacity = unclaimedCount > Math.max(teamCount - 1, 0);

  return (
    <div className="space-y-4" onPaste={handlePasteClipboard}>
      <div>
        <label htmlFor={pasteId} className="text-sm font-semibold text-foreground">
          Paste teams or last season&apos;s ladder
        </label>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          One team per line, yours included, with the coach after a dash if you like, or upload or
          paste a screenshot of last season&apos;s ladder. Your mates pick their team from your
          invite link, so you don&apos;t need their email addresses.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="migration-screenshot-input"
          disabled={controlsDisabled}
          onChange={handleScreenshotInputChange}
          className="sr-only"
        />
        <textarea
          id={pasteId}
          value={pasteText}
          disabled={controlsDisabled}
          aria-describedby={importNotice ? noticeId : undefined}
          onChange={(event) => {
            setPasteText(event.target.value);
            setImportNotice(null);
          }}
          onBlur={handlePasteBlur}
          placeholder={
            '1. Daicos & Chill - Lachie\n2. Bontempelli FC - Bazza\n3. Spoon Collectors - Tommo'
          }
          className={cn(fieldStyles({ size: 'area' }), 'mt-2 font-sans')}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={controlsDisabled || !pasteText.trim()}
            onClick={handleParsePaste}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Import teams
          </button>
          <button
            type="button"
            disabled={controlsDisabled}
            onClick={() => fileInputRef.current?.click()}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            {isUploadingScreenshot && <Spinner size="sm" inherit />}
            {isUploadingScreenshot ? 'Reading screenshot…' : 'Upload ladder screenshot'}
          </button>
          <button
            type="button"
            disabled={controlsDisabled || rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max}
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

      {isUploadingScreenshot && (
        <p role="status" className="sr-only">
          Reading ladder screenshot…
        </p>
      )}

      {importNotice && (
        <div
          id={noticeId}
          role="alert"
          className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-xs')}
        >
          {importNotice}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">
              {rows.length} {rows.length === 1 ? 'team' : 'teams'}, {unclaimedCount} for your mates
              to claim
            </p>
            <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
              Pick which team is yours
            </span>
          </div>

          {overCapacity && (
            <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-3 text-xs')}>
              You&apos;ve listed {rows.length} teams for a {teamCount}-team league. Raise the number
              of teams or remove some from the list.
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
                    disabled={controlsDisabled}
                    aria-pressed={isOwner}
                    onClick={() => handleSelectOwnerRow(row.key)}
                    className={cn(chipStyles({ picked: isOwner }), 'px-3 text-xs sm:min-w-24')}
                  >
                    {isOwner ? 'Your team' : `Team ${index + 1}`}
                  </button>

                  <input
                    type="text"
                    aria-label={`Team ${index + 1} name`}
                    value={row.teamName}
                    disabled={controlsDisabled}
                    maxLength={LEAGUE_CONSTRAINTS.teamName.maxLength}
                    placeholder="Team name"
                    onChange={(event) => handleUpdateRow(row.key, { teamName: event.target.value })}
                    className={fieldStyles({ size: 'sm' })}
                  />

                  <input
                    type="text"
                    aria-label={`Team ${index + 1} coach nickname`}
                    value={row.placeholderCoach ?? ''}
                    disabled={controlsDisabled}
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
                    disabled={controlsDisabled}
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
                    disabled={controlsDisabled}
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
