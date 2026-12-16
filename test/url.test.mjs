import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Map, Player, ServerRegion, ServerType } = mod;

function makePlayerData(name) {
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
    player: name,
    points: { rank: 1, points: 1, total: 1 },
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

function makeMapData(overrides = {}) {
  return {
    name: 'Kobra 4',
    website: 'https://ddnet.org/maps/Kobra-32-4',
    thumbnail: 'https://ddnet.org/ranks/maps/Kobra_4.png',
    web_preview: 'https://ddnet.org/mappreview/?map=Kobra+4',
    type: 'Novice',
    points: 4,
    difficulty: 4,
    mapper: 'Zerodin',
    biggest_team: 2,
    width: 500,
    height: 500,
    tiles: [],
    team_ranks: [],
    ranks: [],
    max_finishes: [],
    ...overrides
  };
}

async function withFixture(data, fn) {
  return await withFetchStub(
    async () => makeJsonResponse(data),
    async requests => await fn(requests)
  );
}

test('Player.new accepts names, website URLs and API URLs', async () => {
  const playerData = makePlayerData('Sans3108');

  await withFixture(playerData, async requests => {
    const fromName = await Player.new('Sans3108', true);
    const fromWebsite = await Player.new('https://ddnet.org/players/Sans3108', true);
    const fromWebsiteWithSlash = await Player.new('https://ddnet.org/players/Sans3108/', true);
    const fromApiUrl = await Player.new('https://ddnet.org/players/?json2=Sans3108', true);

    assert.equal(fromName.name, 'Sans3108');
    assert.equal(fromWebsite.name, 'Sans3108');
    assert.equal(fromWebsiteWithSlash.name, 'Sans3108');
    assert.equal(fromApiUrl.name, 'Sans3108');
    assert.deepEqual(requests, ['https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108']);
  });

  const encodedName = '文哥牛逼';
  await withFixture(makePlayerData(encodedName), async requests => {
    const player = await Player.new(`https://ddnet.org/players/${encodeURIComponent(encodedName)}`, true);

    assert.equal(player.name, encodedName);
    assert.deepEqual(requests, [`https://ddnet.org/players/?json2=${encodeURIComponent(encodedName)}`]);
    assert.equal(
      player.url,
      `https://ddnet.org/players/${encodedName
        .split('')
        .map(c => `-${c.codePointAt(0)}-`)
        .join('')}`
    );
  });

  const spacedName = 'nameless tee';
  await withFixture(makePlayerData(spacedName), async requests => {
    const player = await Player.new('https://ddnet.org/players/nameless-32-tee/', true);

    assert.equal(player.name, spacedName);
    assert.equal(player.url, 'https://ddnet.org/players/nameless-32-tee');
    assert.deepEqual(requests, ['https://ddnet.org/players/?json2=nameless%20tee']);
  });
});

test('Map.new accepts names, website URLs, regional URLs and API URLs', async () => {
  await withFixture(makeMapData(), async requests => {
    const fromName = await Map.new('Kobra 4', null, true);
    const fromWebsite = await Map.new('https://ddnet.org/maps/Kobra-32-4', null, true);
    const fromWebsiteWithSlash = await Map.new('https://ddnet.org/maps/Kobra-32-4/', null, true);
    const fromApiUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204', null, true);

    assert.equal(fromName.name, 'Kobra 4');
    assert.equal(fromWebsite.name, 'Kobra 4');
    assert.equal(fromWebsiteWithSlash.name, 'Kobra 4');
    assert.equal(fromApiUrl.name, 'Kobra 4');
    assert.equal(fromWebsite.rankSource, null);
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204']);
  });
});

test('Map rank sources are derived from URLs and explicit options override them', async () => {
  const mapData = makeMapData();

  await withFixture(mapData, async requests => {
    const fromName = await Map.new('Kobra 4', ServerRegion.GER, true);
    const fromRegionalUrl = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', undefined, true);
    const fromApiRegionalUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', undefined, true);
    const fromWebsiteWithRankSource = await Map.new('https://ddnet.org/maps/Kobra-32-4', ServerRegion.GER, true);
    const fromRegionalUrlWithOverride = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', ServerRegion.FRA, true);
    const fromApiUrlWithOverride = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', ServerRegion.FRA, true);
    const fromRegionalUrlGlobal = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', null, true);
    const fromApiUrlGlobal = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', null, true);

    assert.equal(fromName.rankSource, ServerRegion.GER);
    assert.equal(fromName.url, 'https://ddnet.org/maps/ger/Kobra-32-4');
    assert.equal(fromRegionalUrl.rankSource, ServerRegion.GER);
    assert.equal(fromRegionalUrl.url, 'https://ddnet.org/maps/ger/Kobra-32-4');
    assert.equal(fromApiRegionalUrl.rankSource, ServerRegion.GER);
    assert.equal(fromWebsiteWithRankSource.rankSource, ServerRegion.GER);
    assert.equal(fromWebsiteWithRankSource.url, 'https://ddnet.org/maps/ger/Kobra-32-4');
    assert.equal(fromRegionalUrlWithOverride.rankSource, ServerRegion.FRA);
    assert.equal(fromRegionalUrlWithOverride.url, 'https://ddnet.org/maps/fra/Kobra-32-4');
    assert.equal(fromApiUrlWithOverride.rankSource, ServerRegion.FRA);
    assert.equal(fromRegionalUrlGlobal.rankSource, null);
    assert.equal(fromRegionalUrlGlobal.url, 'https://ddnet.org/maps/Kobra-32-4');
    assert.equal(fromApiUrlGlobal.rankSource, null);
    assert.deepEqual(requests, [
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=FRA',
      'https://ddnet.org/maps/?json=Kobra%204&country=FRA',
      'https://ddnet.org/maps/?json=Kobra%204',
      'https://ddnet.org/maps/?json=Kobra%204'
    ]);
  });
});

test('Map.new decodes website slugs that contain encoded punctuation', async () => {
  const mapData = makeMapData({
    name: '2+2=green',
    website: 'https://ddnet.org/maps/2-43-2-61-green'
  });

  await withFixture(mapData, async requests => {
    const map = await Map.new('https://ddnet.org/maps/2-43-2-61-green', null, true);

    assert.equal(map.name, '2+2=green');
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=2%2B2%3Dgreen']);
  });
});

test('Map.new degrades invalid slug code points instead of throwing', async () => {
  await withFixture(makeMapData(), async requests => {
    const surrogate = await Map.new('https://ddnet.org/maps/x-55296-y', null, true);
    const outOfRange = await Map.new('https://ddnet.org/maps/x-99999999-y', null, true);

    assert.equal(surrogate.name, 'Kobra 4');
    assert.equal(outOfRange.name, 'Kobra 4');
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=x-55296-y', 'https://ddnet.org/maps/?json=x-99999999-y']);
  });
});
