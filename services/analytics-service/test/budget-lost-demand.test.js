const test = require('node:test');
const assert = require('node:assert/strict');
const { addLostDemand } = require('../eval/budget-lost-demand');

const DAY_MS = 86400000;
const req = (from, to) => ({ at: from * DAY_MS + 1000, returnAt: to * DAY_MS + 1000 });
// Two copies, both out on days 0-4, then one loan each on days 6 and 8 with a copy still on the shelf.
const variant = { variantId: 'A', copies: 2, requests: [req(0, 5), req(0, 5), req(6, 7), req(8, 9)] };

test('lost requests only land on days every copy was out', () => {
  const { variants, added, emptyDays } = addLostDemand([variant], 0, 10, 5); // high rate so the seeded draw is not all zeros
  assert.equal(emptyDays, 5); // days 0-4
  assert.ok(added > 0);
  const lost = variants[0].requests.filter((r) => r.lost);
  assert.equal(lost.length, added);
  for (const r of lost) assert.ok([0, 1, 2, 3, 4].includes(Math.floor(r.at / DAY_MS)));
  assert.equal(variants[0].requests.filter((r) => !r.lost).length, 4); // real loans kept
});

test('rate 0 adds nothing and keeps the variant as is', () => {
  const { variants, added } = addLostDemand([variant], 0, 10, 0);
  assert.equal(added, 0);
  assert.equal(variants[0], variant);
});

test('everyDay spreads extra requests over the whole window', () => {
  const { variants, added } = addLostDemand([variant], 0, 10, 5, undefined, true);
  const days = new Set(variants[0].requests.filter((r) => r.lost).map((r) => Math.floor(r.at / DAY_MS)));
  assert.ok(added > 0);
  assert.ok([...days].some((d) => d >= 5)); // not only the empty days 0-4
});
