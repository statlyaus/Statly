import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ loggerError: vi.fn() }));

vi.mock('@/lib/logger', () => ({ logger: { error: mocks.loggerError } }));

import {
  payloadObject,
  payloadString,
  safeAcknowledge,
  safeSocketHandler,
} from './socketHandlerGuards';

const socket = { id: 'socket-1', data: { userId: 'user-1' } };

describe('socket handler guards', () => {
  beforeEach(() => {
    mocks.loggerError.mockReset();
  });

  it('turns a rejected async handler into a logged failure, never a rejection', async () => {
    const failure = new Error('boom');
    const handler = safeSocketHandler(socket, 'draft:pick', async () => {
      throw failure;
    });

    await expect(handler()).resolves.toBeUndefined();
    expect(mocks.loggerError).toHaveBeenCalledWith('Socket.IO handler failed', failure, {
      socketId: 'socket-1',
      userId: 'user-1',
      event: 'draft:pick',
    });
  });

  it('catches a handler that throws synchronously', async () => {
    const handler = safeSocketHandler(socket, 'draft:timer:start', () => {
      throw new TypeError('sync');
    });

    await expect(handler()).resolves.toBeUndefined();
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });

  it('does not reject when a handler reads a property of a missing payload', async () => {
    const handler = safeSocketHandler(socket, 'draft:pick', async (data: unknown) => {
      return (data as { draftId: string }).draftId;
    });

    await expect(handler(undefined)).resolves.toBeUndefined();
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });

  it('passes every argument through and logs nothing when the handler succeeds', async () => {
    const inner = vi.fn(async (_data: unknown, _ack: unknown) => undefined);
    const handler = safeSocketHandler(socket, 'draft:join', inner);

    await handler({ draftId: 'draft-1' }, 'ack');
    expect(inner).toHaveBeenCalledWith({ draftId: 'draft-1' }, 'ack');
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('records a missing user id rather than trusting a non-string one', async () => {
    const handler = safeSocketHandler({ id: 'socket-2', data: { userId: 42 } }, 'x', () => {
      throw new Error('boom');
    });

    await handler();
    expect(mocks.loggerError).toHaveBeenCalledWith('Socket.IO handler failed', expect.any(Error), {
      socketId: 'socket-2',
      userId: undefined,
      event: 'x',
    });
  });

  it('accepts only plain object payloads', () => {
    expect(payloadObject({ draftId: 'draft-1' })).toEqual({ draftId: 'draft-1' });
    expect(payloadObject(undefined)).toBeNull();
    expect(payloadObject(null)).toBeNull();
    expect(payloadObject('draft-1')).toBeNull();
    expect(payloadObject(7)).toBeNull();
    expect(payloadObject(['draft-1'])).toBeNull();
  });

  it('reads a string field only from an object payload', () => {
    expect(payloadString({ draftId: 'draft-1' }, 'draftId')).toBe('draft-1');
    expect(payloadString({ draftId: 7 }, 'draftId')).toBeUndefined();
    expect(payloadString(undefined, 'draftId')).toBeUndefined();
    expect(payloadString('draft-1', 'draftId')).toBeUndefined();
  });

  it('never calls a non-function acknowledgement', () => {
    for (const ack of [undefined, null, 1, 'ack', {}, []]) {
      expect(() => safeAcknowledge(ack)({ ok: false })).not.toThrow();
    }
  });

  it('calls a function acknowledgement with the response', () => {
    const ack = vi.fn();
    safeAcknowledge(ack)({ ok: true });
    expect(ack).toHaveBeenCalledWith({ ok: true });
  });
});
