import { describe, expect, it } from 'vitest';

import { readRefusal } from './readRefusal';

describe('readRefusal', () => {
  it('reads the flat shape and the nested shape, keeping the code', () => {
    expect(readRefusal({ error: 'Wait.', code: 'BITE_PENDING' }, 409, 'Drop failed.')).toEqual({
      code: 'BITE_PENDING',
      message: 'Wait.',
    });
    expect(
      readRefusal({ error: { message: 'Closed.', code: 'TRANSACTIONS_CLOSED' } }, 409, 'x')
    ).toEqual({ code: 'TRANSACTIONS_CLOSED', message: 'Closed.' });
  });

  it('names the HTTP status when the server sent no code or no body', () => {
    expect(readRefusal(null, 500, 'Drop failed.')).toEqual({
      code: 'HTTP_500',
      message: 'Drop failed.',
    });
    expect(readRefusal({ message: 'Nope.' }, 400, 'Drop failed.')).toEqual({
      code: 'HTTP_400',
      message: 'Nope.',
    });
  });
});
