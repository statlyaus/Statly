#!/usr/bin/env node

// Chooses which city's copy of the website Firebase Hosting sends visitors to. The Hosting settings
// live only in Firebase, so this copies the live version and changes nothing but the region.
//
//   node Scripts/ci/fantasy-hosting-region.mjs show
//   node Scripts/ci/fantasy-hosting-region.mjs preview <region>   a temporary address, visitors unaffected
//   node Scripts/ci/fantasy-hosting-region.mjs switch <region>    every visitor, on every Statly domain
//
// Add --any-version to switch while the cities run different website versions, to undo a move after a
// release that reached only one of them.
//
// Run by .github/workflows/fantasy-website-city.yml. Its log is public, so print no Hosting response
// whole: versions and releases carry the email address of whoever made them.

import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

const PROJECT = 'statly-4cbed';
const SITE = 'sites/statly-fantasy';
const SERVICE = 'statly-fantasy-web';
const API = 'https://firebasehosting.googleapis.com/v1beta1';
const CITIES = { 'australia-southeast1': 'sydney', 'australia-southeast2': 'melbourne' };
const PREVIEW_TTL = `${7 * 24 * 60 * 60}s`;

const isWebsite = (rewrite) => rewrite.run?.serviceId === SERVICE;

/** The one region the settings send website visitors to. */
export function websiteRegion(config) {
  const rewrites = (config?.rewrites ?? []).filter(isWebsite);
  if (rewrites.length === 0) throw new Error(`No Hosting rule sends visitors to ${SERVICE}.`);
  if (rewrites.some(({ run }) => run.tag)) {
    throw new Error('A Hosting rule is pinned to one website version. Remove the pin first.');
  }
  const regions = [...new Set(rewrites.map(({ run }) => run.region ?? 'us-central1'))];
  if (regions.length > 1) throw new Error(`Hosting rules use several regions: ${regions}.`);
  return regions[0];
}

/** The same settings with every website rule pointing at `region`. */
export function withWebsiteRegion(config, region) {
  if (!Object.hasOwn(CITIES, region)) throw new Error(`Unknown region ${region}.`);
  websiteRegion(config);
  return {
    ...config,
    rewrites: config.rewrites.map((rewrite) =>
      isWebsite(rewrite) ? { ...rewrite, run: { ...rewrite.run, region } } : rewrite
    ),
  };
}

/** Null when the copy in the target city may take visitors, else the reason it may not. */
export function refusal(target, liveImage) {
  if (!target.ready) return 'The copy in that city is not ready.';
  if (!target.databaseAnswers) return 'The copy in that city cannot reach the database.';
  if (liveImage && target.image !== liveImage) {
    return 'The two cities run different website versions. Release the website, then try again.';
  }
  return null;
}

function gcloud(...args) {
  return execFileSync('gcloud', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

function websiteCopy(region) {
  const service = JSON.parse(
    gcloud(
      'run',
      'services',
      'describe',
      SERVICE,
      `--project=${PROJECT}`,
      `--region=${region}`,
      '--format=json'
    )
  );
  return {
    image: service.spec.template.spec.containers[0].image,
    ready: service.status.conditions.some(
      ({ type, status }) => type === 'Ready' && status === 'True'
    ),
    url: service.status.url,
  };
}

/** Asked of the copy itself, before any visitor is sent there. */
async function databaseAnswers(url) {
  // Long enough for a copy that has scaled to zero to start.
  const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(60_000) });
  const health = await response.json().catch(() => null);
  return ['healthy', 'degraded'].includes(health?.data?.services?.database);
}

let token;
async function hosting(method, path, body) {
  token ??= gcloud('auth', 'print-access-token');
  const response = await fetch(`${API}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'x-goog-user-project': PROJECT,
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (response.ok) return response.json();
  const { error } = await response.json().catch(() => ({}));
  throw Object.assign(
    new Error(`${method} ${path} answered ${response.status}: ${error?.message ?? 'no detail'}`),
    { status: response.status }
  );
}

async function liveVersion() {
  const { release } = await hosting('GET', `${SITE}/channels/live`);
  return hosting('GET', release.version.name);
}

/** A finished copy of `source` that differs only in the website's region. Not visible until released. */
async function copyVersion(source, region) {
  const config = withWebsiteRegion(source.config, region);
  const { name } = await hosting('POST', `${SITE}/versions:clone`, {
    sourceVersion: source.name,
    finalize: false,
  });
  let operation;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    operation = await hosting('GET', name);
    if (operation.done) break;
    await sleep(3_000);
  }
  if (!operation.response) {
    throw new Error(`Copying the live version failed: ${operation.error?.message ?? 'timed out'}`);
  }
  const copy = operation.response.name;
  await hosting('PATCH', `${copy}?updateMask=config`, { config });
  const saved = await hosting('PATCH', `${copy}?updateMask=status`, { status: 'FINALIZED' });
  if (!isDeepStrictEqual(saved.config, config)) {
    throw new Error(
      'Hosting saved different settings from the ones sent, so nothing was released.'
    );
  }
  return copy;
}

async function previewChannel(region) {
  const id = `website-${CITIES[region]}`;
  try {
    return await hosting('PATCH', `${SITE}/channels/${id}?updateMask=ttl`, { ttl: PREVIEW_TTL });
  } catch (error) {
    if (error.status !== 404) throw error;
    return hosting('POST', `${SITE}/channels?channelId=${id}`, { ttl: PREVIEW_TTL });
  }
}

async function main([action, region, versions]) {
  const live = await liveVersion();
  console.log(`Live version: ${live.name}`);
  // Printed before anything can refuse these settings, because this log is the only copy of them.
  if (action === 'show') console.log(JSON.stringify(live.config, null, 2));
  const from = websiteRegion(live.config);
  console.log(`Visitors go to: ${from}`);

  if (action === 'show') return;
  if (action !== 'preview' && action !== 'switch') throw new Error(`Unknown action ${action}.`);
  if (action === 'switch' && region === from) {
    console.log('Visitors already go there. Nothing changed.');
    return;
  }

  if (!Object.hasOwn(CITIES, region ?? '')) throw new Error(`Unknown region ${region}.`);
  const target = websiteCopy(region);
  target.databaseAnswers = await databaseAnswers(target.url);
  const liveImage = versions === '--any-version' ? null : websiteCopy(from).image;
  const reason = refusal(target, liveImage);
  if (reason) throw new Error(reason);

  const version = await copyVersion(live, region);
  if (action === 'preview') {
    const channel = await previewChannel(region);
    await hosting('POST', `${channel.name}/releases?versionName=${version}`, {});
    console.log(`Preview for 7 days: ${channel.url}`);
    return;
  }
  await hosting('POST', `${SITE}/releases?versionName=${version}`, {
    message: `Website visitors from ${from} to ${region}`,
  });
  console.log(`Visitors now go to: ${region} (${version})`);
  console.log(`To undo, run this again with ${from}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
