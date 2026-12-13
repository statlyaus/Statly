import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('draft command routes', () => {
  it.each([
    ['src/app/api/drafts/[id]/start/route.ts', 'startDraft'],
    ['src/app/api/drafts/[id]/pause/route.ts', 'pauseDraft'],
    ['src/app/api/drafts/[id]/resume/route.ts', 'resumeDraft'],
    ['src/app/api/drafts/[id]/auto-pick/route.ts', 'autoPick'],
  ])('%s delegates lifecycle mutation to DraftApplicationService', (path, method) => {
    const source = read(path);

    expect(source).toContain('draftApplicationService');
    expect(source).toContain(`.${method}(`);
    expect(source).not.toContain('getLiveDraftEngine');
    expect(source).not.toContain("from '@/services/liveDraftEngine'");
    expect(source).not.toContain('prisma.$transaction');
    expect(source).not.toContain('prisma.draft.update');
  });

  it('keeps manual picks on the shared application service command path', () => {
    const picksRoute = read('src/app/api/drafts/[id]/picks/route.ts');
    const pickCommand = read('src/server/draft/api/handlePickCommand.ts');

    expect(picksRoute).toContain('handlePickCommand');
    expect(picksRoute).not.toContain('getLiveDraftEngine');
    expect(pickCommand).toContain('draftApplicationService.makePick');
    expect(pickCommand).toContain('draftRealtimePublisher.publishCommandResult');
    expect(pickCommand).toContain('resolveCanonicalPlayerId');
  });

  it('supports the client POST path used by DraftContext.makePick', () => {
    const draftContext =
      read('src/contexts/DraftContext.tsx') + '\n' + read('src/contexts/draft/useDraftCommands.ts');
    const picksRoute = read('src/app/api/drafts/[id]/picks/route.ts');

    expect(draftContext).toContain('drafts/${draftId}/picks');
    expect(picksRoute).toContain('export async function POST');
    expect(picksRoute).toContain('handlePickCommand');
  });

  it('returns draft state metadata with persisted picks for lightweight backfill', () => {
    const picksRoute = read('src/app/api/drafts/[id]/picks/route.ts');
    const draftNormalize = read('src/contexts/draft/draftNormalize.ts');

    expect(picksRoute).toContain('draftState');
    expect(picksRoute).toContain('currentPick');
    expect(picksRoute).toContain('pickDeadlineAt');
    expect(draftNormalize).toContain('draftState');
    expect(draftNormalize).toContain('pickDeadlineAt');
  });

  it('uses the shared authenticated request helper for manual pick commands', () => {
    const pickCommand = read('src/server/draft/api/handlePickCommand.ts');

    expect(pickCommand).toContain("import { getAuthenticatedUserId } from '@/lib/serverAuth'");
    expect(pickCommand).toContain('let userId = await getAuthenticatedUserId(request)');
  });

  it('does not block HTTP pick responses on realtime side effects', () => {
    const pickCommand = read('src/server/draft/api/handlePickCommand.ts');
    const autoPickRoute = read('src/app/api/drafts/[id]/auto-pick/route.ts');

    expect(pickCommand).toContain('after(publish)');
    expect(pickCommand).toContain("scheduleDraftPublish(requestContext.draftId, 'pick', result)");
    expect(pickCommand).not.toContain('await draftRealtimePublisher.publishCommandResult(result)');
    expect(autoPickRoute).toContain("scheduleDraftPublish(draftId, 'auto-pick', result)");
    expect(autoPickRoute).not.toContain(
      'await draftRealtimePublisher.publishCommandResult(result)'
    );
  });

  it('supports the authenticated client POST path used by DraftContext.startDraft', () => {
    const draftContext =
      read('src/contexts/DraftContext.tsx') + '\n' + read('src/contexts/draft/useDraftCommands.ts');
    const startRoute = read('src/app/api/drafts/[id]/start/route.ts');

    expect(draftContext).toContain('startDraft');
    expect(draftContext).toContain('fetchApi(`drafts/${draftId}/start`');
    expect(startRoute).toContain('export async function POST');
    expect(startRoute).toContain('draftApplicationService.startDraft');
  });

  it('keeps HTTP actor checks in the service without breaking system draft jobs', () => {
    const service = read('src/server/draft/services/DraftApplicationService.ts');
    const worker = read('src/server/workers/enhancedDraftWorker.ts');

    expect(service).toContain('actorUserId?: string');
    expect(service).toContain('assertCanManageDraftCommand');
    expect(service).toContain('input.actorUserId');
    expect(worker).toContain('expectedSchedulingVersion: schedulingVersion');
    expect(worker).toContain('requireExpired: true');
    expect(worker).toContain('draftApplicationService.startDraft({ draftId })');
    expect(service).toContain('schedulingVersion: nextSchedulingVersion');
  });

  it('keeps timer expiry and auto-pick authority out of Socket.IO', () => {
    const socketServer = read('src/server/socketioServer.ts');
    const worker = read('src/server/workers/enhancedDraftWorker.ts');

    expect(socketServer).not.toContain('runAutoPickForExpiredTimer');
    expect(socketServer).not.toContain('startDraftTimer');
    expect(socketServer).toContain('TIMER_AUTHORITY_VIOLATION');
    expect(worker).toContain("case 'draft:pick-expiry'");
    expect(worker).toContain('draftApplicationService.autoPick({');
  });
});
