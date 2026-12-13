import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const adapterMocks = vi.hoisted(() => ({
  createAdapter: vi.fn(),
}));

vi.mock('@socket.io/redis-adapter', () => ({
  createAdapter: adapterMocks.createAdapter,
}));

import { installSocketRedisAdapter } from '@/server/socketRedisAdapter';

describe('installSocketRedisAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('installs the adapter and closes both duplicate clients', async () => {
    const publishClient = client();
    const subscribeClient = client();
    const redis = {
      duplicate: vi.fn().mockReturnValueOnce(publishClient).mockReturnValueOnce(subscribeClient),
    };
    const io = { adapter: vi.fn() };
    const adapter = Symbol('adapter');
    adapterMocks.createAdapter.mockReturnValue(adapter);

    const lifecycle = await installSocketRedisAdapter(io as never, redis as never);

    expect(publishClient.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(subscribeClient.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(publishClient.ping).toHaveBeenCalledOnce();
    expect(subscribeClient.ping).toHaveBeenCalledOnce();
    expect(adapterMocks.createAdapter).toHaveBeenCalledWith(publishClient, subscribeClient, {
      publishOnSpecificResponseChannel: true,
    });
    expect(io.adapter).toHaveBeenCalledWith(adapter);

    await lifecycle.close();
    expect(publishClient.quit).toHaveBeenCalledOnce();
    expect(subscribeClient.quit).toHaveBeenCalledOnce();
  });

  it('disconnects both duplicate clients when initialization fails', async () => {
    vi.stubEnv('SOCKET_REDIS_ADAPTER_RETRY_DELAY_MS', '0');
    const publishClient = client();
    const subscribeClient = client();
    subscribeClient.ping.mockRejectedValue(new Error('subscription failed'));
    const redis = {
      duplicate: vi.fn().mockReturnValueOnce(publishClient).mockReturnValueOnce(subscribeClient),
    };

    await expect(
      installSocketRedisAdapter({ adapter: vi.fn() } as never, redis as never)
    ).rejects.toThrow('subscription failed');
    expect(publishClient.ping).toHaveBeenCalledTimes(3);
    expect(subscribeClient.ping).toHaveBeenCalledTimes(3);
    expect(publishClient.disconnect).toHaveBeenCalledOnce();
    expect(subscribeClient.disconnect).toHaveBeenCalledOnce();
  });

  it('uses the default attempt count when the attempt env var is empty', async () => {
    vi.stubEnv('SOCKET_REDIS_ADAPTER_CONNECTION_ATTEMPTS', '');
    vi.stubEnv('SOCKET_REDIS_ADAPTER_RETRY_DELAY_MS', '0');
    const publishClient = client();
    const subscribeClient = client();
    subscribeClient.ping.mockRejectedValue(new Error('subscription failed'));
    const redis = {
      duplicate: vi.fn().mockReturnValueOnce(publishClient).mockReturnValueOnce(subscribeClient),
    };

    await expect(
      installSocketRedisAdapter({ adapter: vi.fn() } as never, redis as never)
    ).rejects.toThrow('subscription failed');
    expect(subscribeClient.ping).toHaveBeenCalledTimes(3);
  });

  it('recovers from a transient adapter connection failure', async () => {
    vi.stubEnv('SOCKET_REDIS_ADAPTER_RETRY_DELAY_MS', '0');
    const publishClient = client();
    const subscribeClient = client();
    subscribeClient.ping.mockRejectedValueOnce(new Error('temporary outage'));
    const redis = {
      duplicate: vi.fn().mockReturnValueOnce(publishClient).mockReturnValueOnce(subscribeClient),
    };
    const io = { adapter: vi.fn() };

    await expect(installSocketRedisAdapter(io as never, redis as never)).resolves.toBeDefined();

    expect(publishClient.ping).toHaveBeenCalledTimes(2);
    expect(subscribeClient.ping).toHaveBeenCalledTimes(2);
    expect(io.adapter).toHaveBeenCalledOnce();
    expect(publishClient.disconnect).not.toHaveBeenCalled();
    expect(subscribeClient.disconnect).not.toHaveBeenCalled();
  });
});

function client() {
  return {
    on: vi.fn(),
    ping: vi.fn().mockResolvedValue('PONG'),
    quit: vi.fn().mockResolvedValue('OK'),
    disconnect: vi.fn(),
  };
}
