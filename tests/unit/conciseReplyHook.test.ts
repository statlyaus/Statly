import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const hook = path.resolve('.claude/hooks/concise-reply.mjs');

const run = (input: unknown) =>
  spawnSync(process.execPath, [hook], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
  });

const stop = (reply: string, extra: Record<string, unknown> = {}) =>
  run({
    hook_event_name: 'Stop',
    session_id: randomUUID(),
    last_assistant_message: reply,
    ...extra,
  }).stdout;

const words = (count: number) => Array.from({ length: count }, () => 'word').join(' ');

describe('concise reply hook', () => {
  it('reminds the agent of the limits on each message', () => {
    const { stdout } = run({
      hook_event_name: 'UserPromptSubmit',
      session_id: randomUUID(),
      prompt: 'progress?',
    });
    expect(stdout).toContain('at most 80 words');
  });

  it('lets a short reply through', () => {
    expect(stop(`Done.\n\n- ${words(30)}\n- ${words(30)}`)).toBe('');
  });

  it('reads each line of the status format as its own paragraph', () => {
    const status = `${words(10)}\n- ${words(14)}\n- ${words(14)}\nWaiting on: ${words(14)}\nNext: Me: ${words(14)}`;
    expect(stop(status)).toBe('');
  });

  it.each([
    'give me a detailed explanation',
    'go into detail',
    'explain it in depth',
    'full write up',
  ])('treats "%s" as asking for detail', (prompt) => {
    const input = { hook_event_name: 'UserPromptSubmit', session_id: randomUUID(), prompt };
    expect(run(input).stdout).toBe('');
  });

  it('sends back a reply over the total limit', () => {
    const bullets = Array.from({ length: 5 }, () => `- ${words(20)}`).join('\n');
    expect(JSON.parse(stop(bullets))).toMatchObject({
      decision: 'block',
      reason: expect.stringContaining('100 words (limit 80)'),
    });
  });

  it('sends back a single long paragraph, even when it is hard-wrapped', () => {
    expect(JSON.parse(stop(`${words(20)}\n${words(20)}`)).reason).toContain('40-word paragraph');
  });

  it('does not count code blocks or link addresses', () => {
    expect(
      stop(`Run this:\n\n\`\`\`bash\n${words(200)}\n\`\`\`\n\nThen [open it](https://x.test).`)
    ).toBe('');
  });

  it('counts prose that follows a code block', () => {
    expect(stop(`\`\`\`\ncode\n\`\`\`\n${words(90)}`)).toContain('90 words');
  });

  it('never sends the same turn back twice', () => {
    expect(stop(words(200), { stop_hook_active: true })).toBe('');
  });

  it('lifts the limits only for the turn that asks for detail', () => {
    const session_id = randomUUID();
    const ask = (prompt: string) =>
      run({ hook_event_name: 'UserPromptSubmit', session_id, prompt });

    expect(ask('give me the full report').stdout).toBe('');
    expect(stop(words(200), { session_id })).toBe('');
    ask('thanks, what is next?');
    expect(stop(words(200), { session_id })).toContain('block');
  });

  it('never blocks a reply when its input is unreadable', () => {
    const result = run('not json');
    expect(result).toMatchObject({ status: 0, stdout: '' });
    expect(result.stderr).toContain('concise-reply hook skipped');
  });
});
