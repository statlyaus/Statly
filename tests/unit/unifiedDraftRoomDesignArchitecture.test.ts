import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('unified draft room design architecture', () => {
  const source = () =>
    readFileSync(join(process.cwd(), 'src/components/draft/UnifiedDraftRoom.tsx'), 'utf8');

  it('paints the draft room with the core roles on the stone and white grounds', () => {
    const roomSource = source();

    // The page sits on stone; the panels and the side drawer are white grounds on it.
    // The room fills the screen under the route's room bar, not past it.
    expect(roomSource).toContain(
      'className="ground-stone min-h-[calc(100vh-var(--draft-room-bar))]"'
    );
    expect(roomSource).toContain('ground-white');
    expect(roomSource).not.toContain('draft-broadcast');
    expect(roomSource).toContain('bg-overlay');
    expect(roomSource).toContain('aria-label="Draft complete next steps"');
    expect(roomSource).toMatch(
      /className="ground-white absolute right-0 top-0 h-full w-80 overflow-y-auto/
    );
    expect(roomSource).toContain('text-muted-foreground');
    expect(roomSource).toContain('focus-visible:ring-ring');
    expect(roomSource).not.toContain('bg-primary text-primary-foreground');
    expect(roomSource).not.toContain('bg-foreground/50');
    expect(roomSource).not.toContain('bg-card p-4 text-card-foreground');
  });

  it('does not reintroduce legacy hard-coded shell colors', () => {
    const roomSource = source();

    expect(roomSource).not.toMatch(/\bbg-(gray|blue|slate|white|black|red)-/);
    expect(roomSource).not.toMatch(/\btext-(gray|blue|slate|white|red)-/);
    expect(roomSource).not.toMatch(/\bborder-(gray|blue|slate|red)-/);
    expect(roomSource).not.toContain('bg-opacity-50');
  });

  it('keeps the existing draft room composition intact', () => {
    const roomSource = source();

    expect(roomSource).toContain('import DraftLeftRail');
    expect(roomSource).toContain('<DraftLeftRail');
    expect(roomSource).toContain('<PlayerGrid');
    expect(roomSource).toContain('<DraftQueue');
    expect(roomSource).toContain('<DraftWatchlist');
    expect(roomSource).toContain('<PickFeed');
    expect(roomSource).toContain('aria-label="Draft board"');
    expect(roomSource).toContain('aria-label="Open Pick Feed"');
    expect(roomSource).not.toContain('import DraftAnalytics');
    expect(roomSource).not.toContain('<DraftAnalytics');
    expect(roomSource).not.toContain('aria-label="Draft analytics"');
    expect(roomSource).not.toContain('activeTab');
    expect(roomSource).not.toContain('aria-label="Draft room sections"');
  });

  it('wires scheduled draft start to the authenticated draft context command', () => {
    const roomSource = source();

    expect(roomSource).toContain('onStartDraft={isOwner ? draft.startDraft : undefined}');
    expect(roomSource).not.toContain('onStartDraft={() => draft.forceRefresh()}');
  });

  it('uses one responsive board layout instead of a fixed route-level pick-feed rail', () => {
    const roomSource = source();

    expect(roomSource).toContain('grid min-h-[calc(100vh-24rem)] items-stretch gap-4');
    expect(roomSource).toContain(
      'xl:grid-cols-[minmax(18rem,20rem)_minmax(0,1fr)_minmax(20rem,22rem)]'
    );
    expect(roomSource).toContain('className="flex min-h-0 min-w-0 overflow-x-auto"');
    expect(roomSource).toContain('max-w-[2100px]');
    expect(roomSource).toContain('min-h-[30rem]');
    expect(roomSource).toMatch(
      /className="ground-white sticky top-\[calc\(var\(--draft-room-bar\)\+1rem\)\] flex h-full min-h-\[30rem\] max-h-\[calc\(100vh-var\(--draft-room-bar\)-2rem\)\] flex-col overflow-hidden/
    );
    expect(roomSource).toContain('2xl:grid-cols-[20rem_minmax(0,1fr)_22rem]');
    expect(roomSource).toContain('hidden min-h-0 lg:block');
    expect(roomSource).not.toContain('md:pr-[23rem]');
    expect(roomSource).not.toContain('fixed right-0 top-0 hidden h-full w-[22rem]');
  });
});
