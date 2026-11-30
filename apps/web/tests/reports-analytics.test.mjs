// Reports page, analytics mode (manager without circulation desk access): pure helpers.
// Run: pnpm --filter web test:unit (transpiled with Vite's esbuild, like ai-import-workspace.test.mjs).
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transformWithEsbuild } from 'vite';

const cacheDir = new URL('../node_modules/.cache/reports-analytics-tests/', import.meta.url);
await mkdir(cacheDir, { recursive: true });
const source = await readFile(new URL('../src/components/pages/reports-analytics.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'reports-analytics.ts', { loader: 'ts', format: 'esm' });
const target = new URL('reports-analytics.mjs', cacheDir);
await writeFile(target, code);

const { reportDay, reportPeriod, collectReportRows } = await import(target.href);

test('report periods use consecutive, non-overlapping Vietnam calendar days', () => {
  // UTC is still November 29. In Vietnam it is already November 30.
  const now = new Date('2026-11-29T22:00:00Z');
  assert.equal(reportDay(now), '2026-11-30');
  assert.deepEqual(reportPeriod(7, now), {
    from: '2026-11-23T17:00:00.000Z',
    to: '2026-11-30T17:00:00.000Z',
    previousFrom: '2026-11-16T17:00:00.000Z',
  });
  assert.equal(reportPeriod(null, now).from, undefined);
  assert.equal(reportPeriod(null, now).previousFrom, undefined);
});

test('exports follow the cursor beyond the old 2,000-row limit', async () => {
  let batches = 0;
  const data = await collectReportRows(async (cursor) => {
    const from = cursor === 'start' ? 0 : Number(cursor);
    assert.equal(from, batches++ * 100);
    return { data: Array.from({ length: 100 }, (_, i) => from + i), meta: { nextCursor: from < 2200 ? String(from + 100) : null } };
  });
  assert.equal(data.length, 2300);
  assert.equal(new Set(data).size, data.length);
  assert.equal(data.at(-1), 2299);
});

test('a failed or repeating cursor aborts instead of returning a partial export', async () => {
  await assert.rejects(collectReportRows(async () => { throw new Error('network error'); }), /network error/);
  await assert.rejects(collectReportRows(async () => ({ data: [1], meta: { nextCursor: 'repeated' } })), /xuất báo cáo/);
});
