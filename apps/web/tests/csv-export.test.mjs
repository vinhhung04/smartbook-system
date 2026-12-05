// Unit tests for CSV cell escaping. Run: pnpm --filter web test:unit
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../src/lib/csv.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'csv.ts', { loader: 'ts', format: 'esm' });
const { escapeCsvCell } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('negative numbers stay numeric', () => {
  assert.equal(escapeCsvCell(-1), '"-1"');
  assert.equal(escapeCsvCell('-12.5'), '"-12.5"');
});

test('formula-like text is neutralised', () => {
  for (const text of ['=1+1', '+84', '@cmd', '-1+cmd', '-A1', '\t=1']) assert.equal(escapeCsvCell(text), `"'${text}"`);
});

test('quotes and empty values', () => {
  assert.equal(escapeCsvCell('a "b"'), '"a ""b"""');
  assert.equal(escapeCsvCell(null), '""');
});
