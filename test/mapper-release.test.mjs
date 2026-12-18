import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeJsonResponse, makeMapData, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, Map, Mapper, Player, Release, Releases, ServerRegion, ServerType, Tile, parseMappers, timeString } = mod;

const releasesFixture = await loadFixture('releases-sample.json');
const mapperSearchFixture = await loadFixture('mapper-search.json');
const latestFixture = await loadFixture('latest-finishes-sample.json');

test('Mapper exposes canonical mapper/player URLs and filters releases by mapper and type', async () => {
  await Releases.clearCache();
  const mapper = new Mapper({ name: 'Zerodin' });
  assert.equal(mapper.toString(), '[Zerodin](https://ddnet.org/mappers/Zerodin)');
  assert.equal(mapper.mapShowcaseUrl, 'https://ddnet.org/mappers/Zerodin');
  assert.equal(mapper.playerUrl, 'https://ddnet.org/players/Zerodin');

  await withFetchStub(
    async () => makeJsonResponse(releasesFixture),
    async requests => {
      const all = await mapper.getMaps();
      assert.deepEqual(requests, ['https://ddnet.org/releases/maps.json']);
      assert.deepEqual(
        all.map(release => release.name),
        releasesFixture.filter(release => release.mapper.split(', ').includes('Zerodin')).map(release => release.name)
      );

      const typed = await mapper.getMaps(ServerType.novice);
      assert.ok(typed.every(release => release.type === ServerType.novice));
      assert.equal(typed.length, 1);
      assert.equal(typed[0].name, 'Kobra 4');
      assert.equal(requests.length, 1);
    }
  );

  await Releases.clearCache();
});

test('parseMappers creates Mapper instances from ddnet.org separator strings', () => {
  const mappers = parseMappers('Cøke & Arrow');
  assert.equal(mappers.length, 2);
  assert.ok(mappers.every(mapper => mapper instanceof Mapper));
  assert.deepEqual(
    mappers.map(mapper => mapper.name),
    ['Cøke', 'Arrow']
  );
});

test('Mapper.search returns arrays, caches, honors force and exposes closures', async () => {
  await Mapper.clearCache();
  await Player.clearCache();

  await withFetchStub(
    async url => {
      if (url === 'https://ddnet.org/maps/?qmapper=Zerodin') return makeJsonResponse(mapperSearchFixture);
      if (url === 'https://ddnet.org/maps/?qmapper=nobody') return makeJsonResponse([]);
      if (url.startsWith('https://ddnet.org/players/?json2=')) return makeJsonResponse(makePlayerData({ player: 'Zerodin' }));
      return makeJsonResponse({});
    },
    async requests => {
      const results = await Mapper.search('Zerodin', { force: true });
      assert.equal(results.length, 1);
      assert.equal(results[0].name, 'Zerodin');
      assert.equal(results[0].mapCount, 35);
      assert.equal(results[0].toMapper().name, 'Zerodin');
      const player = await results[0].toPlayer({ force: true });
      assert.equal(player.name, 'Zerodin');
      assert.equal(requests.at(-1), 'https://ddnet.org/players/?json2=Zerodin');

      await Mapper.search('Zerodin');
      assert.equal(requests.filter(url => url === 'https://ddnet.org/maps/?qmapper=Zerodin').length, 1);
      await Mapper.search('Zerodin');
      assert.equal(requests.filter(url => url === 'https://ddnet.org/maps/?qmapper=Zerodin').length, 1);
      await Mapper.search('Zerodin', { force: true });
      assert.equal(requests.filter(url => url === 'https://ddnet.org/maps/?qmapper=Zerodin').length, 2);

      assert.deepEqual(await Mapper.search('nobody'), []);
      assert.deepEqual(await Mapper.search(''), []);
    }
  );

  await assert.rejects(
    () =>
      withFetchStub(
        async () => makeJsonResponse([{ mapper: 'MissingCount' }]),
        async () => await Mapper.search('bad', { force: true })
      ),
    error => error instanceof DDNetError && error.code === 'SCHEMA' && /mapper search/.test(error.message)
  );

  await Mapper.clearCache();
  await Player.clearCache();
});

test('Releases.new parses the recorded live release payload and parses timestamps deterministically', async () => {
  await Releases.clearCache();

  await withFetchStub(
    async () => makeJsonResponse(releasesFixture),
    async requests => {
      const releases = await Releases.new({ force: true });
      assert.deepEqual(requests, ['https://ddnet.org/releases/maps.json']);
      assert.equal(releases.maps.length, releasesFixture.length);

      const first = releases.maps[0];
      assert.ok(first instanceof Release);
      assert.equal(first.name, 'deep space');
      assert.equal(first.type, ServerType.solo);
      assert.equal(first.url, releasesFixture[0].website);
      assert.equal(first.thumbnailUrl, releasesFixture[0].thumbnail);
      assert.equal(first.webPreviewUrl, releasesFixture[0].web_preview);
      assert.equal(first.points, releasesFixture[0].points);
      assert.equal(first.difficulty, releasesFixture[0].difficulty);
      assert.deepEqual(
        first.mappers.map(mapper => mapper.name),
        parseMappers(releasesFixture[0].mapper).map(mapper => mapper.name)
      );
      assert.equal(first.width, releasesFixture[0].width);
      assert.equal(first.height, releasesFixture[0].height);
      assert.deepEqual(first.tiles, releasesFixture[0].tiles);
      assert.equal(first.releasedTimestamp, Date.UTC(2026, 11, 16, 17, 0));

      const old = releases.maps.find(release => release.name === 'Determination');
      assert.ok(old);
      assert.equal(old.releasedTimestamp, null);

      const kobra = releases.maps.find(release => release.name === 'Kobra 4');
      assert.ok(kobra);
      assert.equal(kobra.releasedTimestamp, Date.UTC(2015, 7, 2, 17, 59));
      assert.equal(kobra.toString(), `[Kobra 4](${kobra.url})`);

      assert.deepEqual(
        releases.getServer(ServerType.brutal).map(release => release.name),
        ['Cosmic', 'Determination']
      );
    }
  );
});

test('Releases.new defaults missing optional map metadata, caches, honors force and refreshes in place', async () => {
  await Releases.clearCache();
  const minimalRelease = {
    name: 'Incomplete Release',
    website: 'https://ddnet.org/maps/Incomplete-32-Release',
    thumbnail: 'https://ddnet.org/ranks/maps/Incomplete_Release.png',
    web_preview: 'https://ddnet.org/mappreview/?map=Incomplete+Release',
    type: 'Future',
    points: 1,
    difficulty: 1,
    mapper: '',
    release: ''
  };
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse([
        {
          ...minimalRelease,
          name: calls === 1 ? 'Incomplete Release' : 'Updated Release'
        }
      ]);
    },
    async requests => {
      const releases = await Releases.new();
      assert.equal(releases.maps[0].name, 'Incomplete Release');
      assert.equal(releases.maps[0].type, ServerType.unknown);
      assert.equal(releases.maps[0].width, 0);
      assert.equal(releases.maps[0].height, 0);
      assert.deepEqual(releases.maps[0].tiles, []);
      assert.deepEqual(releases.maps[0].mappers, []);
      assert.equal(releases.maps[0].releasedTimestamp, null);

      await Releases.new();
      assert.equal(calls, 1);
      await Releases.new({ force: true });
      assert.equal(calls, 2);
      assert.equal(requests.length, 2);

      const refreshed = await releases.refresh();
      assert.equal(refreshed, releases);
      assert.equal(releases.maps[0].name, 'Updated Release');
      assert.equal(calls, 3);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({}, 503, 'Down'),
    async () => {
      const releases = Object.create(Releases.prototype);
      await assert.rejects(
        () => releases.refresh(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && error.url === 'https://ddnet.org/releases/maps.json' && /Failed to refresh releases:/.test(error.message)
      );
    }
  );

  await Releases.clearCache();
});

test('Release constructor, transitions and latest finish helpers work directly', async () => {
  await Map.clearCache();

  await withFetchStub(
    async url => {
      if (url.startsWith('https://ddnet.org/maps/?json=')) return makeJsonResponse(makeMapData({ name: 'Kobra 4' }));
      if (url.startsWith('https://ddnet.org/maps/?latest=1')) return makeJsonResponse(latestFixture);
      return makeJsonResponse({});
    },
    async requests => {
      const release = new Release({
        name: 'Kobra 4',
        type: 'Novice',
        website: 'https://ddnet.org/maps/Kobra-32-4',
        thumbnail: 'thumb',
        web_preview: 'preview',
        points: 4,
        difficulty: 4,
        mapper: 'Zerodin',
        releaseTimestamp: Number.NaN,
        width: 500,
        height: 500,
        tiles: ['DOOR', 'UNKNOWN']
      });

      assert.equal(release.releasedTimestamp, null);
      assert.deepEqual(release.tiles, [Tile.DOOR, Tile.UNKNOWN_TILE]);
      assert.equal(release.mappers[0].name, 'Zerodin');

      const map = await release.toMap({ rankSource: ServerRegion.FRA, force: true });
      assert.equal(map.rankSource, ServerRegion.FRA);
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?json=Kobra%204&country=FRA');

      const latest = await release.getLatestFinishes({ region: ServerRegion.GER });
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?latest=1&country=GER');
      assert.ok(latest.every(finish => finish.mapName === 'Kobra 4'));
      assert.equal(latest.length, 0);

      const staticLatest = await Release.getLatestFinishes('Linear');
      assert.equal(requests.at(-1), 'https://ddnet.org/maps/?latest=1');
      assert.ok(staticLatest.length > 0);
      assert.ok(staticLatest.every(finish => finish.mapName === 'Linear'));
      assert.equal(typeof staticLatest[0].timeString, 'string');
      assert.equal(typeof timeString(staticLatest[0].timeSeconds), 'string');
    }
  );

  await Map.clearCache();
});
