#!/usr/bin/env node
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import * as readline from 'readline';

import { findFixtureMatch, shouldStoreMatchStats, type FixtureMatch } from './fixtureIngest';
import { normalizePlayerRow, toProcessedStats, type PlayerRow } from './normalizePlayerRow';
import {
  completePlayerStatRows,
  computeCanonicalRowChecksum,
  resolveFootywireClub,
} from './statsIngest';

// Initialize Firebase Admin lazily so importing helpers never requires credentials.
function getDb() {
  if (getApps().length === 0) {
    const serviceAccountBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_JSON_BASE64;

    if (!serviceAccountBase64) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64 environment variable is required');
    }

    const serviceAccountJson = Buffer.from(serviceAccountBase64, 'base64').toString('utf-8');
    const serviceAccount = JSON.parse(serviceAccountJson);

    initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key,
      }),
      projectId: serviceAccount.project_id,
    });

    console.log(`🔥 Firebase Admin initialized for project: ${serviceAccount.project_id}`);
  }

  return getFirestore();
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_');
}

const FIRESTORE_BATCH_LIMIT = 400;

type StoredFixtureMatch = Pick<FixtureMatch, 'match_uid' | 'home_team' | 'away_team' | 'status'>;

// The round's fixture is read once per run; etl/processFixtureData.ts writes it before the stats.
const fixtureByRound = new Map<string, Promise<StoredFixtureMatch[]>>();

function readRoundFixture(season: number, round: number): Promise<StoredFixtureMatch[]> {
  const key = `${season}:${round}`;
  let fixture = fixtureByRound.get(key);
  if (!fixture) {
    const db = getDb();
    fixture = db
      .collection('matches')
      .where('season', '==', season)
      .where('round_number', '==', round)
      .get()
      .then((snapshot) => snapshot.docs.map((doc) => doc.data() as StoredFixtureMatch));
    // A failed read is retried by the next row rather than cached.
    fixture.catch(() => fixtureByRound.delete(key));
    fixtureByRound.set(key, fixture);
  }
  return fixture;
}

/** The fixture's HOME-AWAY match for a stats row, whichever club the row belongs to. */
async function resolveFixtureMatch(
  row: PlayerRow,
  teamAbbr: string,
  oppAbbr: string
): Promise<StoredFixtureMatch> {
  const match = findFixtureMatch(await readRoundFixture(row.season, row.round), teamAbbr, oppAbbr);
  if (!match) {
    throw new Error(
      `No fixture match for ${row.season} round ${row.round} ${row.team} v ${row.opposition}; ` +
        'load the fixture first (npm run fixture)'
    );
  }
  return match;
}

interface PreparedPlayerDoc {
  docId: string;
  docRef: DocumentReference;
  rawChecksum: string;
  documentData: Record<string, unknown>;
  playerName: string;
  team: string;
}

async function preparePlayerDocument(row: PlayerRow): Promise<PreparedPlayerDoc | null> {
  const team = resolveFootywireClub(row.team);
  const opp = resolveFootywireClub(row.opposition);

  const match = await resolveFixtureMatch(row, team.abbr, opp.abbr);
  const matchUid = match.match_uid;
  const playerUid = `ply_${slugify(row.player_name)}`;
  const docId = `${matchUid}_${playerUid}`;

  // Live runs store live and final games only; backfill stores historical games whatever their status.
  if (!shouldStoreMatchStats(match.status, process.env.BACKFILL_MODE === 'true')) {
    console.log(`Skipping ${docId} - match status: ${match.status ?? 'missing'}`);
    return null;
  }

  // Deterministic checksum over sorted keys of the normalized row.
  const rawChecksum = computeCanonicalRowChecksum(row);

  // Missing stats stay null; a row missing a category stat throws before anything is written.
  const stats = toProcessedStats(row);

  return {
    docId,
    docRef: getDb().collection('player_match_stats').doc(docId),
    rawChecksum,
    playerName: row.player_name,
    team: team.name,
    documentData: {
      match_uid: matchUid,
      player_uid: playerUid,
      season: row.season,
      round: row.round,
      team: team.name,
      team_abbr: team.abbr,
      opposition: opp.name,
      opposition_abbr: opp.abbr,
      player_name: row.player_name,
      stats,
      raw_row: row, // Store original data
      raw_checksum: rawChecksum,
      last_updated: FieldValue.serverTimestamp(),
      data_source: 'footywire_fitzroy',
    },
  };
}

async function processPlayerRow(row: PlayerRow): Promise<void> {
  const prepared = await preparePlayerDocument(row);
  if (!prepared) return;

  const existingDoc = await prepared.docRef.get();
  if (existingDoc.exists && existingDoc.data()?.raw_checksum === prepared.rawChecksum) {
    console.log(`Skipping ${prepared.docId} - no changes detected`);
    return;
  }

  await prepared.docRef.set(prepared.documentData, { merge: true });
  console.log(`✓ Updated ${prepared.docId} - ${prepared.playerName} (${prepared.team})`);
}

async function flushPreparedBatch(items: PreparedPlayerDoc[]): Promise<void> {
  if (items.length === 0) return;

  const db = getDb();
  const existingDocs = await db.getAll(...items.map((item) => item.docRef));
  const changed: PreparedPlayerDoc[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const existingDoc = existingDocs[i];
    if (existingDoc?.exists && existingDoc.data()?.raw_checksum === item.rawChecksum) {
      console.log(`Skipping ${item.docId} - no changes detected`);
      continue;
    }
    changed.push(item);
  }

  if (changed.length === 0) return;

  // Firestore batches hold at most 500 writes.
  const batch = db.batch();
  for (const item of changed) {
    batch.set(item.docRef, item.documentData, { merge: true });
  }
  await batch.commit();

  for (const item of changed) {
    console.log(`✓ Updated ${item.docId} - ${item.playerName} (${item.team})`);
  }
}

async function main(): Promise<void> {
  console.log('Starting Footywire ETL processor...');
  console.log('Reading NDJSON from STDIN...');

  const rl = readline.createInterface({
    input: process.stdin,
    terminal: false,
  });

  // Fail closed: parse, verify the trailing `end_of_stats` sentinel, normalize and prepare every
  // document before committing the first Firestore batch. Any error aborts with nothing written.
  const parsedLines: unknown[] = [];
  for await (const line of rl) {
    if (!line.trim()) continue;
    parsedLines.push(JSON.parse(line));
  }

  const rows = completePlayerStatRows(parsedLines);
  const stagedByDocId = new Map<string, PreparedPlayerDoc>();
  for (const row of rows) {
    const prepared = await preparePlayerDocument(row);
    if (prepared) {
      stagedByDocId.set(prepared.docId, prepared);
    }
  }

  const staged = Array.from(stagedByDocId.values());
  for (let start = 0; start < staged.length; start += FIRESTORE_BATCH_LIMIT) {
    await flushPreparedBatch(staged.slice(start, start + FIRESTORE_BATCH_LIMIT));
  }

  console.log(`\nETL Complete: ${rows.length} rows staged, ${staged.length} eligible for write`);
}

// Interrupted runs must exit non-zero so supervisors never mistake an abort for a completed ingest.
process.on('SIGINT', () => {
  console.error('\nReceived SIGINT, aborting ETL processor...');
  process.exit(130);
});

process.on('SIGTERM', () => {
  console.error('\nReceived SIGTERM, aborting ETL processor...');
  process.exit(143);
});

if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal ETL processor error (nothing written during validation):', error);
    process.exitCode = 1;
  });
}

export { processPlayerRow, normalizePlayerRow };
