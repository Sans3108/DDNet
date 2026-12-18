import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeMapData, makePlayerData } from './helpers.mjs';

const { mod } = await importDDNet();
const { _Schema_info, _Schema_maps_json, _Schema_maps_latest, _Schema_maps_qmapper, _Schema_maps_query, _Schema_players_json, _Schema_players_json2, _Schema_players_query, _Schema_releases, _Schema_status } = mod;

const coroFixture = await loadFixture('player-coro.json');
const mapFixture = await loadFixture('map-kobra4.json');
const latestFixture = await loadFixture('latest-finishes-sample.json');
const mapSearchFixture = await loadFixture('map-search.json');
const mapperSearchFixture = await loadFixture('mapper-search.json');
const playerSearchFixture = await loadFixture('player-search.json');
const finishedMapsFixture = await loadFixture('player-finished-maps-coro.json');
const infoFixture = await loadFixture('info.json');
const releasesFixture = await loadFixture('releases-sample.json');
const statusFixture = await loadFixture('status.json');

test('all public zod schemas parse recorded live fixtures', () => {
  assert.equal(_Schema_players_json2.parse(coroFixture).player, 'Coro');
  assert.deepEqual(_Schema_players_json.parse(finishedMapsFixture), finishedMapsFixture);
  assert.equal(_Schema_players_query.parse(playerSearchFixture).length, playerSearchFixture.length);
  assert.equal(_Schema_maps_json.parse(mapFixture).name, 'Kobra 4');
  assert.equal(_Schema_maps_latest.parse(latestFixture).length, latestFixture.length);
  assert.equal(_Schema_maps_query.parse(mapSearchFixture).length, mapSearchFixture.length);
  assert.equal(_Schema_maps_qmapper.parse(mapperSearchFixture).length, 1);
  assert.equal(_Schema_info.parse(infoFixture).version, infoFixture.version);
  assert.equal(_Schema_releases.parse(releasesFixture).length, releasesFixture.length);
  assert.equal(_Schema_status.parse(statusFixture).servers.length, statusFixture.servers.length);
});

test('player schema supplies defaults for points_last_year/deleted_ranks and accepts nullable finish types', () => {
  const data = makePlayerData({
    last_finishes: [{ timestamp: 1, map: 'Map', time: 2, country: 'GER', type: null }]
  });
  delete data.points_last_year;
  delete data.deleted_ranks;

  const parsed = _Schema_players_json2.parse(data);
  assert.deepEqual(parsed.points_last_year, { rank: null });
  assert.deepEqual(parsed.deleted_ranks, []);
  assert.equal(parsed.last_finishes[0].type, null);

  const noType = makePlayerData({
    last_finishes: [{ timestamp: 1, map: 'Map', time: 2, country: 'GER' }]
  });
  assert.equal(_Schema_players_json2.parse(noType).last_finishes[0].type, undefined);

  assert.equal(_Schema_players_json2.safeParse({ player: 42 }).success, false);
  assert.equal(_Schema_players_json.safeParse([1]).success, false);
  assert.equal(_Schema_players_query.safeParse([{ name: 'A' }]).success, false);
});

test('map schemas accept average_time or median_time and optional metadata', () => {
  assert.equal(_Schema_maps_json.safeParse(makeMapData({ median_time: 42.5 })).success, true);
  assert.equal(_Schema_maps_json.safeParse(makeMapData({ average_time: 42.5 })).success, true);
  assert.equal(_Schema_maps_json.safeParse(makeMapData({ tiles: [1] })).success, false);
  assert.equal(_Schema_maps_json.safeParse({}).success, false);

  const noVisible = [{ timestamp: 1, map: 'M', name: 'N', time: 2, server: 'GER' }];
  assert.equal(_Schema_maps_latest.parse(noVisible)[0].visible_name, undefined);
  assert.equal(_Schema_maps_latest.safeParse([{ timestamp: 1 }]).success, false);

  assert.equal(_Schema_maps_query.parse([{ name: 'Map', type: 'Novice' }])[0].mapper, 'Unknown Mapper');
  assert.equal(_Schema_maps_qmapper.safeParse([{ mapper: 'A', num_maps: '1' }]).success, false);
});

test('info schema tolerates omitted fields and contact_urls while defaulting lists and flags', () => {
  const minimal = _Schema_info.parse({ 'community-icons-download-url': 'https://info.ddnet.org/icons' });
  assert.deepEqual(minimal.servers, []);
  assert.deepEqual(minimal.communities, []);
  assert.equal(minimal.news, undefined);
  assert.deepEqual(minimal['stun-servers-ipv4'], []);
  assert.equal(minimal['warn-pnglite-incompatible-images'], false);

  const withCommunity = _Schema_info.parse({
    'community-icons-download-url': 'https://info.ddnet.org/icons',
    'communities': [
      {
        id: 'x',
        name: 'X',
        has_finishes: false,
        icon: { sha256: 'a', url: 'https://example.com/a.png' }
      }
    ]
  });
  assert.deepEqual(withCommunity.communities[0].contact_urls, []);
  assert.equal(_Schema_info.safeParse({}).success, false);
});

test('releases schema accepts entries without map metadata and rejects missing core fields', () => {
  const minimal = {
    name: 'Incomplete Release',
    website: 'https://ddnet.org/maps/Incomplete-32-Release',
    thumbnail: 'thumb',
    web_preview: 'preview',
    type: 'Novice',
    points: 1,
    difficulty: 1,
    mapper: 'Mapper',
    release: ''
  };
  const parsed = _Schema_releases.parse([minimal]);
  assert.equal(parsed[0].width, undefined);
  assert.equal(_Schema_releases.safeParse([{ ...minimal, points: '1' }]).success, false);
});

test('status schema normalizes numeric and string updated timestamps and keeps reload/optional fields', () => {
  const baseServer = {
    name: 'TEST',
    type: 'test.ddnet.org',
    host: '',
    location: 'Somewhere',
    online4: true,
    online6: false
  };

  const fromString = _Schema_status.parse({ servers: [baseServer], updated: '123.5' });
  assert.equal(fromString.updated, 123.5);
  assert.equal(fromString.reload, undefined);

  const fromNumber = _Schema_status.parse({ servers: [{ ...baseServer, uptime: 60 }], updated: 456, reload: true });
  assert.equal(fromNumber.updated, 456);
  assert.equal(fromNumber.reload, true);
  assert.equal(fromNumber.servers[0].uptime, 60);

  assert.equal(_Schema_status.safeParse({ servers: [], updated: 'soon' }).success, false);
  assert.equal(_Schema_status.safeParse({ servers: [], updated: '' }).success, false);
  assert.equal(_Schema_status.safeParse({ servers: [], updated: true }).success, false);
});
