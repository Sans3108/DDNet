import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, makeMapData, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Map, Mapper, Player, ServerRegion, ServerType, getLatestFinishes } = mod;
const endpoints = await import('../dist/internal/endpoints.js');

test('endpoint helpers build exact ddnet.org and master URLs', () => {
  assert.equal(endpoints.playerWebsiteUrl('nameless tee'), 'https://ddnet.org/players/nameless-32-tee');
  assert.equal(endpoints.mapperWebsiteUrl('Fňokurka oo7'), 'https://ddnet.org/mappers/F-328-okurka-32-oo7');
  assert.equal(endpoints.playerDataUrl('nameless tee'), 'https://ddnet.org/players/?json2=nameless%20tee');
  assert.equal(endpoints.playerFinishedMapsUrl('nameless tee'), 'https://ddnet.org/players/?json=nameless%20tee');
  assert.equal(endpoints.playerSearchUrl('A+B'), 'https://ddnet.org/players/?query=A%2BB');
  assert.equal(endpoints.mapDataUrl('Kobra 4'), 'https://ddnet.org/maps/?json=Kobra%204');
  assert.equal(endpoints.mapDataUrl('Kobra 4', 'GER'), 'https://ddnet.org/maps/?json=Kobra%204&country=GER');
  assert.equal(endpoints.mapDataUrl('Kobra 4', null), 'https://ddnet.org/maps/?json=Kobra%204');
  assert.equal(endpoints.mapSearchUrl('A & B'), 'https://ddnet.org/maps/?query=A%20%26%20B');
  assert.equal(endpoints.mapperSearchUrl('Zerodin'), 'https://ddnet.org/maps/?qmapper=Zerodin');
  assert.equal(endpoints.latestFinishesUrl(), 'https://ddnet.org/maps/?latest=1');
  assert.equal(endpoints.latestFinishesUrl({ region: 'GER', serverType: 'Novice' }), 'https://ddnet.org/maps/?latest=1&country=GER&server=Novice');
});

test('resolvePlayerInput normalizes names, slugs and API URLs', () => {
  assert.equal(endpoints.resolvePlayerInput('Sans3108'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('https://ddnet.org/players/Sans3108'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('https://ddnet.org/players/Sans3108/'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('https://ddnet.org/players/nameless-32-tee'), 'https://ddnet.org/players/?json2=nameless%20tee');
  assert.equal(endpoints.resolvePlayerInput('https://ddnet.org/players/?json2=nameless%20tee'), 'https://ddnet.org/players/?json2=nameless%20tee');
  assert.equal(endpoints.resolvePlayerInput('http://ddnet.org/players/Sans3108'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('https://www.ddnet.org/players/Sans3108'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('http://www.ddnet.org/players/nameless-32-tee/'), 'https://ddnet.org/players/?json2=nameless%20tee');
  assert.equal(endpoints.resolvePlayerInput('https://www.ddnet.org/players/?json2=Sans3108'), 'https://ddnet.org/players/?json2=Sans3108');
  assert.equal(endpoints.resolvePlayerInput('https://example.com/other'), 'https://ddnet.org/players/?json2=https%3A%2F%2Fexample.com%2Fother');
});

test('mapWebsiteUrlWithRegion adds or replaces the region path segment', () => {
  assert.equal(endpoints.mapWebsiteUrlWithRegion('https://ddnet.org/maps/Kobra-32-4', 'GER'), 'https://ddnet.org/maps/ger/Kobra-32-4');
  assert.equal(endpoints.mapWebsiteUrlWithRegion('https://ddnet.org/maps/ger/Kobra-32-4', 'FRA'), 'https://ddnet.org/maps/fra/Kobra-32-4');
  assert.equal(endpoints.mapWebsiteUrlWithRegion('https://ddnet.org/maps/ger/Kobra-32-4?x=1', 'OLD'), 'https://ddnet.org/maps/old/Kobra-32-4?x=1');
  assert.equal(endpoints.mapWebsiteUrlWithRegion('https://ddnet.org/other/path', 'GER'), 'https://ddnet.org/other/path');
});

test('search and helper methods call the exact upstream endpoints', async () => {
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
      const playerResults = await Player.search('Sans3108', { force: true });
      assert.deepEqual(
        playerResults.map(({ name, points }) => ({ name, points })),
        [{ name: 'Sans3108', points: 123 }]
      );
      assert.equal(typeof playerResults[0].toPlayer, 'function');

      const fakePlayer = Object.create(Player.prototype);
      fakePlayer.name = 'Nameless Tee';
      assert.deepEqual(await fakePlayer.finishedMapNames({ force: true }), ['Kobra 4', 'Sunny Side Up']);

      const mapResults = await Map.search('Kobra', { rankSource: null, force: true });
      assert.equal(mapResults[0].name, 'Kobra 4');
      assert.equal(mapResults[0].mappers[0].name, 'Zerodin');

      const mapperResults = await Mapper.search('Zerodin', { force: true });
      assert.deepEqual(
        mapperResults.map(mapper => [mapper.name, mapper.mapCount]),
        [['Zerodin', 5]]
      );

      const latest = await getLatestFinishes({ region: ServerRegion.GER, serverType: ServerType.novice });
      assert.deepEqual(latest, []);

      assert.deepEqual(requests, ['https://ddnet.org/players/?query=Sans3108', 'https://ddnet.org/players/?json=Nameless%20Tee', 'https://ddnet.org/maps/?query=Kobra', 'https://ddnet.org/maps/?qmapper=Zerodin', 'https://ddnet.org/maps/?latest=1&country=GER&server=Novice']);
    }
  );
});

test('empty search values return empty arrays without issuing requests', async () => {
  await withFetchStub(
    async () => {
      throw new Error('fetch should not be called');
    },
    async requests => {
      assert.deepEqual(await Player.search(''), []);
      assert.deepEqual(await Map.search(''), []);
      assert.deepEqual(await Mapper.search(''), []);
      assert.deepEqual(requests, []);
    }
  );
});

test('class entry points request the exact documented URLs', async () => {
  const playerData = makePlayerData({ player: 'Sans3108' });
  const mapData = makeMapData();

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json2=')) return makeJsonResponse(playerData);
      if (url.startsWith('https://ddnet.org/maps/?json=')) return makeJsonResponse(mapData);
      if (url === 'https://ddnet.org/releases/maps.json') {
        return makeJsonResponse([
          {
            name: 'Kobra 4',
            website: 'https://ddnet.org/maps/Kobra-32-4',
            thumbnail: 'th',
            web_preview: 'preview',
            type: 'Novice',
            points: 4,
            difficulty: 4,
            mapper: 'Zerodin',
            release: '2015-08-02 19:59'
          }
        ]);
      }
      if (url === 'https://info.ddnet.org/info') {
        return makeJsonResponse({
          'servers': [],
          'communities': [],
          'community-icons-download-url': 'https://info.ddnet.org/icons',
          'news': 'news',
          'map-download-url': 'https://maps.ddnet.org',
          'location': 'eu',
          'version': '20.2',
          'stun-servers-ipv6': [],
          'stun-servers-ipv4': [],
          'warn-pnglite-incompatible-images': false
        });
      }
      if (url === 'https://ddnet.org/status/json/stats.json') {
        return makeJsonResponse({ servers: [], updated: 123 });
      }
      return makeJsonResponse({});
    },
    async () => {
      await Player.new('https://ddnet.org/players/Sans3108', { force: true });
      await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', { force: true });
      await mod.Releases.new({ force: true });
      await mod.Info.new({ force: true });
      await mod.ServerStatuses.new();
    }
  );
});
