import { test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { importDDNet } from './helpers.mjs';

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

async function withAxiosData(data, fn) {
  const originalGet = axios.get;
  axios.get = async () => ({ data, headers: {} });

  try {
    return await fn();
  } finally {
    axios.get = originalGet;
  }
}

test('Player.new supports unranked players with a null completionist rank', async () => {
  await withAxiosData(makePlayerData({ rank: null, total: 0 }), async () => {
    const player = await Player.new('New Player', true);

    assert.equal(player.name, 'New Player');
    assert.equal(player.globalLeaderboard.completionist, null);
    assert.equal(player.totalCompletionistPoints, 0);
  });

  await withAxiosData(makePlayerData({ rank: 10, points: 50, total: 100 }), async () => {
    const player = await Player.new('New Player', true);

    assert.deepEqual(player.globalLeaderboard.completionist, { placement: 10, points: 50 });
  });
});

test('Map.search accepts query results without a mapper field', async () => {
  const results = [{ name: 'Encore', type: 'Oldschool' }];

  await withAxiosData(results, async () => {
    const found = await Map.search('Unknown Mapper', null, true);

    assert.equal(found?.length, 1);
    assert.equal(found?.[0].name, 'Encore');
    assert.equal(found?.[0].mappers[0].name, 'Unknown Mapper');
    assert.equal(found?.[0].type, 'Oldschool');
  });
});

test('Mapper.search returns null for an empty result', async () => {
  await withAxiosData([], async () => {
    assert.equal(await Mapper.search('definitely-no-such-mapper', true), null);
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

  await withAxiosData([release], async () => {
    const releases = await Releases.new(true);

    assert.equal(releases.maps.length, 1);
    assert.equal(releases.maps[0].name, 'Incomplete Release');
    assert.equal(releases.maps[0].width, 0);
    assert.equal(releases.maps[0].height, 0);
    assert.deepEqual(releases.maps[0].tiles, []);
    assert.equal(releases.maps[0].releasedTimestamp, null);
  });
});
