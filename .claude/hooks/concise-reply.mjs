#!/usr/bin/env node
// Keeps chat replies short. Registered in .claude/settings.json for two events:
// UserPromptSubmit reminds the agent of the limits; Stop sends an overlong reply back once.
// Ask for "more detail" or "the full report" in a message to lift the limits for that turn.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const MAX_WORDS = 80;
const MAX_PARAGRAPH_WORDS = 35;

const WANTS_DETAIL =
  /\b(in(?:to)? (?:full |more )?detail|in depth|detailed|(?:more|full) details?|(?:full|long|longer) (?:version|report|write[- ]?up|explanation))\b/i;

const REMINDER = `Reply length is enforced. Final reply: at most ${MAX_WORDS} words, no paragraph over ${MAX_PARAGRAPH_WORDS} words. First sentence is the answer or outcome. Then only what the owner must know or do, as short bullets. Plain words; no narration of what you checked, no background, no restating. Still say plainly if something failed or was not done. Progress notes between tool calls: one short sentence, or none. Code blocks do not count.`;

const countWords = (text) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

function findProblems(reply) {
  const prose = reply
    .replace(/^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1|$(?![\s\S]))/gm, '\n\n')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const total = countWords(prose);
  // A paragraph ends at a blank line or where a list item, heading, quote, table row or
  // status label starts.
  const longest = Math.max(
    ...prose.split(/\n\s*\n|\n(?=\s*(?:[-*+>#|]|\d+[.)]|Waiting on:|Next:))/).map(countWords)
  );
  return [
    total > MAX_WORDS && `${total} words (limit ${MAX_WORDS})`,
    longest > MAX_PARAGRAPH_WORDS && `a ${longest}-word paragraph (limit ${MAX_PARAGRAPH_WORDS})`,
  ].filter(Boolean);
}

function run(input) {
  const session = String(input.session_id ?? 'unknown').replace(/[^\w-]/g, '');
  const detailFlag = path.join(tmpdir(), `statly-reply-detail-${session}`);

  if (input.hook_event_name === 'UserPromptSubmit') {
    if (WANTS_DETAIL.test(input.prompt ?? '')) {
      writeFileSync(detailFlag, '');
      return;
    }
    rmSync(detailFlag, { force: true });
    process.stdout.write(REMINDER);
    return;
  }

  // stop_hook_active means this turn was already sent back once: never loop.
  if (input.hook_event_name !== 'Stop' || input.stop_hook_active || existsSync(detailFlag)) return;

  const problems = findProblems(input.last_assistant_message ?? '');
  if (problems.length === 0) return;
  process.stdout.write(
    JSON.stringify({
      decision: 'block',
      reason: `Reply too long: ${problems.join(' and ')}. Send only a short replacement within the limits: outcome first, then what the owner must know or do. It must stand alone: never point to the long version. Keep any failure or unfinished work. Do not mention this check or apologise.`,
    })
  );
}

try {
  run(JSON.parse(readFileSync(0, 'utf8')));
} catch (error) {
  // A broken length check must never block a reply; stderr shows in the hook log.
  console.error(`concise-reply hook skipped: ${error.message}`);
}
