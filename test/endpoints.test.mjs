import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { importDDNet, makeJsonResponse, makePngResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { CacheManager, Map, Mapper, Player, ServerRegion, ServerType, getLatestFinishes } = mod;
const { fetchCachedJson, fetchPng } = await import('../dist/internal/http.js');

test('search and helper methods call the correct upstream endpoints', async () => {
  const responses = new globalThis.Map([
    ['https://ddnet.org/players/?query=Sans3108', [{ name: 'Sans3108', points: 123 }]],
    ['https://ddnet.org/players/?json=Nameless%20Tee', ['Kobra 4', 'Sunny Side Up']],
    ['https://ddnet.org/maps/?query=Kobra', [{ name: 'Kobra 4', type: 'Novice', mapper: 'Zerodin' }]],
    ['https://ddnet.org/maps/?qmapper=Zerodin', [{ mapper: 'Zerodin', num_maps: 5 }]],
    ['https://ddnet.org/maps/?latest=1&country=GER&server=Novice', []]
  ]);

  await withFetchStub(
    async url => makeJsonResponse(responses.get(url) ?? {}),
    async requests => {
      const playerResults = await Player.search('Sans3108', true);
      assert.deepEqual(playerResults, [
        {
          name: 'Sans3108',
          points: 123,
          toPlayer: playerResults?.[0].toPlayer
        }
      ]);

      const player = Object.create(Player.prototype);
      player.name = 'Nameless Tee';
      const maps = await player.getAllFinishedMapNames(true);
      assert.deepEqual(
        maps.map(map => map.name),
        ['Kobra 4', 'Sunny Side Up']
      );

      const mapResults = await Map.search('Kobra', null, true);
      assert.equal(mapResults?.[0].name, 'Kobra 4');
      assert.equal(mapResults?.[0].mappers[0].name, 'Zerodin');

      const mapperResults = await Mapper.search('Zerodin', true);
      assert.deepEqual(
        mapperResults?.map(mapper => [mapper.name, mapper.mapCount]),
        [['Zerodin', 5]]
      );

      const latest = await getLatestFinishes({ region: ServerRegion.GER, serverType: ServerType.novice });
      assert.deepEqual(latest, []);

      assert.deepEqual(requests, ['https://ddnet.org/players/?query=Sans3108', 'https://ddnet.org/players/?json=Nameless%20Tee', 'https://ddnet.org/maps/?query=Kobra', 'https://ddnet.org/maps/?qmapper=Zerodin', 'https://ddnet.org/maps/?latest=1&country=GER&server=Novice']);
    }
  );
});

test('invalid JSON payloads are not cached and valid payloads are reused', async () => {
  const cache = new CacheManager('validation-before-cache', 1000);
  let calls = 0;
  const schema = z.array(z.number());

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse(calls === 1 ? { invalid: true } : [1, 2, 3]);
    },
    async () => {
      await assert.rejects(() => fetchCachedJson({ url: 'https://example.test/data', schema, cache, errorMessage: 'Request failed' }), /Failed to parse received data/);
      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/data', schema, cache, errorMessage: 'Request failed' }), [1, 2, 3]);
      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/data', schema, cache, errorMessage: 'Request failed' }), [1, 2, 3]);
      assert.equal(calls, 2);
    }
  );
});

test('PNG fetching accepts parameterized content types and validates signatures', async () => {
  const validPng = await new (await import('sharp')).default({ create: { width: 1, height: 1, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer();

  await withFetchStub(
    async url => {
      if (url.endsWith('/valid')) {
        return new Response(validPng, { status: 200, headers: { 'content-type': 'image/png; charset=binary' } });
      }
      return makePngResponse(new TextEncoder().encode('not a png'));
    },
    async () => {
      const bytes = await fetchPng('https://example.test/valid', 'PNG failed');
      assert.ok(bytes.length > 0);

      await assert.rejects(() => fetchPng('https://example.test/invalid', 'PNG failed'), /Invalid response type/);
    }
  );
});

test('network failures and HTTP errors are wrapped in DDNetError', async () => {
  await withFetchStub(
    async () => {
      throw new TypeError('network down');
    },
    async () => {
      await assert.rejects(
        () => fetchCachedJson({ url: 'https://example.test/network', schema: z.object({}), cache: new CacheManager('network', 1000), errorMessage: 'Request failed' }),
        error => error.name === 'DDNetError' && error.message === 'Request failed' && error.cause instanceof TypeError
      );
    }
  );

  await withFetchStub(
    async () => new Response('{}', { status: 503 }),
    async () => {
      await assert.rejects(
        () => fetchCachedJson({ url: 'https://example.test/http', schema: z.object({}), cache: new CacheManager('http', 1000), errorMessage: 'Request failed' }),
        error => error.name === 'DDNetError' && /HTTP 503/.test(error.message)
      );
    }
  );
});
