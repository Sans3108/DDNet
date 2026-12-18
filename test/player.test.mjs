import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeJsonResponse, makeMapData, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, DeletedRank, Finish, Map, MapStatsBase, Player, ServerRegion, ServerType, timeString } = mod;

const coroFixture = await loadFixture('player-coro.json');
const deletedRanksFixture = await loadFixture('deleted-ranks-sample.json');
const playerSearchFixture = await loadFixture('player-search.json');
const finishedMapNamesFixture = await loadFixture('player-finished-maps-coro.json');

test('Player.new parses the recorded live player payload into the full object graph', async () => {
  await Player.clearCache();
  await withFetchStub(
    async () => makeJsonResponse(coroFixture),
    async requests => {
      const player = await Player.new('Coro', { force: true });
      assert.deepEqual(requests, ['https://ddnet.org/players/?json2=Coro']);

      assert.equal(player.name, coroFixture.player);
      assert.equal(player.url, 'https://ddnet.org/players/Coro');
      assert.equal(player.totalCompletionistPoints, coroFixture.points.total);
      assert.deepEqual(player.globalLeaderboard.completionist, { placement: coroFixture.points.rank, points: coroFixture.points.points });
      assert.equal(player.globalLeaderboard.completionistLastYear, null);
      assert.equal(player.globalLeaderboard.completionistLastMonth, null);
      assert.equal(player.globalLeaderboard.completionistLastWeek, null);
      assert.equal(player.globalLeaderboard.rank, null);
      assert.equal(player.globalLeaderboard.team, null);
      assert.equal(player.favoriteServer, ServerRegion[coroFixture.favorite_server.server] ?? ServerRegion.UNK);

      assert.equal(player.finishes.first.mapName, coroFixture.first_finish.map);
      assert.equal(player.finishes.first.timeSeconds, coroFixture.first_finish.time);
      assert.equal(player.finishes.first.timestamp, coroFixture.first_finish.timestamp * 1000);
      assert.equal(player.finishes.first.rank, null);
      assert.equal(player.finishes.first.region, ServerRegion.UNK);
      assert.equal(player.finishes.first.mapType, null);
      assert.equal(player.finishes.first.visibleName, null);
      assert.equal(player.finishes.first.players[0].name, 'Coro');
      assert.deepEqual(player.finishes.first.players[0], { name: 'Coro', toPlayer: player.finishes.first.players[0].toPlayer });

      assert.equal(player.finishes.recent.length, coroFixture.last_finishes.length);
      coroFixture.last_finishes.forEach((raw, index) => {
        const finish = player.finishes.recent[index];
        assert.equal(finish.mapName, raw.map);
        assert.equal(finish.timeSeconds, raw.time);
        assert.equal(finish.timeString, timeString(raw.time));
        assert.equal(finish.timestamp, raw.timestamp * 1000);
        assert.equal(finish.rank, null);
        assert.equal(finish.mapType, raw.type);
        assert.equal(finish.region, ServerRegion[raw.country] ?? ServerRegion.UNK);
        assert.equal(finish.visibleName, null);
      });

      assert.equal(player.favoritePartners.length, coroFixture.favorite_partners.length);
      assert.deepEqual(
        player.favoritePartners.map(partner => [partner.name, partner.finishCount]),
        coroFixture.favorite_partners.map(partner => [partner.name, partner.finishes])
      );

      for (const serverType of Object.values(ServerType).filter(type => type !== ServerType.unknown)) {
        const stats = player.serverTypes[serverType];
        assert.ok(stats instanceof mod.ServerStats);
        assert.equal(stats.name, serverType);
        assert.equal(stats.totalCompletionistPoints, coroFixture.types[serverType].points.total);
        assert.equal(stats.maps.length, Object.keys(coroFixture.types[serverType].maps).length);
      }

      const completedEntries = Object.values(coroFixture.types)
        .flatMap(type => Object.values(type.maps))
        .filter(map => map.finishes > 0);
      const uncompletedEntries = Object.values(coroFixture.types)
        .flatMap(type => Object.values(type.maps))
        .filter(map => map.finishes === 0);
      assert.ok(completedEntries.length > 0);
      assert.ok(uncompletedEntries.length > 0);

      const completed = player.allMapStats.find(stats => mod.isCompletedMapStats(stats));
      const uncompleted = player.allMapStats.find(stats => mod.isUncompletedMapStats(stats));
      assert.ok(completed instanceof mod.CompletedMapStats);
      assert.ok(uncompleted instanceof mod.UncompletedMapStats);
      assert.equal(uncompleted.finishCount, 0);
      assert.equal(completed.finishCount, completedEntries.find(entry => entry.finishes === completed.finishCount)?.finishes);
      assert.equal(completed.bestTimeString, timeString(completed.bestTimeSeconds));
      assert.equal(typeof completed.firstFinishTimestamp, 'number');
      assert.equal(
        player.allMapStats.length,
        Object.values(coroFixture.types).reduce((sum, type) => sum + Object.keys(type.maps).length, 0)
      );

      assert.equal(player.activity.length, coroFixture.activity.length);
      assert.equal(player.activity[0].timestamp, new Date(coroFixture.activity[0].date).getTime());
      assert.equal(player.activity[0].hours, coroFixture.activity[0].hours_played);
      assert.equal(player.hoursPlayedPast365Days, coroFixture.hours_played_past_365_days);
      assert.deepEqual(player.deletedRanks, []);
      assert.equal(player.toString(), '[Coro](https://ddnet.org/players/Coro)');
    }
  );
});

test('Player.new converts deleted rank records with timestamps, regions and transitions', async () => {
  const fixture = makePlayerData({
    player: 'Deleted Player',
    deleted_ranks: deletedRanksFixture
  });

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json2=')) return makeJsonResponse(fixture);
      if (url.startsWith('https://ddnet.org/maps/?json=')) return makeJsonResponse(makeMapData());
      return makeJsonResponse({});
    },
    async () => {
      const player = await Player.new('Deleted Player', { force: true });
      assert.equal(player.deletedRanks.length, deletedRanksFixture.length);
      const deleted = player.deletedRanks[0];
      assert.ok(deleted instanceof DeletedRank);
      assert.equal(deleted.mapName, deletedRanksFixture[0].map);
      assert.equal(deleted.timeSeconds, deletedRanksFixture[0].time);
      assert.equal(deleted.timeString, timeString(deletedRanksFixture[0].time));
      assert.equal(deleted.timestamp, deletedRanksFixture[0].timestamp * 1000);
      assert.equal(deleted.region, ServerRegion[deletedRanksFixture[0].country]);
      assert.equal(deleted.deletedAtTimestamp, deletedRanksFixture[0].deleted_at * 1000);
      assert.equal(deleted.toString(), `${deleted.mapName} | ${deleted.timeString}`);

      const map = await deleted.toMap({ rankSource: ServerRegion.GER });
      assert.ok(map instanceof Map);
      assert.equal(map.rankSource, ServerRegion.GER);
    }
  );
});

test('Player.new handles unranked players, legacy missing fields, null finish types and stat guards', async () => {
  const types = makeTypesForTest();
  const data = makePlayerData({
    player: 'Fresh Player',
    points: { rank: null, total: 25 },
    points_last_year: { rank: 12, points: 34 },
    team_rank: { rank: 5, points: 6 },
    rank: { rank: 7, points: 8 },
    points_last_month: { rank: 9, points: 10 },
    points_last_week: { rank: 11, points: 12 },
    favorite_server: { server: 'OLD' },
    last_finishes: [
      { timestamp: 100, map: 'Map A', time: 12.3, country: 'ZZZ', type: null },
      { timestamp: 200, map: 'Map B', time: 23.4, country: 'GER' }
    ],
    types
  });
  delete data.points_last_year;
  delete data.deleted_ranks;

  await withFetchStub(
    async () => makeJsonResponse(makePlayerDataWithOverrides(data)),
    async () => {
      const player = await Player.new('Fresh Player', { force: true });

      assert.equal(player.globalLeaderboard.completionist, null);
      assert.equal(player.globalLeaderboard.completionistLastYear, null);
      assert.deepEqual(player.globalLeaderboard.completionistLastMonth, { placement: 9, points: 10 });
      assert.deepEqual(player.globalLeaderboard.completionistLastWeek, { placement: 11, points: 12 });
      assert.deepEqual(player.globalLeaderboard.rank, { placement: 7, points: 8 });
      assert.deepEqual(player.globalLeaderboard.team, { placement: 5, points: 6 });
      assert.equal(player.totalCompletionistPoints, 25);
      assert.equal(player.favoriteServer, ServerRegion.OLD);
      assert.equal(player.finishes.recent[0].mapType, ServerType.unknown);
      assert.equal(player.finishes.recent[0].region, ServerRegion.UNK);
      assert.equal(player.finishes.recent[1].mapType, ServerType.unknown);
      assert.equal(player.finishes.recent[1].region, ServerRegion.GER);
      assert.deepEqual(player.deletedRanks, []);

      const completed = player.serverTypes.Novice.maps[0];
      const uncompleted = player.serverTypes.Novice.maps[1];
      assert.ok(mod.isCompletedMapStats(completed));
      assert.ok(mod.isUncompletedMapStats(uncompleted));
      assert.equal(completed.placement, 3);
      assert.equal(completed.teamRank, 2);
      assert.equal(completed.finishCount, 4);
      assert.equal(completed.firstFinishTimestamp, 1_000_000);
      assert.equal(uncompleted.teamRank, undefined);
      assert.equal(uncompleted.finishCount, 0);
      assert.equal(player.serverTypes.Moderate.name, ServerType.moderate);
      assert.equal(player.serverTypes.Moderate.maps.length, 0);
    }
  );
});

function makeTypesForTest() {
  return Object.fromEntries(
    ['Novice', 'Moderate', 'Brutal', 'Insane', 'Dummy', 'DDmaX.Easy', 'DDmaX.Next', 'DDmaX.Pro', 'DDmaX.Nut', 'Oldschool', 'Solo', 'Race', 'Fun', 'Event'].map(type => [
      type,
      {
        points: { rank: type === 'Novice' ? 50 : null, ...(type === 'Novice' ? { points: 99 } : {}), total: 100 },
        team_rank: { rank: null },
        rank: { rank: null },
        maps:
          type === 'Novice' ?
            {
              'Map A': {
                points: 4,
                total_finishes: 100,
                finishes: 4,
                rank: 3,
                time: 123.45,
                first_finish: 1000,
                team_rank: 2
              },
              'Map B': {
                points: 4,
                total_finishes: 100,
                finishes: 0
              }
            }
          : {}
      }
    ])
  );
}

function makePlayerDataWithOverrides(overrides) {
  return overrides;
}

test('Player.new throws typed NOT_FOUND for the upstream empty-object response and does not cache it', async () => {
  await Player.clearCache();
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse({});
    },
    async requests => {
      for (let i = 0; i < 2; i++) {
        await assert.rejects(
          () => Player.new('Missing Player'),
          error => error instanceof DDNetError && error.code === 'NOT_FOUND' && error.status === undefined && error.url === 'https://ddnet.org/players/?json2=Missing%20Player' && /Player "Missing Player" was not found on ddnet.org\./.test(error.message)
        );
      }
      assert.equal(calls, 2);
      assert.equal(requests.length, 2);
    }
  );
});

test('Player.new surfaces SCHEMA, HTTP and NETWORK errors with context', async () => {
  await Player.clearCache();

  await withFetchStub(
    async () => makeJsonResponse({ player: 42 }),
    async () => {
      await assert.rejects(
        () => Player.new('Bad Schema', { force: true }),
        error => error instanceof DDNetError && error.code === 'SCHEMA' && error.url === 'https://ddnet.org/players/?json2=Bad%20Schema' && error.cause?.name === 'ZodError'
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({ message: 'no' }, 503, 'Service Unavailable'),
    async () => {
      await assert.rejects(
        () => Player.new('HTTP Fail', { force: true }),
        error => error.code === 'HTTP' && error.status === 503 && error.url === 'https://ddnet.org/players/?json2=HTTP%20Fail'
      );
    }
  );

  await withFetchStub(
    async () => {
      throw new TypeError('offline');
    },
    async () => {
      await assert.rejects(
        () => Player.new('Network Fail', { force: true }),
        error => error.code === 'NETWORK' && error.cause instanceof TypeError
      );
    }
  );
});

test('Player.new caches responses, shares URL cache keys and honors force', async () => {
  await Player.clearCache();
  let calls = 0;
  const fixture = makePlayerData({ player: 'Cached Player' });

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse(fixture);
    },
    async requests => {
      await Player.new('Cached Player');
      await Player.new('https://ddnet.org/players/Cached-32-Player');
      assert.equal(calls, 1);
      await Player.new('Cached Player', { force: true });
      assert.equal(calls, 2);
      assert.deepEqual(requests, ['https://ddnet.org/players/?json2=Cached%20Player', 'https://ddnet.org/players/?json2=Cached%20Player']);
    }
  );

  await Player.clearCache();
});

test('Player.search returns arrays, supports closures, cache bypass and reports empty results as []', async () => {
  await Player.clearCache();
  const requestsSeen = [];

  await withFetchStub(
    async url => {
      if (url === 'https://ddnet.org/players/?query=Coro') return makeJsonResponse(playerSearchFixture);
      if (url === 'https://ddnet.org/players/?query=nobody') return makeJsonResponse([]);
      if (url.startsWith('https://ddnet.org/players/?json2=')) {
        const name = decodeURIComponent(url.split('json2=')[1]);
        return makeJsonResponse(makePlayerData({ player: name }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const results = await Player.search('Coro', { force: true });
      assert.equal(results.length, playerSearchFixture.length);
      assert.deepEqual(requestsSeen, []);
      assert.deepEqual(
        results.map(({ name, points }) => ({ name, points })),
        playerSearchFixture.map(({ name, points }) => ({ name, points }))
      );
      assert.equal(typeof results[0].toPlayer, 'function');
      const fetched = await results[0].toPlayer({ force: true });
      assert.equal(fetched.name, playerSearchFixture[0].name);
      assert.equal(requests.at(-1), `https://ddnet.org/players/?json2=${encodeURIComponent(playerSearchFixture[0].name)}`);

      const cached = await Player.search('Coro');
      assert.equal(cached.length, playerSearchFixture.length);
      const requestsBeforeForce = requests.length;
      await Player.search('Coro');
      assert.equal(requests.length, requestsBeforeForce);
      await Player.search('Coro', { force: true });
      assert.equal(requests.length, requestsBeforeForce + 1);

      assert.deepEqual(await Player.search('nobody'), []);
      assert.deepEqual(await Player.search(''), []);
    }
  );

  await assert.rejects(
    () =>
      withFetchStub(
        async () => makeJsonResponse([{ name: 'OnlyName' }]),
        async () => await Player.search('bad', { force: true })
      ),
    error => error.code === 'SCHEMA' && /player search/.test(error.message)
  );
});

test('Player.finishedMapNames returns names and caches them by player', async () => {
  await Player.clearCache();
  await withFetchStub(
    async () => makeJsonResponse(finishedMapNamesFixture),
    async requests => {
      const player = Object.create(Player.prototype);
      player.name = 'Coro';

      assert.deepEqual(await player.finishedMapNames({ force: true }), finishedMapNamesFixture);
      assert.deepEqual(await player.finishedMapNames(), finishedMapNamesFixture);
      assert.deepEqual(await player.finishedMapNames(), finishedMapNamesFixture);
      assert.equal(requests.filter(url => url === 'https://ddnet.org/players/?json=Coro').length, 1);
      assert.deepEqual(await player.finishedMapNames({ force: true }), finishedMapNamesFixture);
      assert.equal(requests.filter(url => url === 'https://ddnet.org/players/?json=Coro').length, 2);
    }
  );

  await Player.clearCache();
});

test('Player.finishedMaps fetches maps with bounded concurrency, preserves order and reuses Map cache', async () => {
  await Player.clearCache();
  await Map.clearCache();
  const names = ['Map A', 'Map B', 'Map C', 'Map D', 'Map E'];
  let inFlight = 0;
  let maxInFlight = 0;

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json=')) return makeJsonResponse(names);
      if (url.startsWith('https://ddnet.org/maps/?json=')) {
        const mapName = decodeURIComponent(new URL(url).searchParams.get('json'));
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise(resolve => setTimeout(resolve, mapName === 'Map A' ? 30 : 5));
        inFlight--;
        return makeJsonResponse(makeMapData({ name: mapName, website: `https://ddnet.org/maps/${mapName.replaceAll(' ', '-32-')}` }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const player = Object.create(Player.prototype);
      player.name = 'Coro';

      const maps = await player.finishedMaps({ rankSource: ServerRegion.GER, concurrency: 2, force: true });
      assert.deepEqual(
        maps.map(map => map.name),
        names
      );
      assert.ok(maps.every(map => map instanceof Map));
      assert.ok(maps.every(map => map.rankSource === ServerRegion.GER));
      assert.ok(maxInFlight <= 2);
      assert.equal(requests.filter(url => url.includes('/maps/?json=')).length, names.length);

      const mapRequestsBefore = requests.filter(url => url.includes('/maps/?json=')).length;
      const cachedMaps = await player.finishedMaps({ rankSource: ServerRegion.GER, concurrency: 3 });
      assert.deepEqual(
        cachedMaps.map(map => map.name),
        names
      );
      assert.equal(requests.filter(url => url.includes('/maps/?json=')).length, mapRequestsBefore);
      assert.ok(requests.includes('https://ddnet.org/maps/?json=Map%20A&country=GER'));

      const beforeInvalid = requests.length;
      await assert.rejects(
        () => player.finishedMaps({ concurrency: 0 }),
        error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
      );
      assert.equal(requests.length, beforeInvalid);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse([]),
    async () => {
      const player = Object.create(Player.prototype);
      player.name = 'Empty';
      assert.deepEqual(await player.finishedMaps(), []);
    }
  );

  await Map.clearCache();
  await Player.clearCache();
});

test('Player.finishedMaps fails fast on the first map error and stops scheduling new map requests', async () => {
  await Player.clearCache();
  await Map.clearCache();
  const names = ['Map A', 'Map B', 'Map C', 'Map D'];

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json=')) return makeJsonResponse(names);
      if (url.includes('json=Map%20B')) return makeJsonResponse({}, 503, 'Down');
      if (url.startsWith('https://ddnet.org/maps/?json=')) {
        await new Promise(resolve => setTimeout(resolve, 15));
        const mapName = decodeURIComponent(new URL(url).searchParams.get('json'));
        return makeJsonResponse(makeMapData({ name: mapName, website: `https://ddnet.org/maps/${mapName.replaceAll(' ', '-32-')}` }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const player = Object.create(Player.prototype);
      player.name = 'Fail Player';

      await assert.rejects(
        () => player.finishedMaps({ concurrency: 2 }),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && error.url.includes('Map%20B')
      );

      await new Promise(resolve => setTimeout(resolve, 40));
      const mapRequests = requests.filter(url => url.includes('/maps/?json=')).sort();
      assert.deepEqual(mapRequests, ['https://ddnet.org/maps/?json=Map%20A', 'https://ddnet.org/maps/?json=Map%20B']);

      // Map A was already in flight and still populated the Map cache.
      const cachedMapA = await Map.new('Map A');
      assert.equal(cachedMapA.name, 'Map A');
    }
  );

  await Map.clearCache();
  await Player.clearCache();
});

test('Player.refresh mutates the instance and preserves error metadata on failure', async () => {
  await Player.clearCache();
  let call = 0;

  await withFetchStub(
    async () => {
      call++;
      return makeJsonResponse(
        makePlayerData({
          player: 'Refresher',
          points: call === 1 ? { rank: 1, points: 10, total: 100 } : { rank: 2, points: 20, total: 200 }
        })
      );
    },
    async requests => {
      const player = await Player.new('Refresher');
      assert.equal(player.globalLeaderboard.completionist.points, 10);
      const same = await player.refresh();
      assert.equal(same, player);
      assert.equal(player.globalLeaderboard.completionist.points, 20);
      assert.equal(player.totalCompletionistPoints, 200);
      assert.equal(requests.length, 2);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({}, 503, 'Down'),
    async () => {
      await assert.rejects(
        () => playerRefreshWithStub(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && error.url === 'https://ddnet.org/players/?json2=Refresh%20Fail' && /Failed to refresh player "Refresh Fail":/.test(error.message)
      );
    }
  );
});

async function playerRefreshWithStub() {
  await Player.clearCache();
  const player = Object.create(Player.prototype);
  player.name = 'Refresh Fail';
  return await player.refresh();
}

test('Player transitions use options objects and preserve rankSource/force', async () => {
  await Player.clearCache();
  await Map.clearCache();
  const fixture = makePlayerData({
    player: 'Transition Player',
    last_finishes: [{ timestamp: 100, map: 'Map A', time: 12, country: 'GER', type: 'Novice' }],
    favorite_partners: [{ name: 'Partner', finishes: 3 }],
    types: makeTypesForTransition()
  });

  function makeTypesForTransition() {
    const base = makeTypesForTest();
    base.Novice.maps = {
      'Map A': { points: 4, total_finishes: 1, finishes: 0 }
    };
    return base;
  }
  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json2=')) return makeJsonResponse(fixture);
      if (url.startsWith('https://ddnet.org/maps/?json=')) {
        return makeJsonResponse(makeMapData({ name: 'Map A' }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const player = await Player.new('Transition Player', { force: true });
      const recent = player.finishes.recent[0];
      assert.ok(recent instanceof Finish);
      const mapFromFinish = await recent.toMap({ rankSource: ServerRegion.FRA, force: true });
      assert.equal(mapFromFinish.name, 'Map A');
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?json=Map%20A&country=FRA');

      const mapFromStats = await player.allMapStats[0].toMap({ rankSource: ServerRegion.GER });
      assert.ok(mapFromStats instanceof Map);
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?json=Map%20A&country=GER');

      const partner = player.favoritePartners[0];
      assert.equal(partner.toString(), `[Partner](https://ddnet.org/players/Partner)`);
      await partner.toPlayer({ force: true });
      assert.equal(requests.at(-1), 'https://ddnet.org/players/?json2=Partner');
      assert.match(recent.toString(), /Transition Player \| 00:12/);
    }
  );

  await Player.clearCache();
  await Map.clearCache();
});
