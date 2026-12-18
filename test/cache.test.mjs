import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet } from './helpers.mjs';

const { mod } = await importDDNet();
const { CacheManager, Info, Map, Mapper, Player, Releases, TeeSkin6, TeeSkin7 } = mod;

const cachedClasses = [Info, Map, Mapper, Player, Releases, TeeSkin6, TeeSkin7];

test('static clearCache works on every cached class', async () => {
  for (const CachedClass of cachedClasses) {
    await assert.doesNotReject(() => CachedClass.clearCache(), `${CachedClass.name}.clearCache() should not throw`);
  }
});

test('static setTTL updates the cache without leaking properties onto the class', () => {
  for (const CachedClass of cachedClasses) {
    assert.equal(Object.hasOwn(CachedClass, 'ttl'), false);
    assert.doesNotThrow(() => CachedClass.setTTL(60_000));
    assert.doesNotThrow(() => CachedClass.setTTL());
    assert.equal(Object.hasOwn(CachedClass, 'ttl'), false);
  }
});

test('detached CacheManager methods keep their receiver, expire entries and clear', async () => {
  const cache = new CacheManager('cache-binding-test', 100);
  const { setTTL, clearCache } = cache;

  setTTL(100);
  await cache.set('expiring', 1);
  assert.equal(await cache.has('expiring'), true);
  assert.equal(await cache.get('expiring'), 1);

  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(await cache.has('expiring'), false);
  assert.equal(await cache.get('expiring'), undefined);

  await cache.set('persisted', 2);
  assert.equal(await cache.delete('persisted'), true);
  assert.equal(await cache.get('persisted'), undefined);
  assert.equal(await cache.delete('missing'), false);

  await cache.set('persisted', 3);
  await clearCache();
  assert.equal(await cache.has('persisted'), false);
  assert.equal(await cache.get('persisted'), undefined);
});

test('CacheManager setTTL() resets to the default TTL and setTTL(0) persists entries', async () => {
  const cache = new CacheManager('ttl-behavior', 0);
  await cache.set('no-expiry', { ok: true });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await cache.get('no-expiry'), { ok: true });

  const short = new CacheManager('ttl-reset', 1);
  await short.set('first', 1);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(await short.get('first'), undefined);

  short.setTTL();
  await short.set('second', 2);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(await short.get('second'), 2);
});

test('CacheManager supports custom stores without filesystem access and passes TTL through', async () => {
  const data = new globalThis.Map();
  const ttlCalls = [];
  const store = {
    async get(key) {
      return data.get(key);
    },
    async set(key, value, ttlMs) {
      ttlCalls.push(ttlMs);
      data.set(key, value);
    },
    async delete(key) {
      return data.delete(key);
    },
    async clear() {
      data.clear();
    }
  };
  const cache = new CacheManager('custom-store-test', 1000, store);

  await cache.set('key', { value: 42 });
  assert.deepEqual(ttlCalls, [1000]);
  assert.deepEqual(await cache.get('key'), { value: 42 });
  assert.equal(await cache.has('key'), true);
  assert.equal(await cache.delete('key'), true);
  await cache.set('key2', { value: 43 });
  await cache.clearCache();
  assert.equal(await cache.has('key2'), false);
});

test('CacheManager defaults to a 4 hour TTL when no TTL is passed', async () => {
  const data = new globalThis.Map();
  let observedTtl;
  const store = {
    async get(key) {
      return data.get(key);
    },
    async set(key, value, ttlMs) {
      observedTtl = ttlMs;
      data.set(key, value);
    },
    async delete(key) {
      return data.delete(key);
    },
    async clear() {
      data.clear();
    }
  };

  const cache = new CacheManager('default-ttl', undefined, store);
  await cache.set('key', 1);
  assert.equal(observedTtl, 4 * 60 * 60 * 1000);
});
