import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('draft manager design architecture', () => {
  // The panel shell plus every hook and section under src/components/league/draftManager.
  const source = () => {
    const folder = join(process.cwd(), 'src/components/league/draftManager');
    return [
      join(process.cwd(), 'src/components/league/DraftManager.tsx'),
      ...readdirSync(folder).map((name) => join(folder, name)),
    ]
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');
  };

  it('uses semantic theme tokens for commissioner draft management styling', () => {
    const draftManagerSource = source();

    expect(draftManagerSource).toContain('border border-border bg-card');
    expect(draftManagerSource).toContain('text-muted-foreground');
    expect(draftManagerSource).toContain("buttonStyles({ variant: 'primary'");
    // Errors are an alert ground (style guide, "Alerts"), not a red wash.
    expect(draftManagerSource).toContain("alertStyles({ tone: 'error' })");
    expect(draftManagerSource).not.toContain('bg-destructive/10');
    expect(draftManagerSource).toContain('border border-input bg-background');
  });

  it('does not reintroduce legacy hard-coded draft manager colors', () => {
    const draftManagerSource = source();

    expect(draftManagerSource).not.toMatch(
      /\bbg-(gray|blue|green|yellow|orange|purple|red|white|black)-/
    );
    expect(draftManagerSource).not.toMatch(
      /\btext-(gray|blue|green|yellow|orange|purple|red|white)-/
    );
    expect(draftManagerSource).not.toMatch(
      /\bborder-(gray|blue|green|yellow|orange|purple|red|white)-/
    );
    expect(draftManagerSource).not.toContain('focus:border-transparent');
    expect(draftManagerSource).not.toContain('bg-opacity-50');
    expect(draftManagerSource).not.toContain('bg-gradient');
  });

  it('keeps the create-draft controls and behavior hooks intact', () => {
    const draftManagerSource = source();

    expect(draftManagerSource).toContain('Prepare the league draft room');
    expect(draftManagerSource).toContain('Prepare draft settings');
    expect(draftManagerSource).toContain('Join Draft Room');
    expect(draftManagerSource).toContain('Draft start time');
    expect(draftManagerSource).toContain('Format and Clock');
    expect(draftManagerSource).toContain('Draft Order');
    expect(draftManagerSource).toContain('Position Limits');
    expect(draftManagerSource).toContain('Auto-pick when clock expires');
    expect(draftManagerSource).toContain('Post draft reminders in league activity');
    expect(draftManagerSource).toContain('onClick={createDraft}');
    expect(draftManagerSource).toContain('onClick={joinDraftRoom}');
  });
});
