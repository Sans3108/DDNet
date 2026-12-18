import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

test('package exposes exactly one entry with conditional Node/web implementations and types first', () => {
  assert.match(pkg.version, /^1\.0\.0-beta\.\d+$/);
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['zod']);
  assert.deepEqual(Object.keys(pkg.optionalDependencies).sort(), ['sharp']);
  assert.deepEqual(Object.keys(pkg.exports), ['.']);
  assert.deepEqual(Object.keys(pkg.exports['.']), ['types', 'browser', 'default']);
  assert.equal(pkg.browser, './dist/Web.js');
  assert.equal(pkg.main, './dist/DDNet.js');
  assert.equal(pkg.types, './dist/DDNet.d.ts');
  assert.deepEqual(pkg.sideEffects, ['dist/platform/node/register.js', 'dist/platform/web/register.js']);
  assert.ok(pkg.files.includes('CHANGELOG.md'));
  assert.ok(pkg.files.includes('dist/**/*.js'));
  assert.ok(pkg.files.includes('dist/**/*.d.ts'));
  assert.ok(!pkg.files.some(pattern => pattern.includes('.map')));

  for (const entry of [pkg.exports['.'].types, pkg.exports['.'].browser, pkg.exports['.'].default]) {
    assert.ok(existsSync(resolve(root, entry)), `${entry} should exist after build`);
  }
});

test('single package entry exports the complete Node API surface', async () => {
  const entry = await import('ddnet');

  for (const name of [
    'Player',
    'Map',
    'Mapper',
    'Releases',
    'Release',
    'Info',
    'Community',
    'ServerStatuses',
    'ServerStatus',
    'TeeSkin6',
    'TeeSkin7',
    'Color',
    'DeletedRank',
    'Finish',
    'MaxFinish',
    'CacheManager',
    'DDNetError',
    'findPlayer',
    'getMasterSrvData',
    'makeMasterRequest',
    'createSkinSource',
    'DEFAULT_TEE_SKIN_6_SOURCES',
    'renderTee',
    'getLatestFinishes',
    'timeString',
    'slugify',
    'dePythonifyTime',
    '_Schema_players_json2',
    '_Schema_maps_json',
    '_Schema_maps_latest',
    '_Schema_MasterSrv'
  ]) {
    assert.ok(name in entry, `root entry should export ${name}`);
  }

  assert.equal(typeof entry.Player.new, 'function');
  assert.equal(typeof entry.Map.new, 'function');
  assert.equal(typeof entry.findPlayer, 'function');
  assert.equal(typeof entry.TeeSkin7, 'function');
  assert.equal(entry.ServerRegion.GER, 'GER');
  assert.equal(entry.ServerRegion.OLD, 'OLD');
  assert.equal(entry.ServerType.event, 'Event');
});

test('removed web/master/schema subpaths are not exported', async () => {
  for (const specifier of ['ddnet/web', 'ddnet/master', 'ddnet/schemas', 'ddnet/package.json']) {
    await assert.rejects(
      () => import(specifier),
      error => error instanceof Error && error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      specifier
    );
  }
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
  assert.ok(graph.size > 10, 'web graph should include shared modules');
  assert.deepEqual(forbidden, []);
});

test('Node codec lazy-loads sharp instead of statically importing it', () => {
  const codecSource = readFileSync(resolve(root, 'dist/platform/node/codec.js'), 'utf8');
  assert.equal(/from\s+['"]sharp['"]/.test(codecSource), false);
  assert.match(codecSource, /import\(['"]sharp['"]\)|module\s*=\s*await import\(/);
  assert.equal(existsSync(resolve(root, 'dist/Master.js')), false);
  assert.equal(existsSync(resolve(root, 'dist/WebMaster.js')), false);
});
