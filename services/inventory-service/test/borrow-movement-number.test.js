const test = require('node:test');
const assert = require('node:assert/strict');
const { createMovementNumber } = require('../src/controllers/borrow-integration.controller');

test('movement numbers from the same millisecond and index do not collide', () => {
  const numbers = new Set(Array.from({ length: 1000 }, () => createMovementNumber(1764770000000, 0)));
  assert.equal(numbers.size, 1000);
  for (const n of numbers) assert.ok(n.length <= 40, `${n} exceeds VarChar(40)`);
});
