import { verifySessionAcquisitionCurrentness } from '../testUtils/sessionAcquisitionCurrentness';
import { createAflTradeCanonicalJsonArtifactRef } from '@/server/aflTradeIntelligence/artifacts/artifactReference';
import { canonicalizeAflTradeJson } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  createAflTradeAcquisitionSpellRegistrationRule,
  createAflTradeAcquisitionSpellRegistration,
} from '@/server/aflTradeIntelligence/outcomes/acquisitionSpellRegistrationContracts';
import { PostgresAflTradeAcquisitionSpellRegistrationRepository } from '@/server/aflTradeIntelligence/outcomes/postgresAcquisitionSpellRegistrationRepository';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import type { AflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';
import { createAflTradeExternalReconciliationCandidate } from '@/server/aflTradeIntelligence/source/externalReconciliationCandidateContracts';
import { createAflTradeExternalCanonicalPromotionProposal } from '@/server/aflTradeIntelligence/source/externalCanonicalPromotionContracts';
import { createAflTradeExternalCanonicalPromotionReviewDecision } from '@/server/aflTradeIntelligence/source/externalCanonicalPromotionReviewContracts';
import { PostgresAflTradeExternalReconciliationRepository } from '@/server/aflTradeIntelligence/source/postgresExternalReconciliationRepository';
import { PostgresAflTradeExternalCanonicalPromotionReviewRepository } from '@/server/aflTradeIntelligence/source/postgresExternalCanonicalPromotionReviewRepository';
import { PostgresAflTradeExternalCanonicalPromotionRepository } from '@/server/aflTradeIntelligence/source/postgresExternalCanonicalPromotionRepository';
import { Pool } from 'pg';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { createSyntheticAcquisitionPlayerPromotion } from '../testUtils/acquisitionPlayerPromotionFixture';
import { runOutcomesPrismaTestCommand } from './outcomesPrismaTestCli';
import { createOutcomesWorkspaceDatabase } from './outcomesWorkspaceDatabase';
const url = process.env.AFL_OUTCOMES_TEST_DATABASE_URL;
if (!url) throw new Error('Disposable PostgreSQL required.');
const schema = `draft_sessions_${process.pid}_${Date.now()}`;
const admin = new Pool({ connectionString: url });
const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
beforeAll(async () => {
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const scoped = new URL(url);
  scoped.searchParams.set('schema', schema);
  runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scoped.toString() });
}, 120_000);
afterAll(async () => {
  await pool.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
});
it('promotes two evidenced sessions of one draft with separate exact dates and stable replay', async () => {
  const promoted = await createSyntheticAcquisitionPlayerPromotion(pool, { draftSessions: true });
  expect(promoted.draftAssets.map((asset) => asset.event_date)).toEqual([
    '2024-11-20',
    '2024-11-21',
  ]);
  expect(new Set(promoted.draftAssets.map((asset) => asset.event_id)).size).toBe(2);
  const at = async () =>
    (
      await pool.query<{ at: Date }>("SELECT date_trunc('milliseconds',clock_timestamp()) AS at")
    ).rows[0]!.at.toISOString();
  const evidenceAt = await at();
  const document = { syntheticDraftContinuity: true };
  const reference = createAflTradeCanonicalJsonArtifactRef(document, evidenceAt);
  promoted.retainedArtifacts.set(reference.artifactId, {
    reference,
    bytes: new TextEncoder().encode(canonicalizeAflTradeJson(document)),
  });
  await pool.query(
    `INSERT INTO outcome_artifact_custody
    (artifact_id,content_sha256,storage_uri,media_type,byte_length,artifact_class,environment,created_at,verified_at,custody_json)
    VALUES($1,$2,$3,$4,$5,'derived_private','test_fixture',$6,$6,'{}')`,
    [
      reference.artifactId,
      reference.contentSha256,
      reference.storageUri,
      reference.mediaType,
      reference.byteLength,
      evidenceAt,
    ]
  );
  const approve = async (type: string, id: string, proposal: unknown) => {
    const decisionId = `synthetic-review:${id}`;
    await pool.query(
      `INSERT INTO outcome_review_decision
      (decision_id,subject_type,subject_id,decision,rationale,evidence_json,decided_by,decided_at)
      VALUES($1,$2,$3,'approved','Synthetic exact review',$4::jsonb,'synthetic-reviewer',$5)`,
      [decisionId, type, id, canonicalizeAflTradeJson(proposal), await at()]
    );
    return decisionId;
  };
  const scope = { environment: 'test_fixture' as const, competition: 'AFLM' as const };
  const repository = new PostgresAflTradeAcquisitionSpellRegistrationRepository(
    createPgAflOutcomeSqlClient(pool),
    {
      read: async (ref) => {
        const retained = promoted.retainedArtifacts.get(ref.artifactId);
        if (!retained) throw new Error('Missing synthetic retained bytes.');
        return retained.bytes;
      },
    }
  );
  const rule = createAflTradeAcquisitionSpellRegistrationRule({
    ...scope,
    ruleVersion: 'synthetic-draft-sessions-v1',
    evidence: [reference],
    createdAt: await at(),
  });
  await repository.registerReviewedRule(
    rule,
    await approve('acquisition_spell_rule', rule.ruleId, rule),
    scope
  );
  for (const draft of promoted.draftEntries) {
    const spell = createAflTradeAcquisitionSpellRegistration({
      ...scope,
      playerId: draft.player_id,
      clubId: 'club-western-bulldogs',
      entry: draft.entry,
      departure: null,
      ruleId: rule.ruleId,
      version: 1,
      supersedesSpellVersionId: null,
      observedThrough: '2025-09-27',
      continuityEvidence: [reference],
      createdAt: await at(),
    });
    await repository.registerReviewedSpell(
      spell,
      await approve('acquisition_spell_registration', spell.spellVersionId, spell),
      scope
    );
    expect((await repository.loadCurrentExact(spell.spellVersionId, scope)).content).toMatchObject({
      entry: { eventDate: draft.event_date },
    });
  }
  const exact = async (content: unknown) =>
    (
      await pool.query<{ valid: boolean }>(
        'SELECT outcome_external_draft_sessions_exact($1,$2::jsonb) AS valid',
        [promoted.candidate.candidateId, JSON.stringify(content)]
      )
    ).rows[0]!.valid;
  expect(await exact(promoted.proposal.content)).toBe(true);
  expect(await exact({ ...promoted.proposal.content, proposedAt: undefined })).toBe(false);
  for (const mutate of [
    (sessions: Array<Record<string, unknown>>) => {
      sessions[1]!.eventDate = '2024-11-22';
    },
    (sessions: Array<Record<string, unknown>>) => {
      sessions[1]!.selectionIds = sessions[0]!.selectionIds;
    },
    (sessions: Array<Record<string, unknown>>) => {
      sessions[1]!.evidenceIds = sessions[0]!.evidenceIds;
    },
    (sessions: Array<Record<string, unknown>>) => {
      sessions.pop();
    },
  ]) {
    const forged = JSON.parse(JSON.stringify(promoted.proposal.content));
    mutate(forged.draftEventCoverage);
    expect(await exact(forged)).toBe(false);
  }
  // A newly reviewed reconciliation appends versions without changing either session root.
  const sql = createPgAflOutcomeSqlClient(pool);
  const correctedCandidate = createAflTradeExternalReconciliationCandidate({
    ...promoted.candidate.content,
    reconciledAt: await at(),
  });
  await new PostgresAflTradeExternalReconciliationRepository(sql).persistCandidate({
    candidate: correctedCandidate,
    identityResolutions: promoted.identityResolutions,
  });
  const correctedProposal = createAflTradeExternalCanonicalPromotionProposal({
    ...promoted.proposal.content,
    candidateId: correctedCandidate.candidateId,
    candidateSha256: correctedCandidate.candidateId.split(':')[1]!,
    proposedAt: await at(),
  });
  const authority = (
    await pool.query<{ authority_evidence_id: string; decided_by: string }>(
      `SELECT authority_evidence_id,decided_by FROM outcome_external_canonical_promotion_review_decision
     JOIN outcome_review_decision USING(decision_id) WHERE decision_id=$1`,
      [promoted.approvalDecisionId]
    )
  ).rows[0]!;
  const correctionDecision = createAflTradeExternalCanonicalPromotionReviewDecision({
    candidateId: correctedCandidate.candidateId,
    proposalId: correctedProposal.proposalId,
    proposalSha256: correctedProposal.proposalId.split(':')[1]!,
    proposal: correctedProposal,
    revision: 1,
    supersedesDecisionId: null,
    decision: 'approved',
    rationale: 'Synthetic reviewed reconciliation revision retains exact sessions',
    authorityEvidenceId: authority.authority_evidence_id,
    decidedBy: authority.decided_by,
    decidedAt: await at(),
  });
  await new PostgresAflTradeExternalCanonicalPromotionReviewRepository(sql).persistDecision({
    candidate: correctedCandidate,
    proposal: correctedProposal,
    decision: correctionDecision,
  });
  const promotions = new PostgresAflTradeExternalCanonicalPromotionRepository(sql);
  // Fault injection changes SQL-bound values after public review. Real database guards must
  // reject the materialized drift and roll back every row before a clean retry can succeed.
  for (const fault of ['event_date', 'selection_number'] as const) {
    let injected = false;
    const faultySql: AflOutcomeSqlClient = {
      query: sql.query.bind(sql),
      transaction: (work) =>
        sql.transaction((transaction) =>
          work({
            async query(statement, parameters) {
              const changed = [...(parameters ?? [])];
              if (
                fault === 'event_date' &&
                statement.includes('INSERT INTO outcome_event_version') &&
                changed[3] === 'national_draft'
              ) {
                changed[5] = '2024-11-22';
                injected = true;
              }
              if (
                fault === 'selection_number' &&
                statement.includes('INSERT INTO outcome_draft_selection')
              ) {
                changed[2] = Number(changed[2]) + 100;
                injected = true;
              }
              return transaction.query(statement, changed);
            },
          })
        ),
    };
    await expect(
      new PostgresAflTradeExternalCanonicalPromotionRepository(faultySql).promote({
        candidateId: correctedCandidate.candidateId,
        approvalDecisionId: correctionDecision.decisionId,
      })
    ).rejects.toThrow(/Draft session/);
    expect(injected).toBe(true);
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM outcome_external_canonical_promotion WHERE candidate_id=$1',
          [correctedCandidate.candidateId]
        )
      ).rows[0]!.count
    ).toBe(0);
    for (const original of promoted.draftAssets) {
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS count FROM outcome_event_version WHERE event_id=$1',
            [original.event_id]
          )
        ).rows[0]!.count
      ).toBe(1);
    }
  }
  const correctionReceipt = await promotions.promote({
    candidateId: correctedCandidate.candidateId,
    approvalDecisionId: correctionDecision.decisionId,
  });
  expect(correctionReceipt.idempotentReplay).toBe(false);
  for (const original of promoted.draftAssets) {
    const versions = (
      await pool.query<{
        event_version_id: string;
        version: number;
        supersedes_version_id: string | null;
      }>(
        'SELECT event_version_id,version,supersedes_version_id FROM outcome_event_version WHERE event_id=$1 ORDER BY version',
        [original.event_id]
      )
    ).rows;
    expect(versions).toHaveLength(2);
    expect(versions[0]!.event_version_id).toBe(original.event_version_id);
    expect(versions[1]!.version).toBe(2);
    expect(versions[1]!.supersedes_version_id).toBe(original.event_version_id);
  }
  expect(
    (
      await promotions.promote({
        candidateId: correctedCandidate.candidateId,
        approvalDecisionId: correctionDecision.decisionId,
      })
    ).idempotentReplay
  ).toBe(true);
  expect(
    (
      await promotions.promote({
        candidateId: promoted.candidate.candidateId,
        approvalDecisionId: promoted.approvalDecisionId,
      })
    ).idempotentReplay
  ).toBe(true);
});

it.each(['direct', 'combined', 'mixed'] as const)(
  'promotes v5 session proof with year-only trades through review, finalization and replay (combined=%s)',
  async (profile) => {
    const combined = profile !== 'direct';
    const scopedName = `${schema}_v5_${profile}`;
    const databaseUrl = await createOutcomesWorkspaceDatabase();
    const scopedUrl = new URL(databaseUrl);
    scopedUrl.searchParams.set('schema', scopedName);
    const isolated = new Pool({
      connectionString: databaseUrl,
      options: `-c search_path=${scopedName}`,
    });
    try {
      runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scopedUrl.toString() });
      const promoted = await createSyntheticAcquisitionPlayerPromotion(isolated, {
        draftSessions: !combined,
        combinedDraftSessions: combined,
        sessionProposalV5: true,
        mixedDraftSessionProofs: profile === 'mixed',
        partialTransactionDates: true,
      });
      expect(promoted.proposal.content.schemaVersion).toBe(
        'afl-trade-external-canonical-promotion-proposal/v5'
      );
      expect(promoted.draftAssets).toHaveLength(profile === 'mixed' ? 3 : 2);
      if (profile === 'mixed')
        expect(
          new Set(
            promoted.proposal.content.draftEventCoverage.map((coverage) =>
              'proofKind' in coverage ? coverage.proofKind : null
            )
          )
        ).toEqual(new Set(['direct_session_claim', 'combined_session_facts']));
      expect(
        promoted.proposal.content.transactionDateCoverage.every((date) => date.occurredOn === null)
      ).toBe(true);
      const trade = await isolated.query(
        `SELECT event.event_date,root.season_year FROM outcome_event_version event JOIN outcome_event root USING(event_id) WHERE event.event_version_id=$1`,
        [promoted.entry.eventVersionId]
      );
      expect(trade.rows).toEqual([{ event_date: null, season_year: 2024 }]);
      expect(() => promoted.entry.eventDate).toThrow('no exact-day');

      const replay = await new PostgresAflTradeExternalCanonicalPromotionRepository(
        createPgAflOutcomeSqlClient(isolated)
      ).promote({
        candidateId: promoted.candidate.candidateId,
        approvalDecisionId: promoted.approvalDecisionId,
      });
      expect(replay.promotionId).toBe(promoted.entry.promotionId);
      expect(
        (
          await isolated.query(
            'SELECT status FROM outcome_external_canonical_promotion WHERE promotion_id=$1',
            [replay.promotionId]
          )
        ).rows[0].status
      ).toBe('finalized');
      await verifySessionAcquisitionCurrentness(isolated, promoted);
    } finally {
      await isolated.end();
    }
  },
  120_000
);

it('refuses a reviewed promotion whose draft session drops recorded selections', async () => {
  const scopedName = `${schema}_subset_supersession`;
  const databaseUrl = await createOutcomesWorkspaceDatabase();
  const scopedUrl = new URL(databaseUrl);
  scopedUrl.searchParams.set('schema', scopedName);
  const isolated = new Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${scopedName}`,
  });
  try {
    runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scopedUrl.toString() });
    const promoted = await createSyntheticAcquisitionPlayerPromotion(isolated, {
      draftSessions: true,
    });
    const sql = createPgAflOutcomeSqlClient(isolated);
    const at = async () =>
      (
        await isolated.query<{ at: Date }>(
          "SELECT date_trunc('milliseconds',clock_timestamp()) AS at"
        )
      ).rows[0]!.at.toISOString();
    // The current session version records a selection that the next reviewed candidate omits,
    // as when a trade-scoped subset is promoted over a complete retained draft.
    const recorded = promoted.draftAssets[0]!;
    await isolated.query(
      `INSERT INTO outcome_draft_selection
        (selection_id,event_version_id,selection_number,pick_id,player_id,player_identity_id,
         external_identity_decision_id,club_id,source_import_row_id,status)
       SELECT 'draft-selection:recorded-outside-candidate',event_version_id,selection_number+50,
              NULL,player_id,player_identity_id,external_identity_decision_id,club_id,
              source_import_row_id,status
         FROM outcome_draft_selection WHERE event_version_id=$1 LIMIT 1`,
      [recorded.event_version_id]
    );
    const subsetCandidate = createAflTradeExternalReconciliationCandidate({
      ...promoted.candidate.content,
      reconciledAt: await at(),
    });
    await new PostgresAflTradeExternalReconciliationRepository(sql).persistCandidate({
      candidate: subsetCandidate,
      identityResolutions: promoted.identityResolutions,
    });
    const subsetProposal = createAflTradeExternalCanonicalPromotionProposal({
      ...promoted.proposal.content,
      candidateId: subsetCandidate.candidateId,
      candidateSha256: subsetCandidate.candidateId.split(':')[1]!,
      proposedAt: await at(),
    });
    const authority = (
      await isolated.query<{ authority_evidence_id: string; decided_by: string }>(
        `SELECT authority_evidence_id,decided_by FROM outcome_external_canonical_promotion_review_decision
       JOIN outcome_review_decision USING(decision_id) WHERE decision_id=$1`,
        [promoted.approvalDecisionId]
      )
    ).rows[0]!;
    const decision = createAflTradeExternalCanonicalPromotionReviewDecision({
      candidateId: subsetCandidate.candidateId,
      proposalId: subsetProposal.proposalId,
      proposalSha256: subsetProposal.proposalId.split(':')[1]!,
      proposal: subsetProposal,
      revision: 1,
      supersedesDecisionId: null,
      decision: 'approved',
      rationale: 'Synthetic reviewed candidate omitting a recorded selection',
      authorityEvidenceId: authority.authority_evidence_id,
      decidedBy: authority.decided_by,
      decidedAt: await at(),
    });
    await new PostgresAflTradeExternalCanonicalPromotionReviewRepository(sql).persistDecision({
      candidate: subsetCandidate,
      proposal: subsetProposal,
      decision,
    });
    const versionCount = async () =>
      (await isolated.query('SELECT count(*)::int AS count FROM outcome_event_version')).rows[0]!
        .count;
    const before = await versionCount();
    await expect(
      new PostgresAflTradeExternalCanonicalPromotionRepository(sql).promote({
        candidateId: subsetCandidate.candidateId,
        approvalDecisionId: decision.decisionId,
      })
    ).rejects.toMatchObject({ code: 'IMMUTABLE_CONFLICT' });
    expect(await versionCount()).toBe(before);
    expect(
      (
        await isolated.query(
          'SELECT count(*)::int AS count FROM outcome_external_canonical_promotion WHERE candidate_id=$1',
          [subsetCandidate.candidateId]
        )
      ).rows[0]!.count
    ).toBe(0);
    expect(
      (
        await isolated.query(
          'SELECT count(*)::int AS count FROM outcome_event_version WHERE supersedes_version_id=$1',
          [recorded.event_version_id]
        )
      ).rows[0]!.count
    ).toBe(0);
  } finally {
    await isolated.end();
  }
}, 120_000);

it('refuses an ordinary draft write that drops other draftees even when it would be additive', async () => {
  const scopedName = `${schema}_subset_additive`;
  const databaseUrl = await createOutcomesWorkspaceDatabase();
  const scopedUrl = new URL(databaseUrl);
  scopedUrl.searchParams.set('schema', scopedName);
  const isolated = new Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${scopedName}`,
  });
  try {
    runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scopedUrl.toString() });
    const promoted = await createSyntheticAcquisitionPlayerPromotion(isolated, {
      draftSessions: true,
    });
    const sql = createPgAflOutcomeSqlClient(isolated);
    const at = async () =>
      (
        await isolated.query<{ at: Date }>(
          "SELECT date_trunc('milliseconds',clock_timestamp()) AS at"
        )
      ).rows[0]!.at.toISOString();
    // The current session version records three more draftees the next reviewed candidate omits.
    // A version carrying one slot of four would be additive under migration 0256 and retire none of
    // them, but an ordinary draft write must still carry every recorded slot (#721): only a session
    // re-sync (#853) may carry fewer. The rows are written with the insert guards off, citing the
    // promoted draftee's identity decision, since only their slots matter here.
    const recorded = promoted.draftAssets[0]!;
    const client = await isolated.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      for (const offset of [50, 51, 52]) {
        await client.query(
          `INSERT INTO outcome_player(player_id,display_name,status) VALUES($1,$1,'approved')`,
          [`synthetic-outside-player-${offset}`]
        );
        await client.query(
          `INSERT INTO outcome_draft_selection
            (selection_id,event_version_id,selection_number,pick_id,player_id,player_identity_id,
             external_identity_decision_id,club_id,source_import_row_id,status)
           SELECT 'draft-selection:recorded-outside-candidate-'||$2::text,event_version_id,
                  selection_number+$2::int,NULL,$3,player_identity_id,external_identity_decision_id,
                  club_id,source_import_row_id,status
             FROM outcome_draft_selection WHERE event_version_id=$1 LIMIT 1`,
          [recorded.event_version_id, offset, `synthetic-outside-player-${offset}`]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const subsetCandidate = createAflTradeExternalReconciliationCandidate({
      ...promoted.candidate.content,
      reconciledAt: await at(),
    });
    await new PostgresAflTradeExternalReconciliationRepository(sql).persistCandidate({
      candidate: subsetCandidate,
      identityResolutions: promoted.identityResolutions,
    });
    const subsetProposal = createAflTradeExternalCanonicalPromotionProposal({
      ...promoted.proposal.content,
      candidateId: subsetCandidate.candidateId,
      candidateSha256: subsetCandidate.candidateId.split(':')[1]!,
      proposedAt: await at(),
    });
    const authority = (
      await isolated.query<{ authority_evidence_id: string; decided_by: string }>(
        `SELECT authority_evidence_id,decided_by FROM outcome_external_canonical_promotion_review_decision
       JOIN outcome_review_decision USING(decision_id) WHERE decision_id=$1`,
        [promoted.approvalDecisionId]
      )
    ).rows[0]!;
    const decision = createAflTradeExternalCanonicalPromotionReviewDecision({
      candidateId: subsetCandidate.candidateId,
      proposalId: subsetProposal.proposalId,
      proposalSha256: subsetProposal.proposalId.split(':')[1]!,
      proposal: subsetProposal,
      revision: 1,
      supersedesDecisionId: null,
      decision: 'approved',
      rationale: 'Synthetic reviewed candidate omitting a recorded selection',
      authorityEvidenceId: authority.authority_evidence_id,
      decidedBy: authority.decided_by,
      decidedAt: await at(),
    });
    await new PostgresAflTradeExternalCanonicalPromotionReviewRepository(sql).persistDecision({
      candidate: subsetCandidate,
      proposal: subsetProposal,
      decision,
    });
    const versionCount = async () =>
      (await isolated.query('SELECT count(*)::int AS count FROM outcome_event_version')).rows[0]!
        .count;
    const before = await versionCount();
    await expect(
      new PostgresAflTradeExternalCanonicalPromotionRepository(sql).promote({
        candidateId: subsetCandidate.candidateId,
        approvalDecisionId: decision.decisionId,
      })
    ).rejects.toMatchObject({ code: 'IMMUTABLE_CONFLICT' });
    expect(await versionCount()).toBe(before);
    expect(
      (
        await isolated.query(
          'SELECT count(*)::int AS count FROM outcome_external_canonical_promotion WHERE candidate_id=$1',
          [subsetCandidate.candidateId]
        )
      ).rows[0]!.count
    ).toBe(0);
    expect(
      (
        await isolated.query(
          'SELECT count(*)::int AS count FROM outcome_event_version WHERE supersedes_version_id=$1',
          [recorded.event_version_id]
        )
      ).rows[0]!.count
    ).toBe(0);
  } finally {
    await isolated.end();
  }
}, 120_000);
