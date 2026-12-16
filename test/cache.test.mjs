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
  assert.equal(await cache.has('persisted'), false);

  await cache.set('persisted', 3);
  await clearCache();
  assert.equal(await cache.has('persisted'), false);
  assert.equal(await cache.get('persisted'), undefined);
});

test('CacheManager supports custom stores without filesystem access', async () => {
  const data = new globalThis.Map();
  const store = {
    async get(key) {
      return data.get(key);
    },
    async set(key, value) {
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
  assert.deepEqual(await cache.get('key'), { value: 42 });
  assert.equal(await cache.has('key'), true);
});
