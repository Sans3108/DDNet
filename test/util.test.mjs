import { test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { importDDNet } from './helpers.mjs';

const { mod } = await importDDNet();
const { Player, ServerType, calculatePoints, dePythonifyTime, slugify, timeString } = mod;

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
  assert.ok(Number.isNaN(dePythonifyTime('')));
});

test('calculatePoints supports Event maps and uses a safe unknown fallback', () => {
  assert.equal(ServerType.event, 'Event');
  assert.equal(calculatePoints(ServerType.event, 3), 12);
  assert.equal(calculatePoints(ServerType.unknown, 5), 5);
});

test('Player.new supplies empty stats for omitted server type entries', async () => {
  const types = Object.fromEntries(
    Object.values(ServerType)
      .filter(type => type !== ServerType.unknown && type !== ServerType.event)
      .map(type => [type, { points: { rank: null, total: 0 }, team_rank: { rank: null }, rank: { rank: null }, maps: {} }])
  );
  const data = {
    player: 'Legacy Player',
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

  const originalGet = axios.get;
  axios.get = async () => ({ data, headers: {} });

  try {
    const player = await Player.new('Legacy Player', true);

    assert.equal(player.serverTypes.Event.name, ServerType.event);
    assert.deepEqual(player.serverTypes.Event.maps, []);
    assert.equal(player.serverTypes.Event.totalCompletionistPoints, 0);
    assert.deepEqual(player.allMapStats, []);
  } finally {
    axios.get = originalGet;
  }
});
