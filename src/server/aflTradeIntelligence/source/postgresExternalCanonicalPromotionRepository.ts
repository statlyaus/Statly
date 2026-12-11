import { buildReviewedLineageCorrectionGraph } from './reviewedLineageCorrectionGraph';
import {
  authenticateReviewedAdmissionScope,
  prepareReviewedOrdinaryCorrection,
  prepareReviewedSpecialCorrection,
  prepareReviewedRookieCorrection,
} from './reviewedAdmissionScope';
import { pickCustodyDateColumns, pickCustodyObservationYear } from './pickCustodyDate';
import { bindRegisteredLineageForPromotion } from './reviewedPickLineagePromotionBinding';
import {
  registerReviewedPickLineage,
  readReviewedPickLineage,
} from './postgresReviewedPickLineageRegistration';
import { previewReviewedPickLineage } from './reviewedPickLineageReadiness';
import { specialEntitlementIdentityReplacementSchema } from './specialEntitlementIdentityReplacementContracts';
import { specialEntitlementRevisionSchema } from './specialEntitlementRevisionContracts';
import { specialEntitlementLifecycleSchema } from './specialEntitlementLifecycleContracts';
import { specialEntitlementAwardSchema } from './specialEntitlementAwardContracts';
import { z } from 'zod';

import {
  canonicalizeAflTradeJson,
  createAflTradeContentAddress,
  sha256AflTradeCanonicalJson,
} from '../artifacts/contentAddress';
import type {
  AflOutcomeSqlClient,
  AflOutcomeSqlTransaction,
} from '../outcomes/postgresOutcomeReleaseRepository';
import { retryAflOutcomeSerializationFailure } from '../outcomes/serializationRetry';
import {
  aflTradeExternalCanonicalPromotionApprovalEvidenceSchema,
  authenticateAflTradeExternalCanonicalPromotionProposal,
  createAflTradeExternalCanonicalPromotionRequest,
  isAflTradePromotedSessionResyncCoverage,
  type AflTradeExternalCanonicalPromotionProposal,
  type AflTradePromotedSessionResyncCoverage,
  type AflTradePromotionPickLineageDeferralReceipt,
} from './externalCanonicalPromotionContracts';
import {
  parseAflTradeExternalReconciliationCandidate,
  type AflTradeExternalReconciliationCandidateRecord,
} from './externalReconciliationCandidateContracts';
import {
  aflTradeNumberOnlyPickIds,
  aflTradePromotionWriteScope,
  isAflTradeUsableCustodyStatus,
} from './pickLineageDeferral';

export interface PromoteAflTradeExternalCandidateInput {
  readonly candidateId: string;
  readonly approvalDecisionId: string;
}

export interface PromotedAflTradeExternalCandidate {
  readonly promotionId: string;
  readonly candidateId: string;
  readonly status: 'finalized';
  readonly idempotentReplay: boolean;
  readonly transactionCount: number;
  readonly transferCount: number;
  readonly draftSelectionCount: number;
  readonly draftPlayerAssetCount: number;
  readonly pickCustodyCount: number;
  readonly pickRealizationCount: number;
  /**
   * The reviewed pick-side deferral this promotion ran under (statlyaus/Statly#869), or null. A
   * deferred-lineage promotion writes no custody observation and no realization for a deferred pick
   * and is never admitted to a promotion-backed corpus or factual release.
   */
  readonly pickLineageDeferral: AflTradePromotionPickLineageDeferralReceipt | null;
}

export class AflTradeExternalCanonicalPromotionError extends Error {
  constructor(
    readonly code:
      | 'INVALID_INPUT'
      | 'CANDIDATE_UNAVAILABLE'
      | 'APPROVAL_UNAVAILABLE'
      | 'REFERENCE_UNAVAILABLE'
      | 'IMMUTABLE_CONFLICT',
    message: string
  ) {
    super(message);
    this.name = 'AflTradeExternalCanonicalPromotionError';
  }
}

type CandidateContent = AflTradeExternalReconciliationCandidateRecord['content'];
type TransactionRecord = CandidateContent['transactions'][number];

interface ApprovalRow extends Record<string, unknown> {
  decision_id: string;
  subject_type: string;
  subject_id: string;
  decision: string;
  decided_at: Date | string;
  evidence_json: unknown;
  current: boolean;
}

interface EvidenceSource extends Record<string, unknown> {
  evidence_id: string;
  batch_id: string;
  capture_id: string;
  anchor_season_year: number;
  season_years: number[];
}

interface IdentityDecision extends Record<string, unknown> {
  resolution_id: string;
  review_decision_id: string;
  entity_kind: 'club' | 'player';
  canonical_id: string;
  current: boolean;
}

interface SourceRow {
  readonly importRowId: string;
  readonly importRunId: string;
  readonly captureId: string;
  readonly seasonYear: number;
  readonly sourceOrdinal: number;
  readonly recordKind: string;
  readonly sourceRecordId: string;
  readonly recordSha256: string;
  readonly evidenceIds: readonly string[];
  readonly record: unknown;
}

interface PromotionRecord {
  readonly recordKind:
    | 'transaction'
    | 'transfer'
    | 'draft_event'
    | 'draft_selection'
    | 'draft_player_asset'
    | 'pick_custody'
    | 'pick_realization';
  readonly sourceRecordId: string;
  readonly canonicalRecordId: string;
  readonly sourceRow: SourceRow;
}

interface DraftKind {
  readonly eventKind:
    | 'national_draft'
    | 'preseason_draft'
    | 'rookie_draft'
    | 'midseason_draft'
    | 'supplemental_selection';
  readonly mechanism:
    'national_draft' | 'preseason_draft' | 'rookie_draft' | 'midseason_draft' | 'mini_draft';
}

interface PickDefinition {
  pickId: string;
  draftYear: number;
  draftType: string;
  nominalRound: number | null;
  nominalPick: number | null;
  originalClubId: string | null;
}

const promotionInputSchema = z
  .object({
    candidateId: z.string().regex(/^external-reconciliation:[a-f0-9]{64}$/),
    approvalDecisionId: z.string().regex(/^review-decision:[a-f0-9]{64}$/),
  })
  .strict();

function isoInstant(value: Date | string): string {
  const instant = value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(instant)) {
    throw new TypeError('Expected an exact UTC millisecond instant.');
  }
  return instant;
}

function exactJson(left: unknown, right: unknown): boolean {
  try {
    return canonicalizeAflTradeJson(left) === canonicalizeAflTradeJson(right);
  } catch {
    return false;
  }
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function mapDraftKind(value: string): DraftKind {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (normalized === 'national' || normalized === 'national_draft') {
    return { eventKind: 'national_draft', mechanism: 'national_draft' };
  }
  if (
    normalized === 'preseason' ||
    normalized === 'pre_season' ||
    normalized === 'preseason_draft'
  ) {
    return { eventKind: 'preseason_draft', mechanism: 'preseason_draft' };
  }
  if (normalized === 'rookie' || normalized === 'rookie_draft') {
    return { eventKind: 'rookie_draft', mechanism: 'rookie_draft' };
  }
  if (
    normalized === 'midseason' ||
    normalized === 'mid_season' ||
    normalized === 'midseason_draft'
  ) {
    return { eventKind: 'midseason_draft', mechanism: 'midseason_draft' };
  }
  if (normalized === 'mini_draft' || normalized === 'supplemental_selection') {
    return { eventKind: 'supplemental_selection', mechanism: 'mini_draft' };
  }
  throw new AflTradeExternalCanonicalPromotionError(
    'REFERENCE_UNAVAILABLE',
    `Draft type ${value} has no reviewed canonical mechanism mapping.`
  );
}

function transactionKind(record: TransactionRecord): {
  eventKind: 'trade' | 'other_acquisition';
  mechanism: 'trade' | 'free_agency';
} {
  if (record.transactionType === 'trade') return { eventKind: 'trade', mechanism: 'trade' };
  if (record.transactionType === 'free_agency') {
    return { eventKind: 'other_acquisition', mechanism: 'free_agency' };
  }
  throw new AflTradeExternalCanonicalPromotionError(
    'REFERENCE_UNAVAILABLE',
    'Other transaction types require a separately reviewed acquisition mechanism.'
  );
}

function mergePickDefinition(definitions: Map<string, PickDefinition>, next: PickDefinition): void {
  const existing = definitions.get(next.pickId);
  if (!existing) {
    definitions.set(next.pickId, { ...next });
    return;
  }
  if (existing.draftYear !== next.draftYear || existing.draftType !== next.draftType) {
    throw new AflTradeExternalCanonicalPromotionError(
      'IMMUTABLE_CONFLICT',
      `Pick ${next.pickId} has conflicting draft scope.`
    );
  }
  const merge = <Key extends 'nominalRound' | 'nominalPick' | 'originalClubId'>(key: Key) => {
    const current = existing[key];
    const incoming = next[key];
    if (current !== null && incoming !== null && current !== incoming) {
      throw new AflTradeExternalCanonicalPromotionError(
        'IMMUTABLE_CONFLICT',
        `Pick ${next.pickId} has conflicting ${key}.`
      );
    }
    if (current === null && incoming !== null) existing[key] = incoming as PickDefinition[Key];
  };
  merge('nominalRound');
  merge('nominalPick');
  merge('originalClubId');
}

/**
 * The picks a promotion defines, from the written transfers, selections and custody (#869). Under a
 * pick-side deferral a stable pick that the written transfers number differently (a trade page's
 * "Pick 46" and a later trade's "Pick 56" for the same entitlement) is defined from its one usable
 * custody observation, the slot it actually became, and listed as custody-defined; each asset keeps
 * its own trade-time number as its recorded label. With no such single custody row, or more than
 * one, the pick is defined without a number: since the pick-identity rules (migration 0273) a pick
 * id names one pick whatever its pages numbered it, so differing numbers are renumbering, not two
 * picks, and no number is the pick's own. Without a deferral nothing changes.
 *
 * A pick only draft selections define (no written transfer or custody row names it) is listed as
 * selection-only: a completed draft session states no round, number or original club, so its
 * definition asserts no pick fact and references a stored pick as it stands (`planPickEnrichment`).
 */
export function resolveWrittenPickDefinitions(
  content: Pick<CandidateContent, 'transfers' | 'draftSelections' | 'pickCustody'>,
  options: {
    deferred: boolean;
    /**
     * The candidate's full custody, for the single-usable-row lookup: a deferred pick's observation
     * is left out of `content.pickCustody` (it is not written) but still names the slot it became.
     */
    definitionCustody: CandidateContent['pickCustody'];
  }
): {
  definitions: Map<string, PickDefinition>;
  custodyDefinedPickIds: string[];
  selectionOnlyPickIds: string[];
} {
  const definitions = new Map<string, PickDefinition>();
  const custodyDefined = new Set<string>();
  // Picks a written transfer or custody row defines: their definitions assert pick facts.
  const factDefined = new Set<string>();
  const renumbered = new Set<string>();
  const reRounded = new Set<string>();
  if (options.deferred) {
    const numbersByPick = new Map<string, Set<number>>();
    const roundsByPick = new Map<string, Set<number>>();
    for (const transfer of content.transfers) {
      if (transfer.asset.kind !== 'pick_entitlement') continue;
      if (transfer.asset.nominalRound !== null) {
        const rounds = roundsByPick.get(transfer.asset.pickId) ?? new Set<number>();
        rounds.add(transfer.asset.nominalRound);
        roundsByPick.set(transfer.asset.pickId, rounds);
      }
      if (transfer.asset.nominalPick === null) continue;
      const numbers = numbersByPick.get(transfer.asset.pickId) ?? new Set<number>();
      numbers.add(transfer.asset.nominalPick);
      numbersByPick.set(transfer.asset.pickId, numbers);
    }
    for (const [pickId, rounds] of roundsByPick) if (rounds.size > 1) reRounded.add(pickId);
    for (const [pickId, numbers] of numbersByPick) {
      if (numbers.size < 2) continue;
      const usable = options.definitionCustody.filter(
        (custody) =>
          custody.pickId === pickId &&
          (custody.status === 'single_source' || custody.status === 'corroborated')
      );
      if (usable.length !== 1) {
        renumbered.add(pickId);
        continue;
      }
      const custody = usable[0]!;
      definitions.set(pickId, {
        pickId,
        draftYear: custody.draftYear,
        draftType: custody.draftType,
        nominalRound: custody.roundNumber,
        nominalPick: custody.recordedPickNumber,
        originalClubId: custody.originalClubId,
      });
      custodyDefined.add(pickId);
    }
  }
  content.transfers.forEach((transfer) => {
    if (transfer.asset.kind !== 'pick_entitlement') return;
    factDefined.add(transfer.asset.pickId);
    // A custody-defined pick keeps the custody slot; the transfers' numbers stay on their assets.
    if (custodyDefined.has(transfer.asset.pickId)) return;
    mergePickDefinition(definitions, {
      pickId: transfer.asset.pickId,
      draftYear: transfer.asset.draftYear,
      draftType: transfer.asset.draftType,
      // A renumbered pick keeps each number (and a round its pages disagree on) on its own asset.
      nominalRound: reRounded.has(transfer.asset.pickId) ? null : transfer.asset.nominalRound,
      nominalPick: renumbered.has(transfer.asset.pickId) ? null : transfer.asset.nominalPick,
      originalClubId: transfer.asset.originalClubId,
    });
  });
  content.draftSelections.forEach((selection) =>
    mergePickDefinition(definitions, {
      pickId: selection.pickId,
      draftYear: selection.draftYear,
      draftType: selection.draftType,
      nominalRound: null,
      nominalPick: null,
      originalClubId: null,
    })
  );
  content.pickCustody.forEach((custody) => {
    factDefined.add(custody.pickId);
    mergePickDefinition(definitions, {
      pickId: custody.pickId,
      draftYear: custody.draftYear,
      draftType: custody.draftType,
      nominalRound: null,
      nominalPick: null,
      originalClubId: custody.originalClubId,
    });
  });
  return {
    definitions,
    custodyDefinedPickIds: [...custodyDefined].sort(),
    selectionOnlyPickIds: [...definitions.keys()]
      .filter((pickId) => !factDefined.has(pickId))
      .sort(),
  };
}

interface ResolvedPickRow {
  pick_id: string;
  draft_season_year: number;
  draft_kind: string;
  nominal_round: number | null;
  nominal_pick: number | null;
  original_club_id: string | null;
  status: string;
  enrichment_id: string | null;
  enrichment_version: number | null;
}

type PickFacts = Pick<PickDefinition, 'nominalRound' | 'nominalPick' | 'originalClubId'>;
const PICK_FACT_COLUMNS = {
  nominalRound: 'nominal_round',
  nominalPick: 'nominal_pick',
  originalClubId: 'original_club_id',
} as const;

/**
 * Compares a promotion's pick definition with the currently resolved canonical facts. A known fact
 * never changes. A fact that is empty in the stored pick may be filled (an enrichment); every other
 * difference, including a definition that omits a known fact, stays an immutable conflict.
 *
 * A definition that asserts no facts (`assertsFacts: false`, a selection-only pick from
 * `resolveWrittenPickDefinitions`) omits nothing: a completed draft session never states a round,
 * number or original club, so it references an approved stored pick of the same draft unchanged,
 * whatever facts an earlier promotion recorded (#853). Its draft scope must still match.
 */
export function planPickEnrichment(
  resolved: ResolvedPickRow,
  definition: PickDefinition & { draftKind: string },
  options: { assertsFacts?: boolean } = {}
): { kind: 'exact' } | { kind: 'enrich'; facts: PickFacts } | { kind: 'conflict' } {
  if (
    resolved.status !== 'approved' ||
    resolved.draft_season_year !== definition.draftYear ||
    resolved.draft_kind !== definition.draftKind
  )
    return { kind: 'conflict' };
  if (options.assertsFacts === false) {
    if (
      definition.nominalRound !== null ||
      definition.nominalPick !== null ||
      definition.originalClubId !== null
    ) {
      throw new TypeError('A definition that asserts no pick facts must carry none.');
    }
    return { kind: 'exact' };
  }
  const facts: PickFacts = { nominalRound: null, nominalPick: null, originalClubId: null };
  let enriched = false;
  for (const [key, column] of Object.entries(PICK_FACT_COLUMNS) as [
    keyof PickFacts,
    (typeof PICK_FACT_COLUMNS)[keyof PickFacts],
  ][]) {
    const stored = resolved[column];
    const incoming = definition[key];
    if (stored !== null && incoming !== stored) return { kind: 'conflict' };
    if (stored === null && incoming !== null) enriched = true;
    (facts as Record<string, unknown>)[key] = stored ?? incoming;
  }
  return enriched ? { kind: 'enrich', facts } : { kind: 'exact' };
}

/**
 * Whether the written picks are defined under the deferral's relaxations: a conflicting stored
 * definition retained, a renumbered pick defined from its one usable custody row. Only a deferred
 * pick-side issue justifies them. A decision that deferred none (#853, migration 0282) only
 * re-syncs draftees or leaves records to an earlier promotion, so a pick it writes keeps the
 * conflict rule of a promotion without a decision.
 */
export function aflTradePickDefinitionsDeferred(
  deferral: { readonly deferredIssueCount: number } | null
): boolean {
  return (deferral?.deferredIssueCount ?? 0) > 0;
}

/**
 * What a promotion does with a pick it would define that is already a canonical pick (#869). A
 * stored pick with different facts, or with empty facts this candidate would fill without a reviewed
 * lineage registration, is an immutable conflict. Under a pick-side deferral such a pick is
 * retained instead: referenced unchanged for the asset, no facts written, listed on the receipt.
 * Without a deferral the conflict throws as before.
 */
export function pickDefinitionDisposition(input: {
  plan: ReturnType<typeof planPickEnrichment> | null;
  deferred: boolean;
  registrationId: string | undefined;
}): 'exact' | 'enrich' | 'retain' | 'conflict' {
  if (input.plan === null) return 'conflict';
  if (input.plan.kind === 'exact') return 'exact';
  if (input.plan.kind === 'enrich' && input.registrationId !== undefined) return 'enrich';
  return input.deferred ? 'retain' : 'conflict';
}

async function reviewedLineageRegistrationFor(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string
): Promise<string | undefined> {
  const result = await transaction.query<{ registration_id: string }>(
    `SELECT registration_id FROM outcome_reviewed_pick_lineage_registration
      WHERE candidate_id=$1 FOR SHARE`,
    [candidateId]
  );
  return result.rows[0]?.registration_id;
}

async function persistPickEnrichment(
  transaction: AflOutcomeSqlTransaction,
  input: {
    pickId: string;
    version: number;
    supersedesEnrichmentId: string | null;
    facts: PickFacts;
    promotionId: string;
    approvalDecisionId: string;
    registrationId: string;
    source: { candidateId: string; transferIds: string[]; custodyIds: string[] };
  }
): Promise<void> {
  const enrichmentId = createAflTradeContentAddress('draft-pick-enrichment', input);
  await transaction.query(
    `INSERT INTO outcome_draft_pick_enrichment
      (enrichment_id,pick_id,version,supersedes_enrichment_id,nominal_round,nominal_pick,
       original_club_id,promotion_id,approval_decision_id,registration_id,source_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
    [
      enrichmentId,
      input.pickId,
      input.version,
      input.supersedesEnrichmentId,
      input.facts.nominalRound,
      input.facts.nominalPick,
      input.facts.originalClubId,
      input.promotionId,
      input.approvalDecisionId,
      input.registrationId,
      canonicalizeAflTradeJson(input.source),
    ]
  );
}

async function loadCandidate(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string
): Promise<AflTradeExternalReconciliationCandidateRecord> {
  const result = await transaction.query<{
    status: string;
    finalized_at: Date | string | null;
    issue_count: number | string;
    candidate_json: unknown;
  }>(
    `SELECT status,finalized_at,issue_count,candidate_json
       FROM outcome_external_reconciliation_candidate
      WHERE candidate_id=$1
      FOR SHARE`,
    [candidateId]
  );
  const row = result.rows[0];
  if (
    result.rows.length !== 1 ||
    row?.status !== 'finalized' ||
    row.finalized_at === null ||
    Number(row.issue_count) !== 0
  ) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'Candidate is absent, open, or contains blocking issues.'
    );
  }
  try {
    const candidate = parseAflTradeExternalReconciliationCandidate(row.candidate_json);
    if (candidate.candidateId !== candidateId) throw new TypeError('Candidate identity mismatch.');
    await authenticateReviewedAdmissionScope(transaction, candidate);
    return candidate;
  } catch (error) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      error instanceof Error ? error.message : 'Candidate content is invalid.'
    );
  }
}

async function loadApproval(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string,
  approvalDecisionId: string
): Promise<{ proposal: AflTradeExternalCanonicalPromotionProposal; promotedAt: string }> {
  const result = await transaction.query<ApprovalRow>(
    `SELECT decision.decision_id,decision.subject_type,decision.subject_id,decision.decision,
            decision.decided_at,decision.evidence_json,
            NOT EXISTS (SELECT 1 FROM outcome_review_decision successor
                         WHERE successor.supersedes_decision_id=decision.decision_id) AS current
       FROM outcome_review_decision decision
      WHERE decision.decision_id=$1
      FOR SHARE`,
    [approvalDecisionId]
  );
  const row = result.rows[0];
  if (
    result.rows.length !== 1 ||
    row?.subject_type !== 'external_reconciliation_candidate' ||
    row.subject_id !== candidateId ||
    row.decision !== 'approved' ||
    row.current !== true
  ) {
    throw new AflTradeExternalCanonicalPromotionError(
      'APPROVAL_UNAVAILABLE',
      'Promotion approval is absent, withdrawn, superseded, or for another candidate.'
    );
  }
  try {
    const evidence = aflTradeExternalCanonicalPromotionApprovalEvidenceSchema.parse(
      row.evidence_json
    );
    return { proposal: evidence.proposal, promotedAt: isoInstant(row.decided_at) };
  } catch (error) {
    throw new AflTradeExternalCanonicalPromotionError(
      'APPROVAL_UNAVAILABLE',
      error instanceof Error ? error.message : 'Promotion approval evidence is invalid.'
    );
  }
}

/**
 * A deferred-lineage candidate (#869) promotes only while its owner `reconciliation_scope` decision is
 * still the current approved decision for the completion it was prepared from.
 */
async function requireCurrentLineageDeferralDecision(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  const deferral = candidate.content.pickLineageDeferral;
  if (deferral === undefined) return;
  const authority = candidate.content.sourceAuthority;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT NOT EXISTS (SELECT 1 FROM outcome_review_decision successor
                         WHERE successor.supersedes_decision_id=decision.decision_id) AS current
       FROM outcome_review_decision decision
      WHERE decision.decision_id=$1
        AND decision.subject_type='reconciliation_scope'
        AND decision.subject_id=$2
        AND decision.decision='approved'
      FOR SHARE`,
    [
      deferral.decisionId,
      authority?.kind === 'historical_plan_completion' ? authority.completionId : '',
    ]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'APPROVAL_UNAVAILABLE',
      'The pick-side deferral decision is absent, withdrawn, superseded, or names another completion.'
    );
  }
}

/**
 * A draft the candidate records as already promoted must still be current canonical when the
 * promotion runs: every candidate selection in it a current approved selection of a finalized
 * promotion (the same test the candidate insert trigger applied, migration 0265).
 */
async function requireCurrentPromotedDrafts(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.promotedDrafts ?? []).length === 0) return;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT outcome_external_candidate_promoted_drafts_current(candidate_json) AS current
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'A draft the candidate leaves to an earlier promotion is no longer current canonical.'
    );
  }
}

/**
 * Every selection the candidate records as re-synced (#853) must still be current canonical once,
 * at its number, under another player, with every other candidate selection of its draft current
 * under its own player (the candidate insert test, migration 0278). Checked only before a first
 * write: once the re-sync is written the selection is current under the candidate's player.
 */
async function requireCurrentResyncedSelections(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.resyncedSelectionIds ?? []).length === 0) return;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT outcome_external_candidate_resynced_selections_current(candidate_json) AS current
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'A selection the candidate re-syncs is no longer current canonical under another player.'
    );
  }
}

/**
 * Every selection the candidate records as re-keyed (#853) must still be current canonical once, at
 * its number, under its club and number-only pick id, with the candidate's usable pick carried by no
 * other current selection (the candidate insert test, migration 0284). Checked only before a first
 * write: once written the selection is current under the candidate's pick.
 */
async function requireCurrentRekeyedSelections(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.rekeyedSelectionIds ?? []).length === 0) return;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT outcome_external_candidate_rekeyed_selections_current(candidate_json) AS current
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'A selection the candidate re-keys is no longer current canonical under its number-only pick id, or its pick is now carried by another selection.'
    );
  }
}

/**
 * The slots of a draft event root that a new version must leave current: every selection on any of
 * its versions at a number the new version does not carry, and every player asset whose player is
 * neither one the new version carries nor one an earlier version recorded at a carried number (the
 * player being replaced), each as long as it is current under asset-scoped supersession (migration
 * 0256). Read before and after the new version is written; whatever was current before must still
 * be. A session re-sync (#853) changes fewer than half of the other slots, so it is additive and
 * retires only what it carries; anything more would silently retire other draftees' selections,
 * assets and the spells that start at them. Only the re-sync path uses this relaxed rule: an
 * ordinary draft write must still carry every recorded slot of its predecessor (#721).
 */
async function currentOtherDraftSlots(
  transaction: AflOutcomeSqlTransaction,
  eventId: string,
  carriedNumbers: readonly number[],
  carriedPlayers: readonly string[]
): Promise<string[]> {
  const result = await transaction.query<{ slot: string }>(
    `SELECT 'selection:'||selection.event_version_id||':'||selection.selection_number AS slot
       FROM outcome_draft_selection selection
       JOIN outcome_event_version version ON version.event_version_id=selection.event_version_id
      WHERE version.event_id=$1 AND NOT (selection.selection_number=ANY($2::integer[]))
        AND NOT outcome_event_version_superseded_for(
              selection.event_version_id,selection.player_id,selection.selection_number)
     UNION ALL
     SELECT 'asset:'||asset.event_version_id||':'||asset.player_id
       FROM outcome_event_asset asset
       JOIN outcome_event_version version ON version.event_version_id=asset.event_version_id
      WHERE version.event_id=$1 AND asset.player_id IS NOT NULL
        AND NOT (asset.player_id=ANY($3::text[]))
        AND NOT EXISTS (SELECT 1 FROM outcome_draft_selection replaced
                          JOIN outcome_event_version replaced_version
                            ON replaced_version.event_version_id=replaced.event_version_id
                         WHERE replaced_version.event_id=$1
                           AND replaced.selection_number=ANY($2::integer[])
                           AND replaced.player_id=asset.player_id)
        AND NOT outcome_event_version_superseded_for(asset.event_version_id,asset.player_id,NULL)
      ORDER BY 1`,
    [eventId, [...carriedNumbers], [...carriedPlayers]]
  );
  return result.rows.map(({ slot }) => slot);
}

/** Refuses a new draft version that retired a slot it does not carry (see currentOtherDraftSlots). */
async function requireOtherDraftSlotsCurrent(
  transaction: AflOutcomeSqlTransaction,
  eventId: string,
  carriedNumbers: readonly number[],
  carriedPlayers: readonly string[],
  before: readonly string[]
): Promise<void> {
  const after = new Set(
    await currentOtherDraftSlots(transaction, eventId, carriedNumbers, carriedPlayers)
  );
  const retired = before.filter((slot) => !after.has(slot));
  if (retired.length > 0) {
    throw new AflTradeExternalCanonicalPromotionError(
      'IMMUTABLE_CONFLICT',
      `Draft event ${eventId}: the new version would retire ${retired.length} recorded slot(s) it does not carry. A later version must carry every slot of the night or change fewer than half of the other slots (migration 0256).`
    );
  }
}

/**
 * Whether the stored version a session re-sync supersedes is still the approved one of its
 * competition and draft, with the date, precision and official name the reviewer approved.
 */
function resyncVersionAsApproved(
  superseded: {
    status: string;
    kind: string;
    mechanism: string;
    event_date: string | null;
    official_name: string;
    date_precision: unknown;
    competition: string;
    season_year: number;
  },
  coverage: AflTradePromotedSessionResyncCoverage,
  competition: string
): boolean {
  const draftKind = mapDraftKind(coverage.draftType);
  return (
    superseded.status === 'approved' &&
    superseded.competition === competition &&
    Number(superseded.season_year) === coverage.draftYear &&
    superseded.kind === draftKind.eventKind &&
    superseded.mechanism === draftKind.mechanism &&
    superseded.event_date === coverage.eventDate &&
    superseded.official_name === coverage.officialName &&
    exactJson(superseded.date_precision ?? null, coverage.datePrecision ?? null)
  );
}

type CandidateDraftSelection =
  AflTradeExternalReconciliationCandidateRecord['content']['draftSelections'][number];

/** A current canonical selection row as a session re-sync re-checks it under the root lock. */
interface PlacedResyncRow {
  selection_id: string;
  event_id: string;
  selection_number: number;
  player_id: string;
  pick_id: string | null;
  club_id: string | null;
}

/**
 * The current canonical rows of the re-synced and re-keyed slots of one coverage entry, and every
 * current row carrying a pick a re-keyed slot takes (pick-identity rule 4). These are the rows of
 * `outcome_current_canonical_draft_selection_picks` (0284), read through 0278's function so a
 * re-sync alone needs nothing later than it.
 */
async function loadPlacedResyncRows(
  transaction: AflOutcomeSqlTransaction,
  competition: string,
  selectionIds: readonly string[],
  rekeyedPickIds: readonly string[]
): Promise<readonly PlacedResyncRow[]> {
  const result = await transaction.query<PlacedResyncRow>(
    `SELECT current.selection_id,current.event_id,current.selection_number,current.player_id,
            stored.pick_id,stored.club_id
       FROM outcome_current_canonical_draft_selection_players($1) current
       JOIN outcome_draft_selection stored
         ON stored.event_version_id=current.event_version_id
        AND stored.selection_number=current.selection_number
      WHERE current.selection_id=ANY($2::text[])
         OR stored.pick_id=ANY($3::text[])`,
    [competition, [...selectionIds], [...rekeyedPickIds]]
  );
  return result.rows;
}

/**
 * The pick id a session re-sync writes for one slot, after checking the slot is still as approved.
 * Each slot is current canonical once, on this root, at its number, under the candidate's club. A
 * re-synced slot is current under another player and keeps the re-versioned row's pick id (migration
 * 0279: the candidate may state it differently or leave it unresolved on the pick side). A re-keyed
 * slot (migration 0284) is current under its own player, or another when it is also re-synced, with
 * the slot's number-only pick id, and takes the candidate's pick, which no other current selection may
 * carry (pick-identity rule 4).
 */
export function aflTradeResyncWrittenPickId(
  selection: Pick<
    CandidateDraftSelection,
    | 'selectionId'
    | 'draftYear'
    | 'draftType'
    | 'selectionNumber'
    | 'roundNumber'
    | 'pickId'
    | 'playerId'
    | 'clubId'
    | 'status'
  >,
  placed: readonly PlacedResyncRow[],
  slot: { eventId: string; resynced: boolean; rekeyed: boolean }
): string | null {
  const rows = placed.filter((row) => row.selection_id === selection.selectionId);
  const row = rows.length === 1 ? rows[0]! : null;
  const playerAsApproved =
    row !== null &&
    (slot.resynced ? row.player_id !== selection.playerId : row.player_id === selection.playerId);
  if (
    row === null ||
    row.event_id !== slot.eventId ||
    Number(row.selection_number) !== selection.selectionNumber ||
    !playerAsApproved ||
    row.club_id !== selection.clubId ||
    selection.status === 'disputed'
  ) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      `Selection ${selection.selectionId} is no longer current canonical once on draft session ${slot.eventId} under the same club and the player the re-sync was approved against.`
    );
  }
  if (!slot.rekeyed) return row.pick_id;
  const pickTaken = placed.some(
    (other) => other.pick_id === selection.pickId && other.selection_id !== selection.selectionId
  );
  if (
    !isAflTradeUsableCustodyStatus(selection.status) ||
    row.pick_id === null ||
    !aflTradeNumberOnlyPickIds(selection).includes(row.pick_id) ||
    row.pick_id === selection.pickId ||
    pickTaken
  ) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      `Selection ${selection.selectionId} no longer carries its number-only pick id, or another current selection carries the pick it is re-keyed to.`
    );
  }
  return selection.pickId;
}

/**
 * A transaction the candidate records as already promoted must still be current canonical when the
 * promotion runs: its trade event current under the same stable key from a finalized promotion and
 * every candidate transfer a promoted asset on that version, under the candidate's pick id for a
 * pick transfer and the candidate's player for a player transfer (the candidate insert test, 0267,
 * with pick ids since 0274 and players since 0277).
 */
async function requireCurrentPromotedTransactions(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.promotedTransactions ?? []).length === 0) return;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT outcome_external_candidate_promoted_transactions_current(candidate_json) AS current
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'A transaction the candidate leaves to an earlier promotion is no longer current canonical.'
    );
  }
}

/**
 * Every custody id the candidate records as deferred must be one of its custody rows without a
 * usable status (the candidate insert test, 0268); the stored candidate is immutable, so this is a
 * re-check of the same fact in the promoter's transaction.
 */
async function requireDeferredCustodyRows(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.deferredCustodyIds ?? []).length === 0) return;
  const result = await transaction.query<{ valid: boolean }>(
    `SELECT outcome_external_candidate_deferred_custody_valid(candidate_json) AS valid
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.valid !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'A custody observation the candidate records as deferred is not an unusable candidate custody row.'
    );
  }
}

/**
 * Every custody row the candidate records as already promoted must still record an observation
 * canonical under a finalized promotion: the same pick, observation time and holder (the canonical
 * unique key) with the same draft, recorded round and pick and original club, and no predecessor on
 * either side (the candidate insert test, 0274). Custody ids may differ, since a re-captured page
 * gives the same observation new evidence; the promotion writes nothing for it, so it never collides
 * with the canonical row.
 */
async function requireCurrentPromotedCustody(
  transaction: AflOutcomeSqlTransaction,
  candidate: AflTradeExternalReconciliationCandidateRecord
): Promise<void> {
  if ((candidate.content.pickLineageDeferral?.promotedCustodyIds ?? []).length === 0) return;
  const result = await transaction.query<{ current: boolean }>(
    `SELECT outcome_external_candidate_promoted_custody_current(candidate_json) AS current
       FROM outcome_external_reconciliation_candidate WHERE candidate_id=$1 FOR SHARE`,
    [candidate.candidateId]
  );
  if (result.rows.length !== 1 || result.rows[0]?.current !== true) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      "A custody observation the candidate leaves to an earlier promotion is no longer canonical with the candidate row's facts."
    );
  }
}

async function loadEvidenceSources(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string
): Promise<{ byEvidenceId: Map<string, EvidenceSource>; captures: EvidenceSource[] }> {
  const result = await transaction.query<EvidenceSource>(
    `SELECT evidence.evidence_id,batch.batch_id,batch.capture_id,capture.anchor_season_year,
            ARRAY(SELECT scope.season_year
                    FROM outcome_source_capture_season scope
                   WHERE scope.capture_id=capture.capture_id
                     AND scope.competition=candidate.competition
                   ORDER BY scope.season_year) AS season_years
       FROM outcome_external_reconciliation_source_batch source
       JOIN outcome_external_reconciliation_candidate candidate
         ON candidate.candidate_id=source.candidate_id
       JOIN outcome_external_evidence_batch batch ON batch.batch_id=source.batch_id
       JOIN outcome_source_capture capture ON capture.capture_id=batch.capture_id
       JOIN outcome_external_evidence_row evidence ON evidence.batch_id=batch.batch_id
      WHERE source.candidate_id=$1
      ORDER BY batch.capture_id,evidence.evidence_id
      FOR SHARE OF candidate,batch,capture,evidence`,
    [candidateId]
  );
  if (result.rows.length === 0) {
    throw new AflTradeExternalCanonicalPromotionError(
      'CANDIDATE_UNAVAILABLE',
      'Candidate has no retained source evidence.'
    );
  }
  const byEvidenceId = new Map(result.rows.map((row) => [row.evidence_id, row]));
  const captures = [
    ...new Map(result.rows.map((row) => [row.capture_id, row] as const)).values(),
  ].sort((left, right) => left.capture_id.localeCompare(right.capture_id));
  return { byEvidenceId, captures };
}

async function currentIdentityDecisions(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string,
  content: CandidateContent
): Promise<Map<string, string>> {
  const requiredPlayers = new Set([
    ...content.transfers.flatMap(({ asset }) =>
      asset.kind === 'player' && asset.playerId ? [asset.playerId] : []
    ),
    ...content.draftSelections.flatMap(({ playerId }) => (playerId ? [playerId] : [])),
  ]);
  const result = await transaction.query<IdentityDecision>(
    `SELECT identity.resolution_id,identity.review_decision_id,identity.entity_kind,
            identity.canonical_id,
            NOT EXISTS (SELECT 1 FROM outcome_review_decision successor
                         WHERE successor.supersedes_decision_id=identity.review_decision_id) AS current
       FROM outcome_external_reconciliation_identity_resolution identity
       JOIN outcome_review_decision decision ON decision.decision_id=identity.review_decision_id
      WHERE identity.candidate_id=$1 AND decision.decision='approved'
      ORDER BY identity.canonical_id,identity.resolution_id
      FOR SHARE OF identity,decision`,
    [candidateId]
  );
  const byPlayer = new Map<string, string>();
  result.rows.forEach((row) => {
    if (row.entity_kind === 'player' && row.current === true && !byPlayer.has(row.canonical_id)) {
      byPlayer.set(row.canonical_id, row.review_decision_id);
    }
  });
  if ([...requiredPlayers].some((playerId) => !byPlayer.has(playerId))) {
    throw new AflTradeExternalCanonicalPromotionError(
      'REFERENCE_UNAVAILABLE',
      'Every promoted player requires an exact current external identity decision.'
    );
  }
  return byPlayer;
}

async function requireReferenceRows(
  transaction: AflOutcomeSqlTransaction,
  candidateId: string,
  content: CandidateContent
): Promise<Map<string, string>> {
  const seasonYears = sortedUnique([
    ...content.transactions.map(({ seasonYear }) => String(seasonYear)),
    ...content.transfers.flatMap(({ asset }) =>
      asset.kind === 'pick_entitlement' ? [String(asset.draftYear)] : []
    ),
    ...content.draftSelections.map(({ draftYear }) => String(draftYear)),
    ...content.pickCustody.map(({ draftYear }) => String(draftYear)),
  ]).map(Number);
  const seasons = await transaction.query<{ season_year: number }>(
    `SELECT season_year FROM outcome_competition_season
      WHERE competition=$1 AND season_year=ANY($2::integer[])`,
    [content.competition, seasonYears]
  );
  if (
    new Set(seasons.rows.map(({ season_year }) => Number(season_year))).size !== seasonYears.length
  ) {
    throw new AflTradeExternalCanonicalPromotionError(
      'REFERENCE_UNAVAILABLE',
      'Every promoted record requires an existing canonical competition season.'
    );
  }
  const clubs = sortedUnique([
    ...content.transactions.flatMap(({ parties }) => parties),
    ...content.transfers.flatMap(({ fromClubId, toClubId, asset }) => [
      ...(fromClubId ? [fromClubId] : []),
      ...(toClubId ? [toClubId] : []),
      ...(asset.kind === 'pick_entitlement' && asset.originalClubId ? [asset.originalClubId] : []),
    ]),
    ...content.draftSelections.flatMap(({ clubId }) => (clubId ? [clubId] : [])),
    ...content.pickCustody.flatMap(({ originalClubId, currentClubId }) => [
      ...(originalClubId ? [originalClubId] : []),
      ...(currentClubId ? [currentClubId] : []),
    ]),
  ]);
  if (clubs.length > 0) {
    const rows = await transaction.query<{ club_id: string }>(
      `SELECT club_id FROM outcome_club
        WHERE club_id=ANY($1::text[]) AND status='approved'::"OutcomeRecordStatus"`,
      [clubs]
    );
    if (new Set(rows.rows.map(({ club_id }) => club_id)).size !== clubs.length) {
      throw new AflTradeExternalCanonicalPromotionError(
        'REFERENCE_UNAVAILABLE',
        'Every promoted club must already be an approved canonical AFL club.'
      );
    }
  }
  const players = sortedUnique([
    ...content.transfers.flatMap(({ asset }) =>
      asset.kind === 'player' && asset.playerId ? [asset.playerId] : []
    ),
    ...content.draftSelections.flatMap(({ playerId }) => (playerId ? [playerId] : [])),
  ]);
  if (players.length > 0) {
    const rows = await transaction.query<{ player_id: string }>(
      `SELECT player_id FROM outcome_player
        WHERE player_id=ANY($1::text[]) AND status='approved'::"OutcomeRecordStatus"`,
      [players]
    );
    if (new Set(rows.rows.map(({ player_id }) => player_id)).size !== players.length) {
      throw new AflTradeExternalCanonicalPromotionError(
        'REFERENCE_UNAVAILABLE',
        'Every promoted player must already be an approved canonical AFL player.'
      );
    }
  }
  return currentIdentityDecisions(transaction, candidateId, content);
}

async function lockKeys(
  transaction: AflOutcomeSqlTransaction,
  values: readonly string[]
): Promise<void> {
  const keys = sortedUnique(values);
  if (keys.length === 0) return;
  await transaction.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(lock_key,0))
       FROM unnest($1::text[]) AS lock_key`,
    [keys]
  );
}

async function currentEventVersion(
  transaction: AflOutcomeSqlTransaction,
  eventId: string
): Promise<{ eventVersionId: string; version: number; recordedAt: string } | null> {
  const result = await transaction.query<{
    event_version_id: string;
    version: number;
    recorded_at: Date | string;
  }>(
    `SELECT current.event_version_id,current.version,current.recorded_at
       FROM outcome_event_version current
       LEFT JOIN outcome_event_version superseded_by
         ON superseded_by.supersedes_version_id=current.event_version_id
      WHERE current.event_id=$1 AND superseded_by.event_version_id IS NULL
      FOR SHARE OF current`,
    [eventId]
  );
  if (result.rows.length > 1) {
    throw new AflTradeExternalCanonicalPromotionError(
      'IMMUTABLE_CONFLICT',
      `Event ${eventId} has more than one current version.`
    );
  }
  const row = result.rows[0];
  return row
    ? {
        eventVersionId: row.event_version_id,
        version: Number(row.version),
        recordedAt: isoInstant(row.recorded_at),
      }
    : null;
}

async function ensureEventRoot(
  transaction: AflOutcomeSqlTransaction,
  input: { eventId: string; competition: string; seasonYear: number; stableKey: string }
): Promise<void> {
  await transaction.query(
    `INSERT INTO outcome_event (event_id,competition,season_year,stable_key)
     VALUES ($1,$2,$3,$4) ON CONFLICT (event_id) DO NOTHING`,
    [input.eventId, input.competition, input.seasonYear, input.stableKey]
  );
  const exact = await transaction.query(
    `SELECT event_id FROM outcome_event
      WHERE event_id=$1 AND competition=$2 AND season_year=$3 AND stable_key=$4
      FOR SHARE`,
    [input.eventId, input.competition, input.seasonYear, input.stableKey]
  );
  if (exact.rows.length !== 1) {
    throw new AflTradeExternalCanonicalPromotionError(
      'IMMUTABLE_CONFLICT',
      `Event root ${input.eventId} already has different scope.`
    );
  }
}

type ReviewedTransactionDate =
  AflTradeExternalCanonicalPromotionProposal['content']['transactionDateCoverage'][number];
type PromotedTransactionRecord = TransactionRecord & {
  datePrecision?: Extract<ReviewedTransactionDate, { datePrecision?: unknown }>['datePrecision'];
};

/** The candidate transaction with its reviewed day, or its reviewed trade-period window when undated. */
function reviewedTransactionRecord(
  source: TransactionRecord,
  coverage: ReviewedTransactionDate
): PromotedTransactionRecord {
  return {
    ...source,
    occurredOn: coverage.occurredOn,
    ...('datePrecision' in coverage && coverage.datePrecision !== undefined
      ? { datePrecision: coverage.datePrecision }
      : {}),
  };
}

function plannedTradeVersion(
  promotionId: string,
  record: PromotedTransactionRecord,
  predecessor: { eventVersionId: string; version: number } | null
) {
  const version = (predecessor?.version ?? 0) + 1;
  return {
    version,
    eventVersionId: createAflTradeContentAddress('event-version', {
      promotionId,
      eventId: record.transactionId,
      version,
      supersedesVersionId: predecessor?.eventVersionId ?? null,
      record,
    }),
  };
}
function plannedTradeAsset(promotionId: string, eventVersionId: string, transferId: string) {
  return createAflTradeContentAddress('event-asset-version', {
    promotionId,
    eventVersionId,
    transferId,
  });
}

export class PostgresAflTradeExternalCanonicalPromotionRepository {
  /** `nested` marks a repository bound to an outer transaction, which must not retry its work. */
  constructor(
    private readonly client: AflOutcomeSqlClient,
    private readonly options: { nested?: boolean } = {}
  ) {}

  /** Retries a 40001 try-lock loss only when this repository owns the transaction. */
  private ownTransaction<T>(work: (transaction: AflOutcomeSqlTransaction) => Promise<T>) {
    const run = () => this.client.transaction(work);
    return this.options.nested ? run() : retryAflOutcomeSerializationFailure(run);
  }

  async prepareReviewedPickLineagePromotion(input: {
    registrationId: string;
    candidateId: string;
    environment: 'test_fixture' | 'non_production';
  }) {
    return this.client.transaction((transaction) =>
      bindRegisteredLineageForPromotion(transaction, input)
    );
  }

  async prepareReviewedLineageCorrectionGraph(input: {
    registrationId: string;
    candidateId: string;
    environment: 'test_fixture' | 'non_production';
  }) {
    return this.client.transaction(async (transaction) => {
      const binding = await bindRegisteredLineageForPromotion(transaction, input);
      const records = binding.content.facts.map(({ custody, ...fact }) => ({
        schemaVersion: 'afl-trade-reviewed-pick-lineage/v1',
        candidateId: binding.content.candidateId,
        ...fact,
        movements: custody.map(({ ordinal: _ordinal, ...movement }) => movement),
      }));
      return {
        ...buildReviewedLineageCorrectionGraph(records),
        registrationId: binding.content.registrationId,
        bindingId: binding.bindingId,
        reviewAuthorityAuthenticated: true,
        sourceAuthorityAuthenticated: true,
      };
    });
  }

  async prepareReviewedOrdinaryCorrection(input: {
    scopeCandidateId: string;
    environment: 'test_fixture' | 'non_production';
  }) {
    return this.client.transaction((transaction) =>
      prepareReviewedOrdinaryCorrection(transaction, input)
    );
  }

  async prepareReviewedRookieCorrection(input: { parentCandidateId: string; environment: string }) {
    return this.client.transaction((transaction) =>
      prepareReviewedRookieCorrection(transaction, input)
    );
  }

  async prepareReviewedSpecialCorrection(input: {
    parentCandidateId: string;
    completionId: string;
    entitlementIds: readonly string[];
    environment: 'test_fixture' | 'non_production';
  }) {
    return this.client.transaction((transaction) =>
      prepareReviewedSpecialCorrection(transaction, input)
    );
  }

  async registerReviewedPickLineage(input: { registration: unknown; approvalDecisionId: string }) {
    return registerReviewedPickLineage(this.client, input);
  }

  async readReviewedPickLineage(registrationId: string) {
    return readReviewedPickLineage(this.client, registrationId);
  }

  /** Inspect exact retained lineage dependencies without changing candidate issues or approving facts. */
  async previewReviewedPickLineage(input: {
    candidateId: string;
    environment: 'test_fixture' | 'non_production' | 'production';
    records: readonly unknown[];
  }) {
    return previewReviewedPickLineage(this.client, input);
  }

  /** Persists a reviewed award only; this does not admit its custody trades or exercise. */
  async registerSpecialEntitlementAward(input: { award: unknown; approvalDecisionId: string }) {
    const award = specialEntitlementAwardSchema.parse(input.award);
    const decisionId = z.string().min(1).parse(input.approvalDecisionId);
    return this.client.transaction(async (transaction) => {
      const result = await transaction.query<{ award_json: unknown; idempotent_replay: boolean }>(
        `SELECT award_json,idempotent_replay FROM register_outcome_special_entitlement_award($1::jsonb,$2)`,
        [canonicalizeAflTradeJson(award), decisionId]
      );
      const row = result.rows[0];
      if (!row)
        throw new TypeError('Special-entitlement award registration returned no retained record.');
      const retained = specialEntitlementAwardSchema.parse(row.award_json);
      if (canonicalizeAflTradeJson(retained) !== canonicalizeAflTradeJson(award)) {
        throw new TypeError(
          'Special-entitlement award readback does not match the reviewed record.'
        );
      }
      return {
        award: retained,
        idempotentReplay: row.idempotent_replay,
        custodyPromoted: false as const,
        exerciseRegistered: false as const,
      };
    });
  }

  /** Separate retrospective facts; registration never enables historical valuation. */
  async registerSpecialEntitlementLifecycle(input: {
    record: unknown;
    approvalDecisionId: string;
  }) {
    const record = specialEntitlementLifecycleSchema.parse(input.record);
    const decisionId = z.string().min(1).parse(input.approvalDecisionId);
    return this.ownTransaction(async (transaction) => {
      const result = await transaction.query<{ record_json: unknown; idempotent_replay: boolean }>(
        'SELECT * FROM register_outcome_special_entitlement_lifecycle($1::jsonb,$2)',
        [canonicalizeAflTradeJson(record), decisionId]
      );
      const row = result.rows[0];
      if (!row) throw new TypeError('Lifecycle registration returned no retained record.');
      const retained = specialEntitlementLifecycleSchema.parse(row.record_json);
      if (canonicalizeAflTradeJson(retained) !== canonicalizeAflTradeJson(record)) {
        throw new TypeError('Lifecycle readback differs from the reviewed record.');
      }
      return {
        record: retained,
        idempotentReplay: row.idempotent_replay,
        historicalFeatureEligible: false as const,
      };
    });
  }

  /** Reads an exact predecessor; a legacy snapshot is historical binding, not approval. */
  async loadSpecialEntitlementRevision(entitlementId: string) {
    const id = z.string().min(1).parse(entitlementId);
    const result = await this.client.query<{ revision_json: unknown }>(
      `SELECT COALESCE((SELECT revision_json FROM outcome_special_entitlement_revision
       WHERE entitlement_id=$1 ORDER BY revision DESC LIMIT 1),outcome_special_entitlement_initial_revision($1)) AS revision_json`,
      [id]
    );
    return specialEntitlementRevisionSchema.parse(result.rows[0]?.revision_json);
  }

  async registerSpecialEntitlementRevision(input: {
    revision: unknown;
    approvalDecisionId: string;
  }) {
    const revision = specialEntitlementRevisionSchema.parse(input.revision);
    const decisionId = z.string().min(1).parse(input.approvalDecisionId);
    return this.ownTransaction(async (transaction) => {
      const result = await transaction.query<{
        retained_revision: unknown;
        idempotent_replay: boolean;
      }>('SELECT * FROM register_outcome_special_entitlement_revision($1::jsonb,$2)', [
        canonicalizeAflTradeJson(revision),
        decisionId,
      ]);
      const row = result.rows[0];
      const retained = specialEntitlementRevisionSchema.parse(row?.retained_revision);
      if (!row || canonicalizeAflTradeJson(retained) !== canonicalizeAflTradeJson(revision))
        throw new TypeError('Retained revision differs from the exact reviewed correction.');
      return {
        revision: retained,
        idempotentReplay: row.idempotent_replay,
        historicalFeatureEligible: false as const,
      };
    });
  }

  /** Read-only deterministic bindings for a reviewed promotion; concurrent changes invalidate them. */
  async previewSpecialEntitlementCustody(
    input: PromoteAflTradeExternalCandidateInput,
    entitlementId: string
  ) {
    const parsed = promotionInputSchema.parse(input);
    return this.client.transaction(async (transaction) => {
      const candidate = await loadCandidate(transaction, parsed.candidateId);
      const approval = await loadApproval(
        transaction,
        parsed.candidateId,
        parsed.approvalDecisionId
      );
      authenticateAflTradeExternalCanonicalPromotionProposal({
        candidate,
        proposal: approval.proposal,
      });
      const request = createAflTradeExternalCanonicalPromotionRequest({
        candidateId: candidate.candidateId,
        proposalId: approval.proposal.proposalId,
        approvalDecisionId: parsed.approvalDecisionId,
      });
      const planned = new Map<
        string,
        { eventVersionId: string; seasonYear: number; occurredOn: string | null }
      >();
      for (const source of candidate.content.transactions) {
        const coverage = approval.proposal.content.transactionDateCoverage.find(
          (item) => item.transactionId === source.transactionId
        );
        if (!coverage)
          throw new TypeError('Correction preview requires reviewed transaction coverage.');
        const record = reviewedTransactionRecord(source, coverage);
        const version = plannedTradeVersion(
          request.promotionId,
          record,
          await currentEventVersion(transaction, record.transactionId)
        );
        planned.set(record.transactionId, {
          eventVersionId: version.eventVersionId,
          seasonYear: record.seasonYear,
          occurredOn: record.occurredOn,
        });
      }
      const custody = candidate.content.transfers.flatMap((record) => {
        if (
          record.asset.kind !== 'special_entitlement' ||
          record.asset.entitlementId !== entitlementId
        )
          return [];
        const event = planned.get(record.transactionId);
        if (!event || !record.fromClubId || !record.toClubId)
          throw new TypeError('Correction preview requires complete custody references.');
        return [
          {
            transferId: record.transferId,
            assetVersionId: plannedTradeAsset(
              request.promotionId,
              event.eventVersionId,
              record.transferId
            ),
            ...event,
            predecessorTransferId: record.asset.predecessorTransferId,
            fromClubId: record.fromClubId,
            toClubId: record.toClubId,
          },
        ];
      });
      return { custody, promotionEligible: false as const };
    });
  }

  /** Retire and replace an incorrectly identified right with its reviewed canonical promotion. */
  async replaceSpecialEntitlementIdentity(input: {
    replacement: unknown;
    approvalDecisionId: string;
    replacementRevisionApprovalDecisionId?: string;
    promotion?: PromoteAflTradeExternalCandidateInput;
  }) {
    const replacement = specialEntitlementIdentityReplacementSchema.parse(input.replacement);
    const awardOnly = replacement.content.replacementRevision.content.revision === 1;
    if (
      awardOnly &&
      (input.promotion !== undefined || input.replacementRevisionApprovalDecisionId !== undefined)
    )
      throw new TypeError(
        'Award-only replacement uses its award and relationship approvals without a promotion.'
      );
    if (!awardOnly && (!input.promotion || !input.replacementRevisionApprovalDecisionId))
      throw new TypeError(
        'Replacement custody requires an atomic promotion and revision approval.'
      );

    return this.client.transaction(async (transaction) => {
      const started = await transaction.query<{ replay: boolean }>(
        'SELECT begin_outcome_special_identity_replacement($1::jsonb,$2) AS replay',
        [canonicalizeAflTradeJson(replacement), z.string().min(1).parse(input.approvalDecisionId)]
      );
      if (awardOnly)
        return {
          replacement,
          promotion: null,
          revisions: [],
          historicalFeatureEligible: false as const,
          idempotentReplay: started.rows[0]?.replay === true,
        };
      const bound = new PostgresAflTradeExternalCanonicalPromotionRepository(
        {
          query: transaction.query.bind(transaction),
          transaction: (work) => work(transaction),
        },
        { nested: true }
      );
      const result = await bound.promoteWithSpecialEntitlementRevisions({
        promotion: input.promotion!,
        revisions: [
          {
            revision: replacement.content.replacementRevision,
            approvalDecisionId: input.replacementRevisionApprovalDecisionId!,
          },
        ],
      });
      return { replacement, ...result, idempotentReplay: started.rows[0]?.replay === true };
    });
  }

  /** Promotion and every affected complete-state correction succeed or roll back together. */
  async promoteWithSpecialEntitlementRevisions(input: {
    promotion: PromoteAflTradeExternalCandidateInput;
    revisions: Array<{ revision: unknown; approvalDecisionId: string }>;
  }) {
    if (!input.revisions.length)
      throw new TypeError('Atomic correction requires reviewed revisions.');
    const revisions = input.revisions.map((item) => ({
      ...item,
      revision: specialEntitlementRevisionSchema.parse(item.revision),
    }));
    const states = new Map(
      revisions.map((item) => [item.revision.content.entitlementId, item.revision.content.state])
    );
    if (states.size !== revisions.length)
      throw new TypeError('Atomic correction cannot repeat a right.');
    return this.client.transaction(async (transaction) => {
      const bound = new PostgresAflTradeExternalCanonicalPromotionRepository(
        {
          query: transaction.query.bind(transaction),
          transaction: (work) => work(transaction),
        },
        { nested: true }
      );
      const promotion = await bound.promoteInternal(input.promotion, states);
      const retained = [];
      for (const item of revisions)
        retained.push(await bound.registerSpecialEntitlementRevision(item));
      return { promotion, revisions: retained, historicalFeatureEligible: false as const };
    });
  }

  async promote(
    input: PromoteAflTradeExternalCandidateInput
  ): Promise<PromotedAflTradeExternalCandidate> {
    return this.promoteInternal(input, new Map());
  }

  private async promoteInternal(
    unparsedInput: PromoteAflTradeExternalCandidateInput,
    correctionStates: ReadonlyMap<
      string,
      z.infer<typeof specialEntitlementRevisionSchema>['content']['state']
    >
  ): Promise<PromotedAflTradeExternalCandidate> {
    let input: z.infer<typeof promotionInputSchema>;
    try {
      input = promotionInputSchema.parse(unparsedInput);
    } catch (error) {
      throw new AflTradeExternalCanonicalPromotionError(
        'INVALID_INPUT',
        error instanceof Error ? error.message : 'Promotion input is invalid.'
      );
    }

    return this.client.transaction(async (transaction) => {
      await transaction.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, [
        `outcome-external-canonical-promotion:${input.candidateId}`,
      ]);
      const candidate = await loadCandidate(transaction, input.candidateId);
      await transaction.query(
        `SELECT singleton_id FROM outcome_gate_ledger_head WHERE singleton_id=1 FOR SHARE`
      );
      const sourceAuthority = await transaction.query<{ current: boolean }>(
        `SELECT outcome_external_candidate_retained_sources_current($1,clock_timestamp()) AS current`,
        [candidate.candidateId]
      );
      if (sourceAuthority.rows[0]?.current !== true) {
        throw new AflTradeExternalCanonicalPromotionError(
          'INVALID_INPUT',
          'Canonical promotion requires current retained source authority, including replay.'
        );
      }
      const approval = await loadApproval(transaction, input.candidateId, input.approvalDecisionId);
      const authenticated = authenticateAflTradeExternalCanonicalPromotionProposal({
        candidate,
        proposal: approval.proposal,
      });
      await requireCurrentLineageDeferralDecision(transaction, candidate);
      await requireCurrentPromotedDrafts(transaction, candidate);
      await requireCurrentPromotedTransactions(transaction, candidate);
      await requireDeferredCustodyRows(transaction, candidate);
      await requireCurrentPromotedCustody(transaction, candidate);
      // What a deferred candidate leaves unwritten: custody of deferred picks, realizations into
      // them, the selections of a draft holding a deferred selection, a draft that is already
      // current canonical with the realizations into it, a transaction that is already current
      // canonical with its transfers and the realizations into them (#869), and custody already
      // canonical with the candidate's facts (#853).
      const scope = aflTradePromotionWriteScope(candidate.content);
      if (
        'draftEventCoverage' in approval.proposal.content &&
        approval.proposal.content.draftEventCoverage.length > 0
      ) {
        const sessionProof = await transaction.query<{ exact: boolean }>(
          'SELECT outcome_external_draft_sessions_exact($1,$2::jsonb) AS exact',
          [candidate.candidateId, canonicalizeAflTradeJson(approval.proposal.content)]
        );
        if (sessionProof.rows[0]?.exact !== true)
          throw new AflTradeExternalCanonicalPromotionError(
            'INVALID_INPUT',
            'Canonical promotion requires exact current draft-session evidence, including replay.'
          );
      }
      // Revalidate award authority before replay as well as before new writes.
      const rights = candidate.content.transfers.filter(
        (record) => record.asset.kind === 'special_entitlement'
      );
      await lockKeys(
        transaction,
        rights.flatMap((record) =>
          record.asset.kind === 'special_entitlement'
            ? [`special-entitlement-custody:${record.asset.entitlementId}`]
            : []
        )
      );
      async function authenticateRightSources(): Promise<void> {
        for (const record of rights) {
          const state =
            record.asset.kind === 'special_entitlement'
              ? correctionStates.get(record.asset.entitlementId)
              : undefined;
          if (state) {
            await transaction.query(
              'SELECT authenticate_outcome_special_corrected_custody_source($1,$2,$3::jsonb,$4)',
              [
                candidate.candidateId,
                record.transferId,
                canonicalizeAflTradeJson(state.award.award),
                state.award.approvalDecisionId,
              ]
            );
          } else {
            await transaction.query('SELECT authenticate_outcome_special_custody_source($1,$2)', [
              candidate.candidateId,
              record.transferId,
            ]);
          }
        }
      }
      await authenticateRightSources();
      // Pick definitions and assets come from what is written; candidate-level checks keep `content`.
      const written = {
        ...candidate.content,
        transactions: scope.transactions,
        transfers: scope.transfers,
        pickCustody: scope.pickCustody,
      };
      const pickSideDeferred = aflTradePickDefinitionsDeferred(authenticated.pickLineageDeferral);
      const { definitions, custodyDefinedPickIds, selectionOnlyPickIds } =
        resolveWrittenPickDefinitions(written, {
          deferred: pickSideDeferred,
          definitionCustody: candidate.content.pickCustody,
        });
      const selectionOnlyPicks = new Set(selectionOnlyPickIds);
      // Under the deferral a pick already defined with different facts, or with facts this candidate
      // would fill without reviewed lineage, is retained: referenced unchanged, listed on the receipt.
      // Decided before the receipt is addressed so a replay derives the same list from the same facts.
      // A selection-only pick is compared as before the selection-only rule (#853), so a promotion
      // finalized earlier re-derives its receipt exactly; retained or not, it is referenced unchanged.
      const retainedPickDefinitionIds = new Set<string>();
      if (pickSideDeferred && definitions.size > 0) {
        const registrationId =
          candidate.content.reviewedCorrection?.registrationId ??
          candidate.content.reviewedScope?.registrationId ??
          (await reviewedLineageRegistrationFor(transaction, candidate.candidateId));
        const pickIds = [...definitions.keys()];
        const stored = await transaction.query<ResolvedPickRow>(
          `SELECT pick_id,draft_season_year,draft_kind::text AS draft_kind,nominal_round,nominal_pick,
                  original_club_id,status::text AS status,enrichment_id,enrichment_version
             FROM outcome_draft_pick_facts($1::text[],NULL)`,
          [pickIds]
        );
        const resolvedByPickId = new Map(stored.rows.map((row) => [row.pick_id, row]));
        for (const definition of definitions.values()) {
          const resolved = resolvedByPickId.get(definition.pickId);
          if (resolved === undefined) continue;
          const disposition = pickDefinitionDisposition({
            plan: planPickEnrichment(resolved, {
              ...definition,
              draftKind: mapDraftKind(definition.draftType).eventKind,
            }),
            deferred: true,
            registrationId,
          });
          if (disposition === 'retain') retainedPickDefinitionIds.add(definition.pickId);
        }
      }
      const retainedPickDefinitions = [...retainedPickDefinitionIds].sort();
      const request = createAflTradeExternalCanonicalPromotionRequest({
        candidateId: candidate.candidateId,
        proposalId: approval.proposal.proposalId,
        approvalDecisionId: input.approvalDecisionId,
        ...(authenticated.pickLineageDeferral === null
          ? {}
          : {
              pickLineageDeferral: {
                ...authenticated.pickLineageDeferral,
                ...(retainedPickDefinitions.length === 0
                  ? {}
                  : {
                      retainedPickDefinitionCount: retainedPickDefinitions.length,
                      retainedPickDefinitionIds: retainedPickDefinitions,
                    }),
                ...(custodyDefinedPickIds.length === 0
                  ? {}
                  : {
                      custodyDefinedPickCount: custodyDefinedPickIds.length,
                      custodyDefinedPickIds,
                    }),
              },
            }),
      });
      const replay = await transaction.query<{
        promotion_id: string;
        candidate_id: string;
        proposal_id: string;
        approval_decision_id: string;
        status: string;
        receipt_json: unknown;
        transaction_count: number | string;
        transfer_count: number | string;
        draft_selection_count: number | string;
        draft_player_asset_count: number | string;
        pick_custody_count: number | string;
        pick_realization_count: number | string;
      }>(
        `SELECT promotion_id,candidate_id,proposal_id,approval_decision_id,status,receipt_json,
                transaction_count,transfer_count,draft_selection_count,draft_player_asset_count,
                pick_custody_count,pick_realization_count
           FROM outcome_external_canonical_promotion
          WHERE candidate_id=$1
          FOR SHARE`,
        [candidate.candidateId]
      );
      if (replay.rows.length > 0) {
        const row = replay.rows[0];
        if (
          replay.rows.length !== 1 ||
          row?.promotion_id !== request.promotionId ||
          row.proposal_id !== approval.proposal.proposalId ||
          row.approval_decision_id !== input.approvalDecisionId ||
          row.status !== 'finalized' ||
          !exactJson(row.receipt_json, request)
        ) {
          throw new AflTradeExternalCanonicalPromotionError(
            'IMMUTABLE_CONFLICT',
            'Candidate is already bound to a different or incomplete promotion.'
          );
        }
        return {
          promotionId: request.promotionId,
          candidateId: candidate.candidateId,
          status: 'finalized',
          idempotentReplay: true,
          transactionCount: Number(row.transaction_count),
          transferCount: Number(row.transfer_count),
          draftSelectionCount: Number(row.draft_selection_count),
          draftPlayerAssetCount: Number(row.draft_player_asset_count),
          pickCustodyCount: Number(row.pick_custody_count),
          pickRealizationCount: Number(row.pick_realization_count),
          pickLineageDeferral: request.content.pickLineageDeferral ?? null,
        };
      }

      // Only before a first write: a written re-sync makes its selection current under the
      // candidate's own player, so a replay above never re-checks it.
      await requireCurrentResyncedSelections(transaction, candidate);
      await requireCurrentRekeyedSelections(transaction, candidate);
      const content = candidate.content;
      const reviewedTransactionDateById = new Map(
        approval.proposal.content.transactionDateCoverage.map((coverage) => [
          coverage.transactionId,
          coverage,
        ])
      );
      const promotedTransactions = scope.transactions.map((record) => {
        const coverage = reviewedTransactionDateById.get(record.transactionId);
        if (coverage === undefined) {
          throw new AflTradeExternalCanonicalPromotionError(
            'CANDIDATE_UNAVAILABLE',
            `Transaction ${record.transactionId} has no reviewed occurrence date.`
          );
        }
        return reviewedTransactionRecord(record, coverage);
      });
      const identityDecisionByPlayer = await requireReferenceRows(
        transaction,
        candidate.candidateId,
        content
      );
      const evidence = await loadEvidenceSources(transaction, candidate.candidateId);
      // A session re-sync (#853) locks the root of the version it supersedes when it writes.
      const draftEventIds = approval.proposal.content.draftEventCoverage
        .filter((coverage) => !isAflTradePromotedSessionResyncCoverage(coverage))
        .map((coverage) =>
          createAflTradeContentAddress('draft-event', {
            competition: content.competition,
            draftYear: coverage.draftYear,
            draftType: coverage.draftType,
          })
        );
      await lockKeys(transaction, [
        ...content.transactions.map(({ transactionId }) => `outcome-event:${transactionId}`),
        ...draftEventIds.map((eventId) => `outcome-event:${eventId}`),
        ...[...definitions.keys()].map((pickId) => `outcome-pick:${pickId}`),
      ]);

      const proposalCanonical = canonicalizeAflTradeJson(approval.proposal.content);
      const proposalJson = canonicalizeAflTradeJson(approval.proposal);
      const receiptCanonical = canonicalizeAflTradeJson(request.content);
      const receiptJson = canonicalizeAflTradeJson(request);
      const draftPlayerAssetCount = authenticated.draftSelectionCount;
      const promotionRecordCount =
        authenticated.transactionCount +
        authenticated.transferCount +
        authenticated.draftSelectionCount +
        draftPlayerAssetCount +
        authenticated.pickCustodyCount +
        authenticated.pickRealizationCount +
        approval.proposal.content.draftEventCoverage.length;

      await transaction.query(
        `INSERT INTO outcome_external_canonical_promotion
          (promotion_id,candidate_id,proposal_id,approval_decision_id,import_run_count,
           environment,competition,anchor_season_year,transaction_count,transfer_count,
           draft_selection_count,draft_player_asset_count,pick_custody_count,
           pick_realization_count,promotion_record_count,promoted_at,status,finalized_at,
           proposal_sha256,proposal_canonical_json,proposal_json,receipt_sha256,
           receipt_canonical_json,receipt_json)
         VALUES ($1,$2,$3,$4,$5,$6::"OutcomeEnvironment",$7,$8,$9,$10,$11,$12,$13,$14,$15,
                 $16,'open',NULL,$17,$18,$19::jsonb,$20,$21,$22::jsonb)`,
        [
          request.promotionId,
          candidate.candidateId,
          approval.proposal.proposalId,
          input.approvalDecisionId,
          evidence.captures.length,
          content.environment,
          content.competition,
          content.anchorSeasonYear,
          authenticated.transactionCount,
          authenticated.transferCount,
          authenticated.draftSelectionCount,
          draftPlayerAssetCount,
          authenticated.pickCustodyCount,
          authenticated.pickRealizationCount,
          promotionRecordCount,
          approval.promotedAt,
          approval.proposal.proposalId.split(':')[1],
          proposalCanonical,
          proposalJson,
          request.promotionId.split(':')[1],
          receiptCanonical,
          receiptJson,
        ]
      );

      const importRunByCapture = new Map<string, string>();
      async function persistCaptureImports(): Promise<void> {
        for (const [index, capture] of evidence.captures.entries()) {
          await transaction.query(
            `INSERT INTO outcome_source_capture_season (capture_id,competition,season_year)
           SELECT $1,$2,$3 WHERE NOT EXISTS (
             SELECT 1 FROM outcome_source_capture_season
             WHERE capture_id=$1 AND competition=$2 AND season_year=$3
           ) ON CONFLICT DO NOTHING`,
            [capture.capture_id, content.competition, Number(capture.anchor_season_year)]
          );
          const importRunId = createAflTradeContentAddress('external-canonical-import', {
            promotionId: request.promotionId,
            captureId: capture.capture_id,
          });
          importRunByCapture.set(capture.capture_id, importRunId);
          await transaction.query(
            `INSERT INTO outcome_import_run
            (import_run_id,capture_id,import_kind,parser_version,started_at,completed_at,status,manifest_json,idempotency_scope)
           VALUES ($1,$2,'external_canonical_promotion','external-promotion/v1',$3,$3,
                   'approved'::"OutcomeRecordStatus",$4::jsonb,$5)`,
            [
              importRunId,
              capture.capture_id,
              approval.promotedAt,
              receiptCanonical,
              request.promotionId,
            ]
          );
          await transaction.query(
            `INSERT INTO outcome_external_canonical_promotion_import_run
            (promotion_id,ordinal,import_run_id,capture_id) VALUES ($1,$2,$3,$4)`,
            [request.promotionId, index + 1, importRunId, capture.capture_id]
          );
        }
      }
      await persistCaptureImports();

      const sourceRows: SourceRow[] = [];
      const sourceRowByKey = new Map<string, SourceRow>();
      const runOrdinals = new Map<string, number>();
      const sourceRow = async (inputRow: {
        key: string;
        recordKind: string;
        sourceRecordId: string;
        seasonYear: number;
        evidenceIds: readonly string[];
        record: unknown;
      }): Promise<SourceRow> => {
        const existing = sourceRowByKey.get(inputRow.key);
        if (existing) return existing;
        const candidates = sortedUnique(inputRow.evidenceIds)
          .map((evidenceId) => evidence.byEvidenceId.get(evidenceId))
          .filter((value): value is EvidenceSource => value !== undefined);
        if (candidates.length !== inputRow.evidenceIds.length) {
          throw new AflTradeExternalCanonicalPromotionError(
            'CANDIDATE_UNAVAILABLE',
            `Promotion record ${inputRow.sourceRecordId} references missing source evidence.`
          );
        }
        const primary =
          candidates.find(({ season_years }) =>
            season_years.map(Number).includes(inputRow.seasonYear)
          ) ?? null;
        if (!primary) {
          throw new AflTradeExternalCanonicalPromotionError(
            'CANDIDATE_UNAVAILABLE',
            `Promotion record ${inputRow.sourceRecordId} has no same-season contributing capture.`
          );
        }
        const importRunId = importRunByCapture.get(primary.capture_id);
        if (!importRunId) throw new TypeError('Promotion import run is missing.');
        const sourceOrdinal = (runOrdinals.get(importRunId) ?? 0) + 1;
        runOrdinals.set(importRunId, sourceOrdinal);
        const importRowId = createAflTradeContentAddress('external-canonical-row', {
          promotionId: request.promotionId,
          recordKind: inputRow.recordKind,
          sourceRecordId: inputRow.sourceRecordId,
        });
        const row: SourceRow = {
          importRowId,
          importRunId,
          captureId: primary.capture_id,
          seasonYear: inputRow.seasonYear,
          sourceOrdinal,
          recordKind: inputRow.recordKind,
          sourceRecordId: inputRow.sourceRecordId,
          recordSha256: sha256AflTradeCanonicalJson(inputRow.record),
          evidenceIds: sortedUnique(inputRow.evidenceIds),
          record: inputRow.record,
        };
        await transaction.query(
          `INSERT INTO outcome_import_row
            (import_row_id,import_run_id,source_locator,source_ordinal,record_kind,row_sha256,
             parse_status,raw_payload,recorded_at)
           VALUES ($1,$2,$3,$4,$5,$6,'approved'::"OutcomeRecordStatus",$7::jsonb,$8)`,
          [
            row.importRowId,
            row.importRunId,
            `external-promotion:${inputRow.recordKind}:${inputRow.sourceRecordId}`,
            row.sourceOrdinal,
            row.recordKind,
            row.recordSha256,
            canonicalizeAflTradeJson(inputRow.record),
            approval.promotedAt,
          ]
        );
        sourceRows.push(row);
        sourceRowByKey.set(inputRow.key, row);
        return row;
      };

      async function persistPickDefinitions(): Promise<void> {
        for (const definition of definitions.values()) {
          const kind = mapDraftKind(definition.draftType);
          if (retainedPickDefinitionIds.has(definition.pickId)) {
            // Retained under the deferral: the existing canonical pick is referenced unchanged.
            const existing = await transaction.query(
              `SELECT pick_id FROM outcome_draft_pick WHERE pick_id=$1 FOR SHARE`,
              [definition.pickId]
            );
            if (existing.rows.length !== 1) {
              throw new AflTradeExternalCanonicalPromotionError(
                'IMMUTABLE_CONFLICT',
                `Pick ${definition.pickId} retained under the deferral is no longer a canonical pick.`
              );
            }
            continue;
          }
          await transaction.query(
            `INSERT INTO outcome_draft_pick
            (pick_id,draft_season_year,draft_kind,nominal_round,nominal_pick,original_club_id,status)
           VALUES ($1,$2,$3::"OutcomeEventKind",$4,$5,$6,'approved'::"OutcomeRecordStatus")
           ON CONFLICT (pick_id) DO NOTHING`,
            [
              definition.pickId,
              definition.draftYear,
              kind.eventKind,
              definition.nominalRound,
              definition.nominalPick,
              definition.originalClubId,
            ]
          );
          await transaction.query(
            `SELECT pick_id FROM outcome_draft_pick WHERE pick_id=$1 FOR SHARE`,
            [definition.pickId]
          );
          const stored = await transaction.query<ResolvedPickRow>(
            `SELECT pick_id,draft_season_year,draft_kind::text AS draft_kind,nominal_round,nominal_pick,
                    original_club_id,status::text AS status,enrichment_id,enrichment_version
               FROM outcome_draft_pick_facts(ARRAY[$1]::text[],NULL)`,
            [definition.pickId]
          );
          const resolved = stored.rows[0];
          const plan =
            resolved === undefined
              ? null
              : planPickEnrichment(
                  resolved,
                  { ...definition, draftKind: kind.eventKind },
                  // A pick only selections define asserts no facts: it references the stored pick.
                  { assertsFacts: !selectionOnlyPicks.has(definition.pickId) }
                );
          if (plan === null || plan.kind === 'conflict') {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              `Pick ${definition.pickId} already has different canonical facts.`
            );
          }
          if (plan.kind === 'enrich') {
            // Filling empty facts on a stored pick needs the reviewed lineage that supports them.
            const registrationId =
              content.reviewedCorrection?.registrationId ??
              content.reviewedScope?.registrationId ??
              (await reviewedLineageRegistrationFor(transaction, candidate.candidateId));
            if (!registrationId) {
              throw new AflTradeExternalCanonicalPromotionError(
                'IMMUTABLE_CONFLICT',
                `Pick ${definition.pickId} already has different canonical facts; enrichment requires reviewed pick lineage.`
              );
            }
            await persistPickEnrichment(transaction, {
              pickId: definition.pickId,
              version: (resolved?.enrichment_version ?? 0) + 1,
              supersedesEnrichmentId: resolved?.enrichment_id ?? null,
              facts: plan.facts,
              promotionId: request.promotionId,
              approvalDecisionId: input.approvalDecisionId,
              registrationId,
              source: {
                candidateId: candidate.candidateId,
                transferIds: content.transfers
                  .filter(
                    (transfer) =>
                      transfer.asset.kind === 'pick_entitlement' &&
                      transfer.asset.pickId === definition.pickId
                  )
                  .map((transfer) => transfer.transferId)
                  .sort(),
                custodyIds: content.pickCustody
                  .filter((custody) => custody.pickId === definition.pickId)
                  .map((custody) => custody.custodyId)
                  .sort(),
              },
            });
          }
        }
      }
      await persistPickDefinitions();

      const promotionRecords: PromotionRecord[] = [];
      const eventVersionByTransaction = new Map<string, string>();
      async function persistTransactionEvents(): Promise<void> {
        for (const record of promotedTransactions) {
          const row = await sourceRow({
            key: `transaction:${record.transactionId}`,
            recordKind: 'external_transaction',
            sourceRecordId: record.transactionId,
            seasonYear: record.seasonYear,
            evidenceIds: record.evidenceIds,
            record,
          });
          await ensureEventRoot(transaction, {
            eventId: record.transactionId,
            competition: content.competition,
            seasonYear: record.seasonYear,
            stableKey: `external-transaction:${record.providerEventId}`,
          });
          const predecessor = await currentEventVersion(transaction, record.transactionId);
          if (predecessor && predecessor.recordedAt > approval.promotedAt) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              'Promotion cannot backdate an event correction.'
            );
          }
          const { version, eventVersionId } = plannedTradeVersion(
            request.promotionId,
            record,
            predecessor
          );
          const kind = transactionKind(record);
          await transaction.query(
            `INSERT INTO outcome_event_version
            (event_version_id,event_id,version,kind,acquisition_mechanism,event_date,
             official_name,status,source_import_row_id,supersedes_version_id,recorded_at,date_precision)
           VALUES ($1,$2,$3,$4::"OutcomeEventKind",$5::"OutcomeAcquisitionMechanism",$6,$7,
                   'approved'::"OutcomeRecordStatus",$8,$9,$10,$11::jsonb)`,
            [
              eventVersionId,
              record.transactionId,
              version,
              kind.eventKind,
              kind.mechanism,
              record.occurredOn,
              record.title,
              row.importRowId,
              predecessor?.eventVersionId ?? null,
              approval.promotedAt,
              // A reviewed trade-period window is stored as the event's precision, like a draft
              // session window; a year-only trade keeps NULL precision.
              record.datePrecision === undefined ? null : JSON.stringify(record.datePrecision),
            ]
          );
          for (const [ordinal, clubId] of [...record.parties].sort().entries()) {
            await transaction.query(
              `INSERT INTO outcome_event_party
              (event_version_id,club_id,source_import_row_id,role,ordinal)
             VALUES ($1,$2,$3,'party',$4)`,
              [eventVersionId, clubId, row.importRowId, ordinal + 1]
            );
          }
          eventVersionByTransaction.set(record.transactionId, eventVersionId);
          promotionRecords.push({
            recordKind: 'transaction',
            sourceRecordId: record.transactionId,
            canonicalRecordId: eventVersionId,
            sourceRow: row,
          });
        }
      }
      await persistTransactionEvents();

      const assetByTransfer = new Map<string, string>();
      // A transfer of an already-promoted transaction is written as nothing (#869).
      const pendingTransfers = [...scope.transfers];
      const orderedTransfers: typeof pendingTransfers = [];
      const pendingIds = new Set(pendingTransfers.map((record) => record.transferId));
      while (pendingTransfers.length) {
        const index = pendingTransfers.findIndex(
          (record) =>
            record.asset.kind !== 'special_entitlement' ||
            record.asset.predecessorTransferId === null ||
            !pendingIds.has(record.asset.predecessorTransferId)
        );
        if (index < 0) throw new TypeError('Special-entitlement custody contains a cycle.');
        const record = pendingTransfers.splice(index, 1)[0]!;
        pendingIds.delete(record.transferId);
        orderedTransfers.push(record);
      }
      type PromotedAsset = Exclude<
        (typeof content.transfers)[number]['asset'],
        { kind: 'special_pick' }
      >;
      function transferAssetKind(asset: PromotedAsset, seasonYear: number) {
        return asset.kind === 'special_entitlement'
          ? 'list_right'
          : asset.kind === 'player'
            ? 'player'
            : asset.draftYear > seasonYear
              ? 'future_pick'
              : 'current_pick';
      }
      function transferDescription(asset: PromotedAsset) {
        return asset.kind === 'special_entitlement'
          ? asset.sourceAsset.kind === 'special_pick'
            ? asset.sourceAsset.sourceLabel
            : (asset.sourceAsset.recordedLabel ?? 'Special draft entitlement')
          : asset.kind === 'player'
            ? asset.recordedName
            : (asset.recordedLabel ??
              `${asset.draftYear} ${asset.draftType} pick ${asset.nominalPick ?? `round ${asset.nominalRound ?? '?'}`}`);
      }
      async function persistTransferAssets(): Promise<void> {
        const promotedTransactionById = new Map(
          promotedTransactions.map((transaction) => [transaction.transactionId, transaction])
        );
        for (const record of orderedTransfers) {
          const sourceTransaction = promotedTransactionById.get(record.transactionId);
          const eventVersionId = eventVersionByTransaction.get(record.transactionId);
          if (!sourceTransaction || !eventVersionId || !record.fromClubId || !record.toClubId) {
            throw new AflTradeExternalCanonicalPromotionError(
              'CANDIDATE_UNAVAILABLE',
              `Transfer ${record.transferId} is incomplete.`
            );
          }
          const row = await sourceRow({
            key: `transfer:${record.transferId}`,
            recordKind: 'external_transfer',
            sourceRecordId: record.transferId,
            seasonYear: sourceTransaction.seasonYear,
            evidenceIds: record.evidenceIds,
            record,
          });
          const assetVersionId = plannedTradeAsset(
            request.promotionId,
            eventVersionId,
            record.transferId
          );
          if (record.asset.kind === 'special_pick') {
            throw new TypeError(
              'Unresolved special entitlement cannot be persisted as an ordinary pick.'
            );
          }
          const player = record.asset.kind === 'player' ? record.asset.playerId : null;
          const identityDecision = player ? identityDecisionByPlayer.get(player) : null;
          const pick = record.asset.kind === 'pick_entitlement' ? record.asset.pickId : null;
          const assetKind = transferAssetKind(record.asset, sourceTransaction.seasonYear);
          const rawDescription = transferDescription(record.asset);
          await transaction.query(
            `INSERT INTO outcome_event_asset
            (asset_version_id,event_version_id,asset_key,kind,player_id,player_identity_id,
             external_identity_decision_id,pick_id,from_club_id,to_club_id,source_import_row_id,
             raw_description,status,special_entitlement_id)
           VALUES ($1,$2,$3,$4::"OutcomeAssetKind",$5,NULL,$6,$7,$8,$9,$10,$11,
                   'approved'::"OutcomeRecordStatus",$12)`,
            [
              assetVersionId,
              eventVersionId,
              record.transferId,
              assetKind,
              player,
              identityDecision,
              pick,
              record.fromClubId,
              record.toClubId,
              row.importRowId,
              rawDescription,
              record.asset.kind === 'special_entitlement' ? record.asset.entitlementId : null,
            ]
          );
          if (
            record.asset.kind === 'special_entitlement' &&
            !correctionStates.has(record.asset.entitlementId)
          ) {
            await transaction.query(
              `INSERT INTO outcome_special_entitlement_custody
            (transfer_id,entitlement_id,asset_version_id,predecessor_transfer_id)
            VALUES ($1,$2,$3,$4)`,
              [
                record.transferId,
                record.asset.entitlementId,
                assetVersionId,
                record.asset.predecessorTransferId,
              ]
            );
          }
          assetByTransfer.set(record.transferId, assetVersionId);
          promotionRecords.push({
            recordKind: 'transfer',
            sourceRecordId: record.transferId,
            canonicalRecordId: assetVersionId,
            sourceRow: row,
          });
        }
      }
      await persistTransferAssets();

      const canonicalSelectionBySource = new Map<string, string>();
      type DraftCoverage = (typeof approval.proposal.content.draftEventCoverage)[number];
      type DraftWriteCoverage = Exclude<DraftCoverage, AflTradePromotedSessionResyncCoverage>;
      type DraftSelection = (typeof content.draftSelections)[number];
      // Coverage that writes a draft night, and session re-syncs that re-promote changed slots (#853).
      const draftWriteCoverage = approval.proposal.content.draftEventCoverage.filter(
        (coverage): coverage is DraftWriteCoverage =>
          !isAflTradePromotedSessionResyncCoverage(coverage)
      );
      const resyncCoverage = approval.proposal.content.draftEventCoverage.filter(
        isAflTradePromotedSessionResyncCoverage
      );
      function draftCoverageEvidence(
        selections: readonly DraftSelection[],
        coverage: DraftCoverage
      ): string[] {
        return sortedUnique([
          ...selections.flatMap(({ evidenceIds }) => evidenceIds),
          ...('evidenceIds' in coverage ? coverage.evidenceIds : []),
        ]);
      }
      async function persistSelectingClubs(
        selections: readonly DraftSelection[],
        eventVersionId: string
      ): Promise<void> {
        const selectingClubs = sortedUnique(
          selections.flatMap(({ clubId }) => (clubId ? [clubId] : []))
        );
        for (const [ordinal, clubId] of selectingClubs.entries()) {
          const selection = selections.find((value) => value.clubId === clubId);
          if (!selection) throw new TypeError('Draft party source selection is missing.');
          const row = await sourceRow({
            key: `selection:${selection.selectionId}`,
            recordKind: 'external_draft_selection',
            sourceRecordId: selection.selectionId,
            seasonYear: selection.draftYear,
            evidenceIds: selection.evidenceIds,
            record: selection,
          });
          await transaction.query(
            `INSERT INTO outcome_event_party
            (event_version_id,club_id,source_import_row_id,role,ordinal)
           VALUES ($1,$2,$3,'selecting_club',$4)`,
            [eventVersionId, clubId, row.importRowId, ordinal + 1]
          );
        }
      }
      /**
       * `pickId` overrides the candidate's: a session re-sync keeps the pick id of the selection it
       * re-versions (#853, migration 0279) unless the slot is re-keyed (migration 0284).
       */
      async function persistSelectedPlayer(
        selection: DraftSelection,
        eventVersionId: string,
        pickId: string | null = selection.pickId
      ): Promise<void> {
        if (!selection.playerId || !selection.clubId) {
          throw new AflTradeExternalCanonicalPromotionError(
            'CANDIDATE_UNAVAILABLE',
            `Selection ${selection.selectionId} has incomplete identities.`
          );
        }
        const row = await sourceRow({
          key: `selection:${selection.selectionId}`,
          recordKind: 'external_draft_selection',
          sourceRecordId: selection.selectionId,
          seasonYear: selection.draftYear,
          evidenceIds: selection.evidenceIds,
          record: selection,
        });
        const identityDecision = identityDecisionByPlayer.get(selection.playerId);
        if (!identityDecision) throw new TypeError('Selection identity decision is missing.');
        const canonicalSelectionId = createAflTradeContentAddress('draft-selection', {
          promotionId: request.promotionId,
          eventVersionId,
          sourceSelectionId: selection.selectionId,
        });
        await transaction.query(
          `INSERT INTO outcome_draft_selection
          (selection_id,event_version_id,selection_number,pick_id,player_id,player_identity_id,
           external_identity_decision_id,club_id,source_import_row_id,status)
         VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,$8,'approved'::"OutcomeRecordStatus")`,
          [
            canonicalSelectionId,
            eventVersionId,
            selection.selectionNumber,
            pickId,
            selection.playerId,
            identityDecision,
            selection.clubId,
            row.importRowId,
          ]
        );
        const playerAssetVersionId = createAflTradeContentAddress('event-asset-version', {
          promotionId: request.promotionId,
          eventVersionId,
          sourceSelectionId: selection.selectionId,
          kind: 'selected_player',
        });
        await transaction.query(
          `INSERT INTO outcome_event_asset
          (asset_version_id,event_version_id,asset_key,kind,player_id,player_identity_id,
           external_identity_decision_id,pick_id,from_club_id,to_club_id,source_import_row_id,
           raw_description,status)
         VALUES ($1,$2,$3,'player'::"OutcomeAssetKind",$4,NULL,$5,NULL,NULL,$6,$7,$8,
                 'approved'::"OutcomeRecordStatus")`,
          [
            playerAssetVersionId,
            eventVersionId,
            `selected-player:${selection.selectionId}`,
            selection.playerId,
            identityDecision,
            selection.clubId,
            row.importRowId,
            `Selected with pick ${selection.selectionNumber}`,
          ]
        );
        canonicalSelectionBySource.set(selection.selectionId, canonicalSelectionId);
        promotionRecords.push(
          {
            recordKind: 'draft_selection',
            sourceRecordId: selection.selectionId,
            canonicalRecordId: canonicalSelectionId,
            sourceRow: row,
          },
          {
            recordKind: 'draft_player_asset',
            sourceRecordId: selection.selectionId,
            canonicalRecordId: playerAssetVersionId,
            sourceRow: row,
          }
        );
      }
      async function persistDraftEventsAndSelections(): Promise<void> {
        for (const coverage of draftWriteCoverage) {
          const selections = content.draftSelections
            .filter(
              ({ draftYear, draftType, selectionId }) =>
                draftYear === coverage.draftYear &&
                draftType === coverage.draftType &&
                coverage.selectionIds.includes(selectionId)
            )
            .sort((left, right) => left.selectionNumber - right.selectionNumber);
          const evidenceIds = draftCoverageEvidence(selections, coverage);
          const coverageId = createAflTradeContentAddress('draft-event-coverage', coverage);
          const eventRow = await sourceRow({
            key: `draft-event:${coverageId}`,
            recordKind: 'external_draft_event',
            sourceRecordId: coverageId,
            seasonYear: coverage.draftYear,
            evidenceIds,
            record: coverage,
          });
          const eventId = createAflTradeContentAddress('draft-event', {
            competition: content.competition,
            draftYear: coverage.draftYear,
            draftType: coverage.draftType,
            ...('sessionOrdinal' in coverage ? { sessionOrdinal: coverage.sessionOrdinal } : {}),
          });
          await ensureEventRoot(transaction, {
            eventId,
            competition: content.competition,
            seasonYear: coverage.draftYear,
            stableKey: `external-draft:${content.competition}:${coverage.draftYear}:${coverage.draftType}${'sessionOrdinal' in coverage ? `:session:${coverage.sessionOrdinal}` : ''}`,
          });
          const predecessor = await currentEventVersion(transaction, eventId);
          if (predecessor && predecessor.recordedAt > approval.promotedAt) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              'Promotion cannot backdate a draft-event correction.'
            );
          }
          if (predecessor) {
            // A new version replaces the whole session, so it must keep every recorded selection
            // slot (#721). Reviewed corrections may change who holds a slot, but never drop one.
            // Only a session re-sync (#853, below) may carry fewer slots, and only additively.
            const proposed = new Set(selections.map(({ selectionNumber }) => selectionNumber));
            const recorded = await transaction.query<{ selection_number: number }>(
              `SELECT selection_number FROM outcome_draft_selection WHERE event_version_id=$1`,
              [predecessor.eventVersionId]
            );
            const dropped = recorded.rows.filter((row) => !proposed.has(row.selection_number));
            if (dropped.length > 0) {
              throw new AflTradeExternalCanonicalPromotionError(
                'IMMUTABLE_CONFLICT',
                `Draft event ${eventId} correction would drop ${dropped.length} recorded selection(s).`
              );
            }
          }
          const version = (predecessor?.version ?? 0) + 1;
          const eventVersionId = createAflTradeContentAddress('event-version', {
            promotionId: request.promotionId,
            eventId,
            version,
            supersedesVersionId: predecessor?.eventVersionId ?? null,
            coverage,
          });
          const draftKind = mapDraftKind(coverage.draftType);
          await transaction.query(
            `INSERT INTO outcome_event_version
            (event_version_id,event_id,version,kind,acquisition_mechanism,event_date,
             official_name,status,source_import_row_id,supersedes_version_id,recorded_at,date_precision)
           VALUES ($1,$2,$3,$4::"OutcomeEventKind",$5::"OutcomeAcquisitionMechanism",$6,$7,
                   'approved'::"OutcomeRecordStatus",$8,$9,$10,$11::jsonb)`,
            [
              eventVersionId,
              eventId,
              version,
              draftKind.eventKind,
              draftKind.mechanism,
              coverage.eventDate,
              coverage.officialName,
              eventRow.importRowId,
              predecessor?.eventVersionId ?? null,
              approval.promotedAt,
              'datePrecision' in coverage && coverage.datePrecision
                ? JSON.stringify(coverage.datePrecision)
                : null,
            ]
          );
          await persistSelectingClubs(selections, eventVersionId);
          for (const selection of selections)
            await persistSelectedPlayer(selection, eventVersionId);
          promotionRecords.push({
            recordKind: 'draft_event',
            sourceRecordId: coverageId,
            canonicalRecordId: eventVersionId,
            sourceRow: eventRow,
          });
        }
      }
      await persistDraftEventsAndSelections();

      /**
       * Re-promotes the slots whose draftee an identity repair re-targeted, or whose number-only
       * promoted pick the candidate names (re-keyed, migration 0284) (#853): one later version of
       * the session root each sits on, superseding exactly the version the reviewer approved,
       * repeating its date, precision and official name, and carrying only the changed slots with
       * the player's current identity decision. Additive under migration 0256, so every other
       * draftee's selection, asset and the spells that start at them stay current. A re-keyed slot's
       * own asset is re-versioned (same player), so a spell starting at it must be re-registered.
       */
      async function persistPromotedSessionResyncs(): Promise<void> {
        const resyncedById = new Map(
          scope.resyncedSelections.map((selection) => [selection.selectionId, selection])
        );
        for (const coverage of resyncCoverage) {
          const selections = coverage.selectionIds
            .map((selectionId) => {
              const selection = resyncedById.get(selectionId);
              if (!selection) throw new TypeError('Re-synced selection is missing.');
              return selection;
            })
            .sort((left, right) => left.selectionNumber - right.selectionNumber);
          const stored = await transaction.query<{
            event_id: string;
            stable_key: string;
            status: string;
            kind: string;
            mechanism: string;
            event_date: string | null;
            official_name: string;
            date_precision: unknown;
            competition: string;
            season_year: number;
          }>(
            `SELECT version.event_id,root.stable_key,version.status::text AS status,
                    version.kind::text AS kind,
                    version.acquisition_mechanism::text AS mechanism,
                    version.event_date::text AS event_date,version.official_name,
                    version.date_precision,root.competition,root.season_year
               FROM outcome_event_version version
               JOIN outcome_event root ON root.event_id=version.event_id
              WHERE version.event_version_id=$1`,
            [coverage.supersedesVersionId]
          );
          const superseded = stored.rows[0];
          if (!superseded) {
            throw new AflTradeExternalCanonicalPromotionError(
              'CANDIDATE_UNAVAILABLE',
              `Draft session version ${coverage.supersedesVersionId} does not exist.`
            );
          }
          const eventId = superseded.event_id;
          // Only a session-keyed root: a re-sync version's draft asset is arrival evidence only
          // there (outcome_external_promoted_session_resync_version, migration 0278), and a
          // session-less draft root is no arrival evidence at all.
          if (!/^external-draft:.*:session:\d+$/.test(superseded.stable_key)) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              `Draft event ${eventId} is not a session-keyed root; a re-sync re-promotes only a session.`
            );
          }
          await lockKeys(transaction, [`outcome-event:${eventId}`]);
          const current = await currentEventVersion(transaction, eventId);
          const draftKind = mapDraftKind(coverage.draftType);
          if (
            current?.eventVersionId !== coverage.supersedesVersionId ||
            !resyncVersionAsApproved(superseded, coverage, content.competition)
          ) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              `Draft session ${eventId} is no longer the current version, or the metadata, the re-sync was approved against.`
            );
          }
          if (current.recordedAt > approval.promotedAt) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              'Promotion cannot backdate a draft-session re-sync.'
            );
          }
          const rekeyedIds = scope.deferral.rekeyedSelectionIds;
          const placed = await loadPlacedResyncRows(
            transaction,
            content.competition,
            coverage.selectionIds,
            selections.flatMap(({ selectionId, pickId }) =>
              rekeyedIds.has(selectionId) ? [pickId] : []
            )
          );
          const writtenPickBySelection = new Map(
            selections.map((selection) => [
              selection.selectionId,
              aflTradeResyncWrittenPickId(selection, placed, {
                eventId,
                resynced: scope.deferral.resyncedSelectionIds.has(selection.selectionId),
                rekeyed: rekeyedIds.has(selection.selectionId),
              }),
            ])
          );
          const carriedNumbers = selections.map(({ selectionNumber }) => selectionNumber);
          const carriedPlayers = selections.flatMap(({ playerId }) => (playerId ? [playerId] : []));
          const otherSlots = await currentOtherDraftSlots(
            transaction,
            eventId,
            carriedNumbers,
            carriedPlayers
          );
          const coverageId = createAflTradeContentAddress('draft-event-coverage', coverage);
          const eventRow = await sourceRow({
            key: `draft-event:${coverageId}`,
            recordKind: 'external_draft_event',
            sourceRecordId: coverageId,
            seasonYear: coverage.draftYear,
            evidenceIds: draftCoverageEvidence(selections, coverage),
            record: coverage,
          });
          const version = current.version + 1;
          const eventVersionId = createAflTradeContentAddress('event-version', {
            promotionId: request.promotionId,
            eventId,
            version,
            supersedesVersionId: current.eventVersionId,
            coverage,
          });
          await transaction.query(
            `INSERT INTO outcome_event_version
            (event_version_id,event_id,version,kind,acquisition_mechanism,event_date,
             official_name,status,source_import_row_id,supersedes_version_id,recorded_at,date_precision)
           VALUES ($1,$2,$3,$4::"OutcomeEventKind",$5::"OutcomeAcquisitionMechanism",$6,$7,
                   'approved'::"OutcomeRecordStatus",$8,$9,$10,$11::jsonb)`,
            [
              eventVersionId,
              eventId,
              version,
              draftKind.eventKind,
              draftKind.mechanism,
              coverage.eventDate,
              coverage.officialName,
              eventRow.importRowId,
              current.eventVersionId,
              approval.promotedAt,
              coverage.datePrecision ? JSON.stringify(coverage.datePrecision) : null,
            ]
          );
          await persistSelectingClubs(selections, eventVersionId);
          for (const selection of selections) {
            await persistSelectedPlayer(
              selection,
              eventVersionId,
              writtenPickBySelection.get(selection.selectionId) ?? null
            );
          }
          await requireOtherDraftSlotsCurrent(
            transaction,
            eventId,
            carriedNumbers,
            carriedPlayers,
            otherSlots
          );
          promotionRecords.push({
            recordKind: 'draft_event',
            sourceRecordId: coverageId,
            canonicalRecordId: eventVersionId,
            sourceRow: eventRow,
          });
        }
      }
      await persistPromotedSessionResyncs();

      async function persistPickCustody(): Promise<void> {
        for (const record of scope.pickCustody) {
          const date = pickCustodyDateColumns(record.observedAt);
          if (!record.currentClubId) {
            throw new AflTradeExternalCanonicalPromotionError(
              'CANDIDATE_UNAVAILABLE',
              `Custody ${record.custodyId} has no observed current club.`
            );
          }
          const row = await sourceRow({
            key: `custody:${record.custodyId}`,
            recordKind: 'external_pick_custody',
            sourceRecordId: record.custodyId,
            seasonYear: pickCustodyObservationYear(record.observedAt),
            evidenceIds: record.evidenceIds,
            record,
          });
          const kind = mapDraftKind(record.draftType);
          await transaction.query(
            `INSERT INTO outcome_pick_custody_observation
            (custody_observation_id,pick_id,observed_at,draft_season_year,draft_kind,
             recorded_round,recorded_pick,original_club_id,current_club_id,source_import_row_id,
             status,evidence_json,recorded_at,observed_date,predecessor_custody_id)
           VALUES ($1,$2,$3,$4,$5::"OutcomeEventKind",$6,$7,$8,$9,$10,
                   'approved'::"OutcomeRecordStatus",$11::jsonb,$12,$13::jsonb,$14)
           ON CONFLICT (custody_observation_id) DO NOTHING`,
            [
              record.custodyId,
              record.pickId,
              date.observedAt,
              record.draftYear,
              kind.eventKind,
              record.roundNumber,
              record.recordedPickNumber,
              record.originalClubId,
              record.currentClubId,
              row.importRowId,
              canonicalizeAflTradeJson({ evidenceIds: record.evidenceIds }),
              approval.promotedAt,
              date.observedDate === null ? null : canonicalizeAflTradeJson(date.observedDate),
              record.predecessorCustodyId ?? null,
            ]
          );
          const exactCustody = await transaction.query(
            `SELECT custody_observation_id FROM outcome_pick_custody_observation
            WHERE custody_observation_id=$1 AND pick_id=$2 AND observed_at IS NOT DISTINCT FROM $3
              AND draft_season_year=$4 AND draft_kind=$5::"OutcomeEventKind"
              AND recorded_round IS NOT DISTINCT FROM $6
              AND recorded_pick IS NOT DISTINCT FROM $7
              AND original_club_id IS NOT DISTINCT FROM $8 AND current_club_id=$9
              AND source_import_row_id=$10 AND status='approved'::"OutcomeRecordStatus"
              AND evidence_json=$11::jsonb AND recorded_at=$12
              AND observed_date IS NOT DISTINCT FROM $13::jsonb
              AND predecessor_custody_id IS NOT DISTINCT FROM $14
            FOR SHARE`,
            [
              record.custodyId,
              record.pickId,
              date.observedAt,
              record.draftYear,
              kind.eventKind,
              record.roundNumber,
              record.recordedPickNumber,
              record.originalClubId,
              record.currentClubId,
              row.importRowId,
              canonicalizeAflTradeJson({ evidenceIds: record.evidenceIds }),
              approval.promotedAt,
              date.observedDate === null ? null : canonicalizeAflTradeJson(date.observedDate),
              record.predecessorCustodyId ?? null,
            ]
          );
          if (exactCustody.rows.length !== 1) {
            throw new AflTradeExternalCanonicalPromotionError(
              'IMMUTABLE_CONFLICT',
              `Pick custody ${record.custodyId} already has different canonical facts.`
            );
          }
          promotionRecords.push({
            recordKind: 'pick_custody',
            sourceRecordId: record.custodyId,
            canonicalRecordId: record.custodyId,
            sourceRow: row,
          });
        }
      }
      await persistPickCustody();

      async function persistPickRealizations(): Promise<void> {
        for (const record of scope.pickLineage) {
          const transferAssetVersionId = assetByTransfer.get(record.transferId);
          const draftSelectionId =
            record.selectionId === null ? null : canonicalSelectionBySource.get(record.selectionId);
          const selection = content.draftSelections.find(
            ({ selectionId }) => selectionId === record.selectionId
          );
          if (
            !transferAssetVersionId ||
            (!record.terminalOutcome && (!draftSelectionId || !selection))
          ) {
            throw new AflTradeExternalCanonicalPromotionError(
              'CANDIDATE_UNAVAILABLE',
              `Pick realization ${record.lineageId} has incomplete canonical endpoints.`
            );
          }
          const transfer = content.transfers.find(
            (value) => value.transferId === record.transferId
          )!;
          const event = content.transactions.find(
            (value) => value.transactionId === transfer.transactionId
          )!;
          const outcome = record.terminalOutcome;
          const outcomeYear =
            outcome && outcome.kind !== 'incorporated_into_later_package'
              ? outcome.draftYear
              : event.seasonYear;
          const row = await sourceRow({
            key: `realization:${record.lineageId}`,
            recordKind: 'external_pick_realization',
            sourceRecordId: record.lineageId,
            seasonYear: selection?.draftYear ?? outcomeYear,
            evidenceIds: record.evidenceIds,
            record,
          });
          const realizationId = createAflTradeContentAddress('pick-realization', {
            promotionId: request.promotionId,
            sourceLineageId: record.lineageId,
            transferAssetVersionId,
            draftSelectionId,
            ...(outcome ? { terminalOutcome: outcome } : {}),
          });
          await transaction.query(
            `INSERT INTO outcome_pick_realization
            (realization_id,pick_id,transfer_asset_version_id,draft_selection_id,
             source_import_row_id,relation_kind,status,evidence_json,recorded_at,terminal_outcome)
           VALUES ($1,$2,$3,$4,$5,$8,'approved'::"OutcomeRecordStatus",$6::jsonb,$7,$9::jsonb)`,
            [
              realizationId,
              record.pickId,
              transferAssetVersionId,
              draftSelectionId,
              row.importRowId,
              canonicalizeAflTradeJson({ evidenceIds: record.evidenceIds }),
              approval.promotedAt,
              outcome?.kind ?? 'exercised_as',
              outcome ? canonicalizeAflTradeJson(outcome) : null,
            ]
          );
          promotionRecords.push({
            recordKind: 'pick_realization',
            sourceRecordId: record.lineageId,
            canonicalRecordId: realizationId,
            sourceRow: row,
          });
        }
      }
      await persistPickRealizations();

      const partitionGroups = new Map<string, SourceRow[]>();
      sourceRows.forEach((row) => {
        const key = `${row.importRunId}|${row.seasonYear}`;
        const values = partitionGroups.get(key) ?? [];
        values.push(row);
        partitionGroups.set(key, values);
      });
      async function persistSourcePartitions(): Promise<void> {
        for (const [key, rows] of partitionGroups) {
          rows.sort((left, right) => left.sourceOrdinal - right.sourceOrdinal);
          const [importRunId, seasonYearText] = key.split('|');
          const seasonYear = Number(seasonYearText);
          const rowIds = rows.map(({ importRowId }) => importRowId);
          const partitionId = createAflTradeContentAddress('external-canonical-partition', {
            promotionId: request.promotionId,
            importRunId,
            competition: content.competition,
            seasonYear,
            rowIds,
          });
          const partition = {
            schemaVersion: 'afl-trade-external-canonical-partition/v1',
            promotionId: request.promotionId,
            rowIds,
          };
          await transaction.query(
            `INSERT INTO outcome_import_partition
            (import_partition_id,import_run_id,partition_key,partition_kind,competition,
             season_year,row_count,rows_sha256,partition_json)
           VALUES ($1,$2,$3,'external_canonical_promotion',$4,$5,$6,$7,$8::jsonb)`,
            [
              partitionId,
              importRunId,
              `external-canonical:${request.promotionId}:${seasonYear}`,
              content.competition,
              seasonYear,
              rows.length,
              sha256AflTradeCanonicalJson(rowIds),
              canonicalizeAflTradeJson(partition),
            ]
          );
          for (const [ordinal, row] of rows.entries()) {
            await transaction.query(
              `INSERT INTO outcome_import_partition_row
              (import_partition_id,import_row_id,import_run_id,ordinal)
             VALUES ($1,$2,$3,$4)`,
              [partitionId, row.importRowId, importRunId, ordinal]
            );
          }
        }
      }
      await persistSourcePartitions();

      promotionRecords.sort(
        (left, right) =>
          left.recordKind.localeCompare(right.recordKind) ||
          left.sourceRecordId.localeCompare(right.sourceRecordId)
      );
      async function persistPromotionRecordIndex(): Promise<void> {
        for (const [index, record] of promotionRecords.entries()) {
          const recordCanonical = canonicalizeAflTradeJson(record.sourceRow.record);
          await transaction.query(
            `INSERT INTO outcome_external_canonical_promotion_record
            (promotion_id,ordinal,record_kind,source_record_id,canonical_record_id,
             source_import_row_id,record_sha256,record_canonical_json,evidence_ids,record_json)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)`,
            [
              request.promotionId,
              index + 1,
              record.recordKind,
              record.sourceRecordId,
              record.canonicalRecordId,
              record.sourceRow.importRowId,
              record.sourceRow.recordSha256,
              recordCanonical,
              canonicalizeAflTradeJson(record.sourceRow.evidenceIds),
              recordCanonical,
            ]
          );
        }
      }
      await persistPromotionRecordIndex();

      const finalized = await transaction.query(
        `UPDATE outcome_external_canonical_promotion
            SET status='finalized',finalized_at=promoted_at
          WHERE promotion_id=$1 AND status='open' AND finalized_at IS NULL`,
        [request.promotionId]
      );
      if (finalized.rowCount !== 1) {
        throw new AflTradeExternalCanonicalPromotionError(
          'IMMUTABLE_CONFLICT',
          'Promotion could not be finalized exactly once.'
        );
      }
      return {
        promotionId: request.promotionId,
        candidateId: candidate.candidateId,
        status: 'finalized',
        idempotentReplay: false,
        transactionCount: authenticated.transactionCount,
        transferCount: authenticated.transferCount,
        draftSelectionCount: authenticated.draftSelectionCount,
        draftPlayerAssetCount,
        pickCustodyCount: authenticated.pickCustodyCount,
        pickRealizationCount: authenticated.pickRealizationCount,
        pickLineageDeferral: request.content.pickLineageDeferral ?? null,
      };
    });
  }
}
