import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, normalizeSkinBaseUrl } = mod;
const { deslugify, safeDecodeURIComponent, slugify } = await import('../dist/internal/slugs.js');
const { mapWithConcurrency } = await import('../dist/internal/async.js');

test('deslugify reverses ddnet.py slugify2 output and degrades invalid code points', () => {
  assert.equal(deslugify('Kobra-32-4'), 'Kobra 4');
  assert.equal(deslugify('2-43-2-61-green'), '2+2=green');
  assert.equal(deslugify('-25991--21733-'), '文哥');
  assert.equal(deslugify(slugify('A & B (test) 文😀')), 'A & B (test) 文😀');
  assert.equal(deslugify('x-55296-y'), 'x-55296-y');
  assert.equal(deslugify('x-99999999-y'), 'x-99999999-y');
});

test('safeDecodeURIComponent decodes valid sequences and returns input for malformed ones', () => {
  assert.equal(safeDecodeURIComponent('nameless-32-tee'), 'nameless-32-tee');
  assert.equal(safeDecodeURIComponent('nameless%20tee'), 'nameless tee');
  assert.equal(safeDecodeURIComponent('bad%'), 'bad%');
  assert.equal(safeDecodeURIComponent('bad%E0%A4%A'), 'bad%E0%A4%A');
});

test('mapWithConcurrency preserves order, bounds concurrency and validates its input', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const started = [];

  const results = await mapWithConcurrency([5, 4, 3, 2, 1], 2, async (value, index) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    started.push(index);
    await new Promise(resolve => setTimeout(resolve, value));
    inFlight--;
    return `${index}:${value}`;
  });

  assert.deepEqual(results, ['0:5', '1:4', '2:3', '3:2', '4:1']);
  assert.ok(maxInFlight <= 2);
  assert.equal(maxInFlight, 2);
  assert.deepEqual(await mapWithConcurrency([], 3, async () => 1), []);

  for (const concurrency of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      () => mapWithConcurrency([1], concurrency, async value => value),
      error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
    );
  }

  await assert.rejects(
    () =>
      mapWithConcurrency([1, 2], 2, async value => {
        if (value === 1) throw new Error('worker failed');
        return value;
      }),
    /worker failed/
  );
});

test('normalizeSkinBaseUrl adds a single trailing slash', () => {
  assert.equal(normalizeSkinBaseUrl('https://example.test/skins'), 'https://example.test/skins/');
  assert.equal(normalizeSkinBaseUrl('https://example.test/skins/'), 'https://example.test/skins/');
});

test('mapWithConcurrency stops scheduling new work after the first worker error', async () => {
  const started = [];

  await assert.rejects(
    () =>
      mapWithConcurrency([0, 1, 2, 3, 4, 5], 2, async value => {
        started.push(value);
        if (value === 1) {
          await new Promise(resolve => setTimeout(resolve, 5));
          throw new Error('boom');
        }
        await new Promise(resolve => setTimeout(resolve, 20));
        return value;
      }),
    /boom/
  );

  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(
    [...started].sort((a, b) => a - b),
    [0, 1]
  );
});
