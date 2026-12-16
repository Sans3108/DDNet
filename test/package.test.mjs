import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

test('package exports declare Node and web entries with types first', () => {
  assert.match(pkg.version, /^1\.0\.0-beta\.\d+$/);
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['sharp', 'zod']);
  assert.deepEqual(Object.keys(pkg.exports['.']), ['types', 'browser', 'default']);
  assert.deepEqual(Object.keys(pkg.exports['./master']), ['types', 'browser', 'default']);
  assert.deepEqual(Object.keys(pkg.exports['./web']), ['types', 'default']);
  assert.deepEqual(pkg.sideEffects, ['dist/platform/node/register.js', 'dist/platform/web/register.js']);
  assert.ok(pkg.files.includes('CHANGELOG.md'));

  const entries = [pkg.exports['.'].types, pkg.exports['.'].browser, pkg.exports['.'].default, pkg.exports['./web'].types, pkg.exports['./web'].default, pkg.exports['./master'].types, pkg.exports['./master'].browser, pkg.exports['./master'].default];
  for (const entry of entries) {
    assert.ok(existsSync(resolve(root, entry)), `${entry} should exist after build`);
  }
});

test('Node and web package entries expose the expected API', async () => {
  const nodeEntry = await import('ddnet');
  const masterEntry = await import('ddnet/master');
  const webEntry = await import('ddnet/web');

  assert.equal(typeof nodeEntry.Player.new, 'function');
  assert.equal(typeof nodeEntry.TeeSkin7, 'function');
  assert.equal(typeof nodeEntry.findPlayer, 'function');
  assert.equal(typeof masterEntry.getMasterSrvData, 'function');
  assert.equal(typeof webEntry.Player.new, 'function');
  assert.equal(typeof webEntry.TeeSkin7, 'function');
  assert.equal(typeof webEntry.findPlayer, 'function');
});

test('web entry dependency graph contains no Node builtins, sharp, or Buffer references', () => {
  const graph = new Set();
  const forbidden = [];

  const visit = file => {
    if (graph.has(file)) return;
    graph.add(file);

    const source = readFileSync(file, 'utf8');
    if (/\bBuffer\b/.test(source)) forbidden.push({ file, specifier: 'Buffer' });

    const specifierPattern = /(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
    for (const match of source.matchAll(specifierPattern)) {
      const specifier = match[1];
      if (specifier.startsWith('.')) {
        const next = resolve(dirname(file), specifier);
        if (!existsSync(next)) forbidden.push({ file, specifier: `${specifier} (missing)` });
        else if (statSync(next).isFile() && next.endsWith('.js')) visit(next);
      } else if (specifier.startsWith('node:') || ['sharp', 'axios', 'keyv', '@keyv/sqlite'].includes(specifier)) {
        forbidden.push({ file, specifier });
      }
    }
  };

  visit(resolve(root, 'dist/Web.js'));
  visit(resolve(root, 'dist/WebMaster.js'));

  assert.ok(graph.size > 10, 'web graph should include shared modules');
  assert.deepEqual(forbidden, []);
});
