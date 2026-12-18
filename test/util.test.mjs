import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeJsonResponse, makePlayerData, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, Player, PlayerCountry, ServerRegion, ServerType, Tile, calculatePoints, dePythonifyTime, formatStringList, getImageUrl, getLatestFinishes, isServerRegion, slugify, splitMappers, timeString, toServerRegion, toTile } = mod;

test('timeString carries rounded centiseconds into seconds, minutes and hours', () => {
  assert.equal(timeString(0.999), '00:01⁰⁰');
  assert.equal(timeString(59.999), '01:00⁰⁰');
  assert.equal(timeString(3599.999), '01:00:00');
  assert.equal(timeString(86399.999), '24:00:00');
  assert.equal(timeString(3600.999), '01:00:01');
  assert.equal(timeString(1.005), '00:01⁰¹');
  assert.equal(timeString(2.675), '00:02⁶⁸');
  assert.equal(timeString(59.995), '01:00⁰⁰');
});

test('timeString formats normal values and handles invalid input', () => {
  assert.equal(timeString(203), '03:23⁰⁰');
  assert.equal(timeString(203, { centiSecondsDisplayBehavior: false }), '03:23');
  assert.equal(timeString(3803), '01:03:23');
  assert.equal(timeString(5, { forceHoursDisplay: true }), '00:00:05⁰⁰');
  assert.equal(timeString(5, { centiSecondsDisplayBehavior: false }), '00:05');
  assert.equal(timeString(5, { centiSecondsSubscript: true }), '00:05₀₀');
  assert.equal(timeString(5, { forceHoursDisplay: true, centiSecondsDisplayBehavior: false, centiSecondsSubscript: true }), '00:00:05');
  assert.equal(timeString(0), '00:00⁰⁰');
  assert.equal(timeString(-1), '--:--');
  assert.equal(timeString(Number.NaN), '--:--');
  assert.equal(timeString(Number.POSITIVE_INFINITY), '--:--');
});

test('slugify matches the ddnet.py slugify2 implementation', () => {
  assert.equal(slugify('Kobra 4'), 'Kobra-32-4');
  assert.equal(slugify('2+2=green'), '2-43-2-61-green');
  assert.equal(slugify('a+b'), 'a-43-b');
  assert.equal(slugify('a\\b'), 'a-92-b');
  assert.equal(slugify('a😀b'), 'a-128512-b');
  assert.equal(slugify('🚀'), '-128640-');
  assert.equal(slugify('文哥牛逼'), '-25991--21733--29275--36924-');
});

test('dePythonifyTime is deterministic across host timezones', () => {
  assert.equal(dePythonifyTime(1438531140), 1438531140000);
  assert.equal(dePythonifyTime(946684799999), 946684799999);
  assert.equal(dePythonifyTime(946684800), 946684800000);
  assert.equal(dePythonifyTime('1797440651'), 1797440651000);
  assert.equal(dePythonifyTime('2026-12-16 18:00'), Date.UTC(2026, 11, 16, 17, 0));
  assert.equal(dePythonifyTime('2026-08-29 14:00'), Date.UTC(2026, 7, 29, 12, 0));
  assert.equal(dePythonifyTime('2026-12-16T18:00:00Z'), Date.UTC(2026, 11, 16, 18, 0));
  assert.equal(dePythonifyTime('2026-12-16T19:00:00+02:00'), Date.UTC(2026, 11, 16, 17, 0));
  assert.equal(dePythonifyTime('2015-08-02 19:59'), Date.UTC(2015, 7, 2, 17, 59));
  assert.equal(dePythonifyTime(' 2026-12-16 18:00 '), Date.UTC(2026, 11, 16, 17, 0));
  assert.ok(Number.isNaN(dePythonifyTime('')));
  assert.ok(Number.isNaN(dePythonifyTime('not a date')));
  assert.ok(Number.isNaN(dePythonifyTime(Number.NaN)));
  assert.ok(Number.isNaN(dePythonifyTime(Number.POSITIVE_INFINITY)));
});

test('server region, country and tile helpers normalize unknown values', () => {
  assert.equal(ServerRegion.OLD, 'OLD');
  assert.equal(isServerRegion('GER'), true);
  assert.equal(isServerRegion('OLD'), true);
  assert.equal(isServerRegion('UNK'), true);
  assert.equal(isServerRegion('ZZZ'), false);
  assert.equal(toServerRegion('FRA'), ServerRegion.FRA);
  assert.equal(toServerRegion('ZZZ'), ServerRegion.UNK);
  assert.equal(PlayerCountry.default, -1);
  assert.equal(PlayerCountry['GB-ENG'], 901);
  assert.equal(PlayerCountry.DE, 276);
  assert.equal(toTile('DOOR'), Tile.DOOR);
  assert.equal(toTile('NOT_A_TILE'), Tile.UNKNOWN_TILE);
});

test('getImageUrl returns canonical flag and tile URLs and rejects unknown kinds', () => {
  assert.equal(getImageUrl(ServerRegion.GER, 'region'), 'https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/countryflags/GER.png');
  assert.equal(getImageUrl(PlayerCountry.DE, 'country'), 'https://raw.githubusercontent.com/ddnet/ddnet/master/data/countryflags/276.png');
  assert.equal(getImageUrl(Tile.DOOR, 'tile'), 'https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/tiles/DOOR.png');

  assert.throws(
    () => getImageUrl(ServerRegion.GER, 'other'),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );
});

test('splitMappers and formatStringList handle separator edge cases', () => {
  assert.deepEqual(splitMappers('Zerodin'), ['Zerodin']);
  assert.deepEqual(splitMappers('Cøke & Arrow'), ['Cøke', 'Arrow']);
  assert.deepEqual(splitMappers('A, B & C'), ['A', 'B', 'C']);
  assert.deepEqual(splitMappers(' A ,  B &  C '), ['A', 'B', 'C']);
  assert.deepEqual(splitMappers(''), []);
  assert.deepEqual(splitMappers(' & '), []);
  assert.equal(formatStringList([]), '');
  assert.equal(formatStringList(['Sans3108']), 'Sans3108');
  assert.equal(formatStringList(['Sans3108', 'urg']), 'Sans3108 & urg');
  assert.equal(formatStringList(['Sans3108', 'urg', 'Meloƞ']), 'Sans3108, urg & Meloƞ');
});

test('calculatePoints supports every server type and uses a safe unknown fallback', () => {
  const expected = new Map([
    [ServerType.novice, 3],
    [ServerType.moderate, 11],
    [ServerType.brutal, 24],
    [ServerType.insane, 42],
    [ServerType.dummy, 20],
    [ServerType.ddmaxEasy, 12],
    [ServerType.ddmaxNext, 12],
    [ServerType.ddmaxPro, 12],
    [ServerType.ddmaxNut, 12],
    [ServerType.oldschool, 18],
    [ServerType.solo, 12],
    [ServerType.race, 6],
    [ServerType.fun, 0],
    [ServerType.event, 12],
    [ServerType.unknown, 3]
  ]);

  for (const [type, expectedPoints] of expected) {
    assert.equal(calculatePoints(type, 3), expectedPoints, type);
  }
  assert.equal(calculatePoints(ServerType.unknown, 5), 5);
  assert.equal(ServerType.event, 'Event');
  assert.equal(calculatePoints(ServerType.moderate, 0), 5);
  assert.equal(calculatePoints(ServerType.brutal, 0), 15);
  assert.equal(calculatePoints(ServerType.insane, 0), 30);
  assert.equal(calculatePoints(ServerType.dummy, 0), 5);
  assert.equal(calculatePoints(ServerType.event, 3), 12);
});

test('getLatestFinishes maps real recorded payloads and builds exact filter URLs', async () => {
  const fixture = await loadFixture('latest-finishes-sample.json');

  await withFetchStub(
    async () => makeJsonResponse(fixture),
    async requests => {
      const finishes = await getLatestFinishes({ region: ServerRegion.GER, serverType: ServerType.race });
      assert.deepEqual(requests, ['https://ddnet.org/maps/?latest=1&country=GER&server=Race']);
      assert.equal(finishes.length, fixture.length);

      const first = finishes[0];
      assert.equal(first.mapName, 'Linear');
      assert.equal(first.players[0].name, 'BOB');
      assert.equal(first.visibleName, 'BOB');
      assert.equal(first.region, ServerRegion.GER);
      assert.equal(first.mapType, null);
      assert.equal(first.rank, null);
      assert.equal(first.timestamp, fixture[0].timestamp * 1000);
      assert.equal(first.timeSeconds, fixture[0].time);
      assert.equal(typeof first.timeString, 'string');
      assert.equal(typeof first.players[0].toPlayer, 'function');

      const onlyFirewatch = await getLatestFinishes({ mapName: 'Firewatch 2' });
      assert.equal(onlyFirewatch.length, 2);
      assert.ok(onlyFirewatch.every(finish => finish.mapName === 'Firewatch 2'));
    }
  );
});

test('getLatestFinishes falls back to UNK for unknown regions, supports missing visible_name and reports schema errors', async () => {
  await withFetchStub(
    async () => makeJsonResponse([{ timestamp: 10, map: 'Map', name: 'Player', time: 5, server: 'ZZZ' }]),
    async () => {
      const [finish] = await getLatestFinishes();
      assert.equal(finish.region, ServerRegion.UNK);
      assert.equal(finish.visibleName, null);
      assert.equal(finish.timestamp, 10_000);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse([{ timestamp: 'wrong' }]),
    async () => {
      await assert.rejects(
        () => getLatestFinishes(),
        error => error instanceof DDNetError && error.code === 'SCHEMA' && error.url === 'https://ddnet.org/maps/?latest=1'
      );
    }
  );
});

test('Player.new supplies empty stats for omitted server type entries', async () => {
  const types = Object.fromEntries(
    Object.values(ServerType)
      .filter(type => type !== ServerType.unknown && type !== ServerType.event)
      .map(type => [type, { points: { rank: null, total: 0 }, team_rank: { rank: null }, rank: { rank: null }, maps: {} }])
  );

  await withFetchStub(
    async () => makeJsonResponse(makePlayerData({ player: 'Legacy Player', types })),
    async () => {
      const player = await Player.new('Legacy Player', { force: true });

      assert.equal(player.serverTypes.Event.name, ServerType.event);
      assert.deepEqual(player.serverTypes.Event.maps, []);
      assert.equal(player.serverTypes.Event.totalCompletionistPoints, 0);
      assert.deepEqual(player.allMapStats, []);
    }
  );
});
