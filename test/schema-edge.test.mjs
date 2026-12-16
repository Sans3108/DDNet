import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Map, Mapper, Player, Releases, ServerType } = mod;

function makePlayerData(points) {
  const types = Object.fromEntries(
    Object.values(ServerType)
      .filter(type => type !== ServerType.unknown)
      .map(type => [
        type,
        {
          points: { rank: null, total: 0 },
          team_rank: { rank: null },
          rank: { rank: null },
          maps: {}
        }
      ])
  );

  return {
    player: 'New Player',
    points,
    team_rank: { rank: null },
    rank: { rank: null },
    points_last_month: { rank: null },
    points_last_week: { rank: null },
    favorite_server: { server: 'GER' },
    first_finish: { timestamp: 1438531140, map: 'Kobra 4', time: 10 },
    last_finishes: [],
    favorite_partners: [],
    types,
    activity: [],
    hours_played_past_365_days: 0
  };
}

async function withData(data, fn) {
  return await withFetchStub(
    async () => makeJsonResponse(data),
    async requests => await fn(requests)
  );
}

test('Player.new supports unranked players with a null completionist rank', async () => {
  await withData(makePlayerData({ rank: null, total: 0 }), async requests => {
    const player = await Player.new('New Player', true);

    assert.deepEqual(requests, ['https://ddnet.org/players/?json2=New%20Player']);
    assert.equal(player.name, 'New Player');
    assert.equal(player.globalLeaderboard.completionist, null);
    assert.equal(player.totalCompletionistPoints, 0);
  });

  await withData(makePlayerData({ rank: 10, points: 50, total: 100 }), async () => {
    const player = await Player.new('New Player', true);

    assert.deepEqual(player.globalLeaderboard.completionist, { placement: 10, points: 50 });
  });
});

test('Map.search accepts query results without a mapper field', async () => {
  const results = [{ name: 'Encore', type: 'Oldschool' }];

  await withData(results, async requests => {
    const found = await Map.search('Unknown Mapper', null, true);

    assert.deepEqual(requests, ['https://ddnet.org/maps/?query=Unknown%20Mapper']);
    assert.equal(found?.length, 1);
    assert.equal(found?.[0].name, 'Encore');
    assert.equal(found?.[0].mappers[0].name, 'Unknown Mapper');
    assert.equal(found?.[0].type, 'Oldschool');
  });
});

test('Mapper.search returns null for an empty result', async () => {
  await withData([], async requests => {
    assert.equal(await Mapper.search('definitely-no-such-mapper', true), null);
    assert.deepEqual(requests, ['https://ddnet.org/maps/?qmapper=definitely-no-such-mapper']);
  });
});

test('Releases accepts entries without map metadata', async () => {
  const release = {
    name: 'Incomplete Release',
    website: 'https://ddnet.org/maps/Incomplete-32-Release',
    thumbnail: 'https://ddnet.org/ranks/maps/Incomplete_Release.png',
    web_preview: 'https://ddnet.org/mappreview/?map=Incomplete+Release',
    type: 'Novice',
    points: 1,
    difficulty: 1,
    mapper: 'Mapper',
    release: ''
  };

  await withData([release], async requests => {
    const releases = await Releases.new(true);

    assert.deepEqual(requests, ['https://ddnet.org/releases/maps.json']);
    assert.equal(releases.maps.length, 1);
    assert.equal(releases.maps[0].name, 'Incomplete Release');
    assert.equal(releases.maps[0].width, 0);
    assert.equal(releases.maps[0].height, 0);
    assert.deepEqual(releases.maps[0].tiles, []);
    assert.equal(releases.maps[0].releasedTimestamp, null);
  });
});
