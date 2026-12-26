// @vitest-environment node
import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/server/health/relationalDatabaseHealth', () => ({
  checkRelationalDatabase: vi.fn(async () => ({
    status: 'healthy',
    responseTime: 1,
    lastChecked: new Date().toISOString(),
  })),
}));

/** Settles as 'waiting' when `promise` has not answered within `ms`. */
function answerWithin<T>(promise: Promise<T>, ms: number): Promise<T | 'waiting'> {
  return Promise.race([
    promise,
    new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), ms)),
  ]);
}

/** A Redis that answers the connection handshake, then accepts commands and never replies. */
describe('a Redis that stalls after connecting', () => {
  let server: Server;
  let stalled: boolean;
  const sockets = new Set<Socket>();

  beforeEach(async () => {
    stalled = false;
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on('error', () => undefined);
      socket.on('data', (chunk) => {
        if (stalled) return;
        // One reply per command: ioredis matches replies to commands by order.
        for (const command of chunk.toString().split(/(?=^\*\d+\r\n)/m)) {
          socket.write(/\r\ninfo\r\n/i.test(command) ? '$9\r\nloading:0\r\n' : '+PONG\r\n');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('REDIS_URL', `redis://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv('REDIS_DISABLED', undefined);
    vi.resetModules();
  });

  afterEach(async () => {
    const { redisClient } = await import('@/lib/redis');
    redisClient.getClient()?.disconnect();
    for (const socket of sockets) socket.destroy();
    sockets.clear();
    await new Promise((resolve) => server.close(resolve));
    vi.unstubAllEnvs();
  });

  async function connectThenStall() {
    const { redisClient } = await import('@/lib/redis');
    await redisClient.connect();
    expect(redisClient.isConnected()).toBe(true);
    stalled = true;
    return redisClient;
  }

  it('gives up on a command instead of waiting for ever', async () => {
    const redisClient = await connectThenStall();

    await expect(answerWithin(redisClient.ping(), 7_000)).rejects.toThrow('Command timed out');
  });

  it('does not hold back the reply of a route wrapped in withMetrics', async () => {
    await connectThenStall();
    const { withMetrics } = await import('@/lib/metrics');
    const route = withMetrics(async () => NextResponse.json({ saved: true }));

    const response = await answerWithin(route(), 500);

    expect(response).not.toBe('waiting');
    await expect((response as NextResponse).json()).resolves.toEqual({ saved: true });
  });

  it('reports /api/health as unhealthy within a few seconds', async () => {
    await connectThenStall();
    const { GET } = await import('@/app/api/health/route');

    const response = await answerWithin(GET(new NextRequest('http://localhost/api/health')), 3_000);

    expect(response).not.toBe('waiting');
    expect((response as NextResponse).status).toBe(503);
    const body = await (response as NextResponse).json();
    expect(body.data.services).toMatchObject({ redis: 'unhealthy', metrics: 'unhealthy' });
  });

  it('rejects the room count behind the chat server /health within a few seconds', async () => {
    await connectThenStall();
    const { draftRoomStore } = await import('@/server/roomStore');
    const { withRedisTimeout } = await import('@/lib/redisTimeout');

    await expect(
      answerWithin(withRedisTimeout(draftRoomStore.getRoomsCount(), 2_000), 3_000)
    ).rejects.toThrow('Redis did not answer within 2000 ms');
  });
});
