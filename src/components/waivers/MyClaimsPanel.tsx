'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MoveButtons, moveItem, SortableList } from '@/components/ui/SortableList';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import {
  claimStatusLabel,
  formatDropOptionLabel,
  getClaimStatusTone,
  pendingClaimsInOrder,
  type PlayerOption,
  type WaiverClaim,
  type WaiverClaimActions,
  type WaiverClaimStatus,
  type WaiverClaimUpdateResult,
} from './waiverHelpers';
import { PlayerNameLink } from './WaiverPanels';

/**
 * The coach's own claims: the pending ones in the order the run takes them, where he can rank them,
 * change who is dropped or cancel, then the ones already decided.
 */
export function MyClaimsPanel({
  claims,
  rosterDropOptions = [],
  isFaab = false,
  timeZone,
  onCancelClaim,
  onUpdateClaims,
}: {
  claims: WaiverClaim[];
  rosterDropOptions?: PlayerOption[];
  /** Bids decide the order in a FAAB league, so its claims are not ranked by hand. */
  isFaab?: boolean;
  timeZone?: string;
} & Pick<WaiverClaimActions, 'onCancelClaim' | 'onUpdateClaims'>): React.JSX.Element {
  const titleId = useId();
  const { confirm, dialog } = useConfirmDialog();
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  // The pressed button leaves with its claim or form and would take focus with it.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const pending = pendingClaimsInOrder(claims);
  const decided = claims.filter((claim) => claim.status !== 'pending');

  const save = async (
    send: () => Promise<WaiverClaimUpdateResult>,
    done?: string
  ): Promise<boolean> => {
    setSaving(true);
    setNotice(null);
    setError(null);
    const result = await send().finally(() => setSaving(false));
    if (result.ok) setNotice(done ?? null);
    else setError(result.error);
    return result.ok;
  };

  const handleCancel = async (claim: WaiverClaim) => {
    if (!onCancelClaim || saving) return;
    const bidText =
      typeof claim.bidAmount === 'number'
        ? ` ($${claim.bidAmount.toLocaleString('en-AU')} bid)`
        : '';
    const confirmed = await confirm({
      title: `Cancel waiver claim for ${claim.playerName}?`,
      description: `Your pending claim for ${claim.playerName}${bidText} will be removed and cannot be undone.`,
      confirmLabel: 'Cancel claim',
      cancelLabel: 'Keep claim',
      tone: 'danger',
    });
    if (!confirmed) return;
    await save(() => onCancelClaim(claim.id), `Claim for ${claim.playerName} cancelled.`);
  };

  const handleMove = (from: number, to: number) => {
    if (!onUpdateClaims || saving) return;
    const order = moveItem(pending, from, to).map((claim) => claim.id);
    void save(() => onUpdateClaims({ order }));
  };

  const handleChangeDrop = async (claim: WaiverClaim, dropPlayerId: string | null) => {
    if (!onUpdateClaims) return;
    const dropName = rosterDropOptions.find((option) => option.id === dropPlayerId)?.name;
    const saved = await save(
      () => onUpdateClaims({ claimId: claim.id, dropPlayerId }),
      dropName
        ? `${dropName} will be dropped if you win ${claim.playerName}.`
        : `No player will be dropped if you win ${claim.playerName}.`
    );
    if (saved) setEditingId(null);
  };

  const renderPending = (claim: WaiverClaim, move?: React.ReactNode) => (
    <ClaimRow
      claim={claim}
      timeZone={timeZone}
      actions={
        <>
          {move}
          {onUpdateClaims ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setEditingId(editingId === claim.id ? null : claim.id);
              }}
              id={`change-drop-${claim.id}`}
              aria-expanded={editingId === claim.id}
              aria-label={`Change who is dropped for ${claim.playerName}`}
              className={buttonStyles({ size: 'sm', className: 'min-h-11' })}
            >
              Change drop
            </button>
          ) : null}
          {onCancelClaim ? (
            <button
              type="button"
              onClick={() => void handleCancel(claim)}
              aria-disabled={saving || undefined}
              aria-label={`Cancel claim for ${claim.playerName}`}
              className={buttonStyles({ size: 'sm', className: 'min-h-11' })}
            >
              Cancel claim
            </button>
          ) : null}
        </>
      }
    >
      {editingId === claim.id ? (
        <ChangeDropForm
          claim={claim}
          options={rosterDropOptions}
          saving={saving}
          error={error}
          onSave={(dropPlayerId) => void handleChangeDrop(claim, dropPlayerId)}
          onClose={() => {
            setError(null);
            setEditingId(null);
            document.getElementById(`change-drop-${claim.id}`)?.focus();
          }}
        />
      ) : null}
    </ClaimRow>
  );

  return (
    <section
      className="border border-border bg-card p-4 text-card-foreground"
      aria-labelledby={titleId}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id={titleId} className="heading-card text-foreground">
            My claims
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Pending and processed waiver claims.</p>
        </div>
        <span className={badgeStyles({ tone: 'neutral', size: 'sm', caps: false })}>
          {claims.length}
        </span>
      </div>

      {notice ? (
        <p
          ref={noticeRef}
          role="status"
          tabIndex={-1}
          className={alertStyles({ tone: 'success', className: 'mt-4 p-3 text-sm font-medium' })}
        >
          {notice}
        </p>
      ) : null}
      {error && !editingId ? (
        <p role="alert" className={alertStyles({ tone: 'error', className: 'mt-4 p-3 text-sm' })}>
          {error}
        </p>
      ) : null}

      {claims.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No active waiver claims.</p>
      ) : null}

      {pending.length > 1 && !isFaab && onUpdateClaims ? (
        <div className="mt-4">
          <p className="text-xs text-muted-foreground">
            Put the player you want most first. Claims decided on the same day are taken in this
            order.
          </p>
          <SortableList
            items={pending}
            getId={(claim) => claim.id}
            getName={(claim) => claim.playerName}
            onMove={handleMove}
            busy={saving}
            label="Pending claims"
            className="mt-2 divide-y divide-border"
            rowClassName="flex items-start gap-1 bg-card py-3"
            renderRow={(claim, index, handle) => (
              <>
                {handle}
                <div className="min-w-0 flex-1">
                  {renderPending(
                    claim,
                    <MoveButtons
                      name={claim.playerName}
                      index={index}
                      count={pending.length}
                      listName="my claims"
                      busy={saving}
                      onMove={handleMove}
                    />
                  )}
                </div>
              </>
            )}
          />
        </div>
      ) : pending.length > 0 ? (
        <ul className="mt-4 divide-y divide-border">
          {pending.map((claim) => (
            <li key={claim.id} className="py-3">
              {renderPending(claim)}
            </li>
          ))}
        </ul>
      ) : null}

      {decided.length > 0 ? (
        <div className="mt-4">
          {pending.length > 0 ? (
            <h3 className="text-sm font-semibold text-foreground">Processed</h3>
          ) : null}
          <ul className="divide-y divide-border">
            {decided.map((claim) => (
              <li key={claim.id} className="py-3">
                <ClaimRow claim={claim} timeZone={timeZone} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {dialog}
    </section>
  );
}

function ClaimRow({
  claim,
  timeZone,
  actions,
  children,
}: {
  claim: WaiverClaim;
  timeZone?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      <div className="flex items-start gap-3">
        <ClaimStatusIcon status={claim.status} />
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-semibold text-foreground">
            Add <PlayerNameLink id={claim.playerId} name={claim.playerName} />
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {claim.playerPosition || 'Position pending'} - {claim.playerTeam || 'Club pending'}
            {typeof claim.bidAmount === 'number' ? ` - $${claim.bidAmount} bid` : ''}
            {claim.dropPlayerName ? ` - drop ${claim.dropPlayerName}` : ''}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Submitted {formatLeagueTime(claim.submittedAt, timeZone)}
          </div>
          {claim.status === 'pending' && claim.settlesAt ? (
            <div className="mt-1 text-xs text-muted-foreground">
              Decision due {formatLeagueTime(claim.settlesAt, timeZone)}
            </div>
          ) : null}
          {claim.status === 'failed' && claim.reason ? (
            <div className="mt-1 break-words text-xs text-foreground">
              Not awarded: {claim.reason}
            </div>
          ) : null}
        </div>
        <span
          className={badgeStyles({
            tone: getClaimStatusTone(claim.status),
            size: 'sm',
            caps: false,
          })}
        >
          {claimStatusLabel(claim.status)}
        </span>
      </div>
      {actions ? <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div> : null}
      {children}
    </>
  );
}

function ChangeDropForm({
  claim,
  options,
  saving,
  error,
  onSave,
  onClose,
}: {
  claim: WaiverClaim;
  options: PlayerOption[];
  saving: boolean;
  error: string | null;
  onSave: (dropPlayerId: string | null) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [dropPlayerId, setDropPlayerId] = useState(claim.dropPlayerId ?? '');
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => selectRef.current?.focus(), []);

  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) onSave(dropPlayerId || null);
      }}
    >
      <label className={`${fieldLabelStyles} min-w-0 flex-1 basis-56`}>
        Drop if you win {claim.playerName}
        <select
          ref={selectRef}
          value={dropPlayerId}
          onChange={(event) => setDropPlayerId(event.target.value)}
          className={fieldStyles()}
        >
          <option value="">None</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {formatDropOptionLabel(option)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" aria-disabled={saving || undefined} className={buttonStyles()}>
        {saving ? 'Saving…' : 'Save'}
      </button>
      <button type="button" onClick={onClose} className={buttonStyles({ variant: 'ghost' })}>
        Keep as is
      </button>
      {error ? (
        <p role="alert" className="basis-full text-sm text-destructive-text">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function ClaimStatusIcon({ status }: { status: WaiverClaimStatus }): React.JSX.Element | null {
  if (status === 'successful') {
    return <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />;
  }
  if (status === 'cancelled') {
    return <X className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-5 w-5 shrink-0 text-destructive-text" aria-hidden="true" />;
  }
  return null;
}
