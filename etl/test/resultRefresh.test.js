const assert = require('node:assert/strict');
const test = require('node:test');

const { isSweepDay } = require('../dist/resultRefresh');

test('sweep days are Monday and Thursday in Melbourne, not in UTC', () => {
  const day = (iso) => isSweepDay(Date.parse(iso));
  assert.deepEqual(
    ['2026-05-24T13:59:00Z', '2026-05-24T14:00:00Z', '2026-05-25T13:59:00Z'].map(day),
    [false, true, true],
    'midnight in Melbourne is 14:00 UTC the day before'
  );
  assert.deepEqual(
    ['21', '22', '23', '24', '25'].map((date) => day(`2026-05-${date}T08:00:00Z`)),
    [true, false, false, false, true],
    'the 18:00 runs from Thursday to Monday'
  );
});
