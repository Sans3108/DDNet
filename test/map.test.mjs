import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeJsonResponse, makeMapData, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, Finish, Map, MaxFinish, Player, ServerRegion, ServerType, Tile, getLatestFinishes, timeString } = mod;

const kobraFixture = await loadFixture('map-kobra4.json');
const kobraGerFixture = await loadFixture('map-kobra4-ger.json');
const mapSearchFixture = await loadFixture('map-search.json');
const latestFixture = await loadFixture('latest-finishes-sample.json');

test('Map.new parses the recorded Kobra 4 payload into finishes, team finishes, max finishes and metadata', async () => {
  await Map.clearCache();
  await withFetchStub(
    async () => makeJsonResponse(kobraFixture),
    async requests => {
      const map = await Map.new('Kobra 4', { force: true });
      assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204']);

      assert.equal(map.name, kobraFixture.name);
      assert.equal(map.url, kobraFixture.website);
      assert.equal(map.thumbnailUrl, kobraFixture.thumbnail);
      assert.equal(map.webPreviewUrl, kobraFixture.web_preview);
      assert.equal(map.type, ServerType.novice);
      assert.equal(map.points, kobraFixture.points);
      assert.equal(map.difficulty, kobraFixture.difficulty);
      assert.deepEqual(
        map.mappers.map(mapper => mapper.name),
        kobraFixture.mapper.split(', ')
      );
      assert.equal(map.releasedTimestamp, kobraFixture.release * 1000);
      assert.equal(map.biggestTeam, kobraFixture.biggest_team);
      assert.equal(map.width, kobraFixture.width);
      assert.equal(map.height, kobraFixture.height);
      assert.deepEqual(
        map.tiles,
        kobraFixture.tiles.map(tile => (Object.values(Tile).includes(tile) ? tile : Tile.UNKNOWN_TILE))
      );
      assert.equal(map.rankSource, null);

      assert.equal(map.teamFinishes.length, kobraFixture.team_ranks.length);
      kobraFixture.team_ranks.forEach((rawRank, index) => {
        const finish = map.teamFinishes[index];
        assert.ok(finish instanceof Finish);
        assert.deepEqual(
          finish.players.map(player => player.name),
          rawRank.players
        );
        assert.deepEqual(finish.rank, { placement: rawRank.rank, points: kobraFixture.points });
        assert.equal(finish.timeSeconds, rawRank.time);
        assert.equal(finish.timeString, timeString(rawRank.time));
        assert.equal(finish.timestamp, rawRank.timestamp * 1000);
        assert.equal(finish.region, ServerRegion[rawRank.country] ?? ServerRegion.UNK);
        assert.equal(finish.mapType, ServerType.novice);
        assert.equal(finish.visibleName, null);
      });

      assert.equal(map.finishes.length, kobraFixture.ranks.length);
      kobraFixture.ranks.forEach((rawRank, index) => {
        const finish = map.finishes[index];
        assert.equal(finish.players[0].name, rawRank.player);
        assert.deepEqual(finish.rank, { placement: rawRank.rank, points: kobraFixture.points });
        assert.equal(finish.timeSeconds, rawRank.time);
        assert.equal(finish.region, ServerRegion[rawRank.country] ?? ServerRegion.UNK);
        assert.equal(finish.timestamp, rawRank.timestamp * 1000);
        assert.equal(finish.mapType, ServerType.novice);
      });

      assert.equal(map.maxFinishes.length, kobraFixture.max_finishes.length);
      kobraFixture.max_finishes.forEach((rawMax, index) => {
        const maxFinish = map.maxFinishes[index];
        assert.ok(maxFinish instanceof MaxFinish);
        assert.equal(maxFinish.rank, rawMax.rank);
        assert.equal(maxFinish.player, rawMax.player);
        assert.equal(maxFinish.count, rawMax.num);
        assert.equal(maxFinish.timeSeconds, rawMax.time);
        assert.equal(maxFinish.timeString, timeString(rawMax.time));
        assert.equal(maxFinish.minTimestamp, rawMax.min_timestamp * 1000);
        assert.equal(maxFinish.maxTimestamp, rawMax.max_timestamp * 1000);
        assert.equal(maxFinish.toString(), `${rawMax.player} | ${rawMax.num}`);
      });

      assert.equal(map.averageTimeSeconds, kobraFixture.average_time);
      assert.equal(map.averageTimeString, timeString(kobraFixture.average_time));
      assert.equal(map.firstFinishTimestamp, kobraFixture.first_finish * 1000);
      assert.equal(map.lastFinishTimestamp, kobraFixture.last_finish * 1000);
      assert.equal(map.finishCount, kobraFixture.finishes);
      assert.equal(map.finishersCount, kobraFixture.finishers);
      assert.equal(map.toString(), `[Kobra 4](${kobraFixture.website})`);
    }
  );
});

test('Map.new regional requests parse the recorded regional payload and canonicalize URLs', async () => {
  await Map.clearCache();
  await withFetchStub(
    async () => makeJsonResponse(kobraGerFixture),
    async requests => {
      const map = await Map.new('Kobra 4', { rankSource: ServerRegion.GER, force: true });
      assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204&country=GER']);
      assert.equal(map.rankSource, ServerRegion.GER);
      assert.equal(map.url, 'https://ddnet.org/maps/ger/Kobra-32-4');
      assert.equal(map.finishes.length, kobraGerFixture.ranks.length);
    }
  );
});

test('Map.new caches per URL and rank source, honors force, and reports NOT_FOUND without caching', async () => {
  await Map.clearCache();
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse(kobraFixture);
    },
    async requests => {
      await Map.new('Kobra 4');
      await Map.new('Kobra 4');
      assert.equal(calls, 1);
      await Map.new('Kobra 4', { rankSource: ServerRegion.GER });
      assert.equal(calls, 2);
      await Map.new('Kobra 4', { force: true });
      assert.equal(calls, 3);
      assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204&country=GER', 'https://ddnet.org/maps/?json=Kobra%204']);
    }
  );

  await Map.clearCache();
  calls = 0;
  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse({});
    },
    async () => {
      for (let i = 0; i < 2; i++) {
        await assert.rejects(
          () => Map.new('Missing Map'),
          error => error instanceof DDNetError && error.code === 'NOT_FOUND' && error.url === 'https://ddnet.org/maps/?json=Missing%20Map' && /Map "Missing Map" was not found on ddnet.org\./.test(error.message)
        );
      }
      assert.equal(calls, 2);
    }
  );
});

test('Map.new reports SCHEMA, HTTP and NETWORK failures with codes and context', async () => {
  await Map.clearCache();

  await withFetchStub(
    async () => makeJsonResponse({ name: 42 }),
    async () => {
      await assert.rejects(
        () => Map.new('Bad Map', { force: true }),
        error => error.code === 'SCHEMA' && error.url === 'https://ddnet.org/maps/?json=Bad%20Map' && error.cause?.name === 'ZodError'
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({}, 500, 'Server Error'),
    async () => {
      await assert.rejects(
        () => Map.new('HTTP Map', { force: true }),
        error => error.code === 'HTTP' && error.status === 500 && error.url.includes('HTTP%20Map')
      );
    }
  );

  await withFetchStub(
    async () => {
      throw new TypeError('offline');
    },
    async () => {
      await assert.rejects(
        () => Map.new('Network Map', { force: true }),
        error => error.code === 'NETWORK' && error.cause instanceof TypeError
      );
    }
  );
});

test('Map.new handles missing optional metadata, median_time fallback, unknown tiles and unknown types', async () => {
  await Map.clearCache();
  const data = makeMapData({
    name: 'Sparse Map',
    website: 'https://ddnet.org/maps/Sparse-32-Map',
    web_preview: 'preview',
    thumbnail: 'thumb',
    type: 'FutureType',
    mapper: '',
    tiles: ['DOOR', 'FUTURE_TILE', 'DOOR'],
    median_time: 123.45,
    team_ranks: [{ rank: 1, players: ['A', 'B'], time: 5, timestamp: 100, country: 'ZZZ' }],
    ranks: [{ rank: 1, player: 'A', time: 4, timestamp: 200, country: 'GER' }]
  });

  await withFetchStub(
    async () => makeJsonResponse(data),
    async () => {
      const map = await Map.new('Sparse Map', { force: true });
      assert.equal(map.type, ServerType.unknown);
      assert.equal(map.mappers.length, 0);
      assert.equal(map.releasedTimestamp, null);
      assert.deepEqual(map.tiles, [Tile.DOOR, Tile.UNKNOWN_TILE, Tile.DOOR]);
      assert.equal(map.averageTimeSeconds, 123.45);
      assert.equal(map.averageTimeString, timeString(123.45));
      assert.equal(map.firstFinishTimestamp, null);
      assert.equal(map.lastFinishTimestamp, null);
      assert.equal(map.finishCount, 0);
      assert.equal(map.finishersCount, 0);
      assert.equal(map.teamFinishes[0].region, ServerRegion.UNK);
      assert.equal(map.teamFinishes[0].mapType, ServerType.unknown);
      assert.equal(map.finishes[0].region, ServerRegion.GER);
    }
  );

  const noTimes = makeMapData({ name: 'No Times', average_time: undefined, median_time: undefined });
  await withFetchStub(
    async () => makeJsonResponse(noTimes),
    async () => {
      const map = await Map.new('No Times', { force: true });
      assert.equal(map.averageTimeSeconds, null);
      assert.equal(map.averageTimeString, null);
    }
  );

  const prefersAverage = makeMapData({ name: 'Both Times', average_time: 10, median_time: 20 });
  await withFetchStub(
    async () => makeJsonResponse(prefersAverage),
    async () => {
      const map = await Map.new('Both Times', { force: true });
      assert.equal(map.averageTimeSeconds, 10);
      assert.equal(map.averageTimeString, timeString(10));
    }
  );
});

test('Map.search returns arrays, supports options, closures and mapper defaults', async () => {
  await Map.clearCache();

  await withFetchStub(
    async url => {
      if (url === 'https://ddnet.org/maps/?query=Kobra') return makeJsonResponse(mapSearchFixture);
      if (url === 'https://ddnet.org/maps/?query=empty') return makeJsonResponse([]);
      if (url === 'https://ddnet.org/maps/?query=no-mapper') return makeJsonResponse([{ name: 'Encore', type: 'Oldschool' }]);
      if (url.startsWith('https://ddnet.org/maps/?json=')) return makeJsonResponse(makeMapData({ name: 'Kobra 4' }));
      if (url.startsWith('https://ddnet.org/maps/?latest=1')) return makeJsonResponse(latestFixture);
      if (url.startsWith('https://ddnet.org/players/?json2=')) {
        return makeJsonResponse(makePlayerData({ player: 'Zerodin' }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const results = await Map.search('Kobra', { rankSource: ServerRegion.GER, force: true });
      assert.equal(results.length, mapSearchFixture.length);
      assert.equal(results[0].name, mapSearchFixture[0].name);
      assert.equal(results[0].type, ServerType.novice);
      assert.equal(results[0].mappers[0].name, 'Zerodin');
      assert.equal(typeof results[0].toMap, 'function');
      assert.equal(typeof results[0].latestFinishes, 'function');

      const mapper = results[0].mappers[0];
      const mapperObj = mapper.toMapper();
      assert.equal(mapperObj.name, 'Zerodin');
      assert.equal(mapperObj.toString(), '[Zerodin](https://ddnet.org/mappers/Zerodin)');
      const player = await mapper.toPlayer({ force: true });
      assert.ok(player instanceof Player);

      const mapFromSearch = await results[0].toMap({ force: true });
      assert.equal(mapFromSearch.rankSource, ServerRegion.GER);
      assert.ok(requests.includes('https://ddnet.org/maps/?json=Kobra&country=GER'));

      const globalMap = await results[0].toMap({ rankSource: null, force: true });
      assert.equal(globalMap.rankSource, null);
      assert.ok(requests.includes('https://ddnet.org/maps/?json=Kobra'));

      const latestForMap = await results[0].latestFinishes();
      assert.equal(latestForMap.length, 0);

      const cached = await Map.search('Kobra', { rankSource: ServerRegion.GER });
      assert.equal(cached.length, results.length);
      const noMapper = await Map.search('no-mapper', { force: true });
      assert.equal(noMapper[0].mappers[0].name, 'Unknown Mapper');
      assert.equal(noMapper[0].type, ServerType.oldschool);

      assert.deepEqual(await Map.search('empty', { force: true }), []);
      assert.deepEqual(await Map.search(''), []);
    }
  );
});

test('Map latest-finish helpers filter locally by map name and preserve upstream filters', async () => {
  await withFetchStub(
    async () => makeJsonResponse(latestFixture),
    async requests => {
      const linear = await Map.getLatestFinishes('Linear');
      assert.deepEqual(requests.at(-1), 'https://ddnet.org/maps/?latest=1');
      assert.ok(linear.length > 0);
      assert.ok(linear.every(finish => finish.mapName === 'Linear'));
      assert.equal(linear[0].rank, null);
      assert.equal(linear[0].visibleName, latestFixture.find(item => item.map === 'Linear').visible_name);

      const filtered = await Map.getLatestFinishes('Linear', { region: ServerRegion.GER, serverType: ServerType.novice });
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?latest=1&country=GER&server=Novice');
      assert.ok(filtered.every(finish => finish.mapName === 'Linear'));

      const instance = Object.create(Map.prototype);
      instance.name = 'Firewatch 2';
      const firewatch = await instance.getLatestFinishes({ region: ServerRegion.GER });
      assert.equal(firewatch.length, 2);
      assert.ok(firewatch.every(finish => finish.mapName === 'Firewatch 2'));
    }
  );
});

test('Map.refresh refetches with the same rank source and preserves error metadata', async () => {
  await Map.clearCache();
  let call = 0;

  await withFetchStub(
    async url => {
      if (url.includes('country=GER')) {
        call++;
        return makeJsonResponse(makeMapData({ name: 'Kobra 4', points: call === 1 ? 4 : 9 }));
      }
      return makeJsonResponse(makeMapData());
    },
    async requests => {
      const map = await Map.new('Kobra 4', { rankSource: ServerRegion.GER, force: true });
      assert.equal(map.points, 4);
      const same = await map.refresh();
      assert.equal(same, map);
      assert.equal(map.points, 9);
      assert.equal(map.rankSource, ServerRegion.GER);
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?json=Kobra%204&country=GER');
      assert.equal(requests.filter(url => url === 'https://ddnet.org/maps/?json=Kobra%204&country=GER').length, 2);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({}, 503, 'Down'),
    async () => {
      const map = Object.create(Map.prototype);
      map.name = 'Refresh Fail';
      map.rankSource = ServerRegion.GER;
      await assert.rejects(
        () => map.refresh(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && error.url === 'https://ddnet.org/maps/?json=Refresh%20Fail&country=GER' && /Failed to refresh map "Refresh Fail":/.test(error.message)
      );
    }
  );
});

test('MaxFinish and Finish transitions forward options', async () => {
  await Map.clearCache();
  await Player.clearCache();

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/players/?json2=')) return makeJsonResponse(makePlayerData({ player: 'RankedPlayer' }));
      if (url.startsWith('https://ddnet.org/maps/?json=')) return makeJsonResponse(makeMapData({ name: 'Kobra 4' }));
      return makeJsonResponse({});
    },
    async requests => {
      const maxFinish = new MaxFinish({
        rank: 1,
        player: 'RankedPlayer',
        count: 3,
        time: 10,
        minTimestamp: 1000,
        maxTimestamp: 2000
      });
      const fetchedPlayer = await maxFinish.toPlayer({ force: true });
      assert.equal(fetchedPlayer.name, 'RankedPlayer');
      assert.equal(requests.at(-1), 'https://ddnet.org/players/?json2=RankedPlayer');

      const finish = new Finish({
        timestamp: 1000,
        mapName: 'Kobra 4',
        timeSeconds: 10,
        rank: null,
        region: ServerRegion.UNK,
        players: ['A', 'B']
      });
      assert.equal(finish.rank, null);
      assert.equal(finish.toString(), 'A & B | 00:10⁰⁰');
      assert.equal(finish.mapType, null);
      assert.equal(finish.visibleName, null);
      const finishMap = await finish.toMap({ rankSource: ServerRegion.GER, force: true });
      assert.equal(finishMap.rankSource, ServerRegion.GER);
      assert.ok(requests.includes('https://ddnet.org/maps/?json=Kobra%204&country=GER'));
    }
  );

  await Map.clearCache();
  await Player.clearCache();
});
