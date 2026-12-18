import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, makeMapData, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Map, Player, ServerRegion } = mod;

async function withFixture(data, fn) {
  return await withFetchStub(
    async () => makeJsonResponse(data),
    async requests => await fn(requests)
  );
}

test('Player.new accepts names, website URLs and API URLs', async () => {
  await withFixture(makePlayerData({ player: 'Sans3108' }), async requests => {
    const fromName = await Player.new('Sans3108', { force: true });
    const fromWebsite = await Player.new('https://ddnet.org/players/Sans3108', { force: true });
    const fromWebsiteWithSlash = await Player.new('https://ddnet.org/players/Sans3108/', { force: true });
    const fromApiUrl = await Player.new('https://ddnet.org/players/?json2=Sans3108', { force: true });
    const fromApiUrlWithExtraParams = await Player.new('https://ddnet.org/players/?json2=Sans3108&ignored=1', { force: true });

    assert.equal(fromName.name, 'Sans3108');
    assert.equal(fromWebsite.name, 'Sans3108');
    assert.equal(fromWebsiteWithSlash.name, 'Sans3108');
    assert.equal(fromApiUrl.name, 'Sans3108');
    assert.equal(fromApiUrlWithExtraParams.name, 'Sans3108');
    assert.deepEqual(requests, ['https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108', 'https://ddnet.org/players/?json2=Sans3108&ignored=1']);
  });

  const encodedName = '文哥牛逼';
  await withFixture(makePlayerData({ player: encodedName }), async requests => {
    const player = await Player.new(`https://ddnet.org/players/${encodeURIComponent(encodedName)}`, { force: true });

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
  await withFixture(makePlayerData({ player: spacedName }), async requests => {
    const player = await Player.new('https://ddnet.org/players/nameless-32-tee/', { force: true });

    assert.equal(player.name, spacedName);
    assert.equal(player.url, 'https://ddnet.org/players/nameless-32-tee');
    assert.deepEqual(requests, ['https://ddnet.org/players/?json2=nameless%20tee']);
  });
});

test('Map.new accepts names, website URLs, regional URLs and API URLs', async () => {
  await withFixture(makeMapData(), async requests => {
    const fromName = await Map.new('Kobra 4', { force: true });
    const fromWebsite = await Map.new('https://ddnet.org/maps/Kobra-32-4', { force: true });
    const fromWebsiteWithSlash = await Map.new('https://ddnet.org/maps/Kobra-32-4/', { force: true });
    const fromApiUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204', { force: true });

    assert.equal(fromName.name, 'Kobra 4');
    assert.equal(fromWebsite.name, 'Kobra 4');
    assert.equal(fromWebsiteWithSlash.name, 'Kobra 4');
    assert.equal(fromApiUrl.name, 'Kobra 4');
    assert.equal(fromWebsite.rankSource, null);
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204']);
  });
});

test('Map rank sources are derived from URLs and explicit options override them', async () => {
  await withFixture(makeMapData(), async requests => {
    const fromName = await Map.new('Kobra 4', { rankSource: ServerRegion.GER, force: true });
    const fromRegionalUrl = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', { force: true });
    const fromApiRegionalUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', { force: true });
    const fromWebsiteWithRankSource = await Map.new('https://ddnet.org/maps/Kobra-32-4', { rankSource: ServerRegion.GER, force: true });
    const fromRegionalUrlWithOverride = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', { rankSource: ServerRegion.FRA, force: true });
    const fromApiUrlWithOverride = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', { rankSource: ServerRegion.FRA, force: true });
    const fromRegionalUrlGlobal = await Map.new('https://ddnet.org/maps/ger/Kobra-32-4', { rankSource: null, force: true });
    const fromApiUrlGlobal = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=GER', { rankSource: null, force: true });
    const fromOldUrl = await Map.new('https://ddnet.org/maps/old/Kobra-32-4', { force: true });
    const fromApiOldUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=OLD', { force: true });
    const fromUnknownCountryApiUrl = await Map.new('https://ddnet.org/maps/?json=Kobra%204&country=ZZZ', { force: true });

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
    assert.equal(fromOldUrl.rankSource, ServerRegion.OLD);
    assert.equal(fromOldUrl.url, 'https://ddnet.org/maps/old/Kobra-32-4');
    assert.equal(fromApiOldUrl.rankSource, ServerRegion.OLD);
    assert.equal(fromUnknownCountryApiUrl.rankSource, null);
    assert.deepEqual(requests, [
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=GER',
      'https://ddnet.org/maps/?json=Kobra%204&country=FRA',
      'https://ddnet.org/maps/?json=Kobra%204&country=FRA',
      'https://ddnet.org/maps/?json=Kobra%204',
      'https://ddnet.org/maps/?json=Kobra%204',
      'https://ddnet.org/maps/?json=Kobra%204&country=OLD',
      'https://ddnet.org/maps/?json=Kobra%204&country=OLD',
      'https://ddnet.org/maps/?json=Kobra%204'
    ]);
  });
});

test('Map.new accepts www and http ddnet.org URLs', async () => {
  await withFixture(makeMapData(), async requests => {
    const www = await Map.new('https://www.ddnet.org/maps/Kobra-32-4', { force: true });
    const httpRegional = await Map.new('http://ddnet.org/maps/ger/Kobra-32-4', { force: true });
    const wwwApi = await Map.new('http://www.ddnet.org/maps/?json=Kobra%204&country=GER', { force: true });

    assert.equal(www.name, 'Kobra 4');
    assert.equal(www.rankSource, null);
    assert.equal(httpRegional.rankSource, ServerRegion.GER);
    assert.equal(wwwApi.rankSource, ServerRegion.GER);
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=Kobra%204', 'https://ddnet.org/maps/?json=Kobra%204&country=GER', 'https://ddnet.org/maps/?json=Kobra%204&country=GER']);
  });
});

test('Map.new decodes website slugs that contain encoded punctuation', async () => {
  await withFixture(makeMapData({ name: '2+2=green', website: 'https://ddnet.org/maps/2-43-2-61-green' }), async requests => {
    const map = await Map.new('https://ddnet.org/maps/2-43-2-61-green', { force: true });

    assert.equal(map.name, '2+2=green');
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=2%2B2%3Dgreen']);
  });
});

test('Map.new degrades invalid slug code points instead of throwing', async () => {
  await withFixture(makeMapData(), async requests => {
    const surrogate = await Map.new('https://ddnet.org/maps/x-55296-y', { force: true });
    const outOfRange = await Map.new('https://ddnet.org/maps/x-99999999-y', { force: true });

    assert.equal(surrogate.name, 'Kobra 4');
    assert.equal(outOfRange.name, 'Kobra 4');
    assert.deepEqual(requests, ['https://ddnet.org/maps/?json=x-55296-y', 'https://ddnet.org/maps/?json=x-99999999-y']);
  });
});
