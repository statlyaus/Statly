import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// socketioServer.ts starts a server when imported, so these checks read its source. The guards
// themselves are exercised in src/server/realtime/socketHandlerGuards.test.ts.
describe('Socket.IO server resilience to malformed client messages', () => {
  it('wraps every socket event handler so a throw or rejection is caught', () => {
    const source = readSocketServer();
    const registrations = [...source.matchAll(/socket\.on\(\s*'([^']+)',\s*([^\n]*)/g)];

    expect(registrations.length).toBeGreaterThanOrEqual(12);
    for (const [, event, handler] of registrations) {
      expect(handler, event).toMatch(/^safeSocketHandler\(socket, '/);
      expect(handler, event).toContain(`'${event}'`);
    }
  });

  it('never calls a client acknowledgement without checking it is a function', () => {
    const source = readSocketServer();

    expect(source).not.toMatch(/acknowledge\?\.\(/);
    expect(source).not.toContain('acknowledge ?? ');
    expect(source).toContain('safeAcknowledge<DraftRealtimeJoinAck>(acknowledge)');
  });

  it('reads the rejected pick payload through the object guard', () => {
    const source = readSocketServer();

    expect(source).not.toMatch(/(?<![.\w])data\.draftId/);
    expect(source).toContain("draftId: payloadString(data, 'draftId')");
  });

  it('reports an unhandled rejection without shutting the server down', () => {
    const source = readSocketServer();
    const handler = source.slice(
      source.indexOf("process.on('unhandledRejection'"),
      source.indexOf('// Start the server only after')
    );

    expect(handler).toContain("logger.error('❌ Unhandled Rejection'");
    expect(handler).not.toContain('gracefulShutdown');
    expect(handler).not.toContain('process.exit');
  });

  it('exits non-zero after an uncaught exception so a supervisor restarts it', () => {
    const source = readSocketServer();
    const handler = source.slice(
      source.indexOf("process.on('uncaughtException'"),
      source.indexOf("process.on('unhandledRejection'")
    );

    expect(handler).toContain("gracefulShutdown('uncaughtException', 1)");
    expect(source).toContain('const gracefulShutdown = (signal: string, exitCode = 0) =>');
    expect(source).not.toContain('process.exit(0)');
  });

  it('subscribes to draft pub/sub, with a timeout, before it accepts connections', () => {
    const source = readSocketServer();
    const startup = source.slice(source.indexOf('// Start the server only after'));
    const subscription = startup.indexOf('waitForStartupStep(');
    const listen = startup.indexOf('httpServer.listen(');

    expect(subscription).toBeGreaterThan(-1);
    expect(startup.slice(subscription, listen)).toContain(
      'draftRealtimeDispatcher.startSubscription()'
    );
    expect(startup.slice(subscription, listen)).toContain('draftSubscriptionStartupTimeoutMs');
    expect(subscription).toBeLessThan(listen);
  });
});

function readSocketServer(): string {
  return readFileSync(join(process.cwd(), 'src/server/socketioServer.ts'), 'utf8');
}
