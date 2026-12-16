import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { findPlayer } = mod;
const { _Schema_MasterSrv_Info_DDRace } = await import('../dist/Master.js');

function makeClient(overrides = {}) {
  return {
    name: 'player',
    clan: '',
    country: -1,
    score: 0,
    is_player: true,
    skin: { name: 'default' },
    afk: false,
    team: 0,
    ...overrides
  };
}

function makeInfo(overrides = {}) {
  return {
    max_clients: 16,
    max_players: 16,
    passworded: false,
    game_type: 'DDraceNetwork',
    name: 'Test Server',
    map: { name: 'Test Map', sha256: 'abc', size: 1 },
    version: '0.6',
    client_score_kind: 'time',
    requires_login: false,
    clients: [],
    ...overrides
  };
}

test('DDRace schema keeps 0.6 custom skin colors', () => {
  const parsed = _Schema_MasterSrv_Info_DDRace.parse(
    makeInfo({
      clients: [makeClient({ skin: { name: 'glow', color_body: 11272064, color_feet: 10944384 } })]
    })
  );

  assert.deepEqual(parsed.clients[0].skin, {
    name: 'glow',
    color_body: 11272064,
    color_feet: 10944384
  });
});

test('DDRace schema accepts connecting clients and legacy server fields', () => {
  const parsed = _Schema_MasterSrv_Info_DDRace.safeParse({
    max_clients: 16,
    max_players: 16,
    passworded: false,
    game_type: 'DDraceNetwork',
    name: 'Legacy Server',
    map: { name: 'Legacy Map' },
    version: '0.6.3, 10.8.6',
    clients: [
      {
        name: '(connecting)',
        clan: '',
        country: -1,
        score: -1,
        is_player: false
      }
    ]
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.clients[0].skin, undefined);
  }
});

test('findPlayer returns every matching client with server addresses and skin data', async () => {
  const fixture = {
    servers: [
      {
        addresses: ['tw-0.6+udp://127.0.0.1:8303'],
        location: 'eu',
        info: makeInfo({
          clients: [makeClient({ name: 'Alice', clan: 'TST' }), makeClient({ name: 'Bob', clan: 'TST' }), makeClient({ name: 'Alice', clan: 'OTHER' }), makeClient({ name: 'Carol', clan: '' })]
        })
      },
      {
        addresses: ['tw-0.6+udp://127.0.0.1:8304'],
        location: 'eu',
        info: makeInfo({
          name: 'CTF Server',
          game_type: 'CTF',
          clients: [makeClient({ name: 'Alice', clan: 'CTF' })]
        })
      }
    ]
  };

  await withFetchStub(
    async () => makeJsonResponse(fixture),
    async requests => {
      const byClan = await findPlayer('TST', 'clan');
      assert.deepEqual(
        byClan?.map(player => player.name),
        ['Alice', 'Bob']
      );
      assert.deepEqual(byClan?.[0].server.addresses, ['tw-0.6+udp://127.0.0.1:8303']);
      assert.deepEqual(byClan?.[0].skin, { name: 'default' });

      const byName = await findPlayer('Alice');
      assert.deepEqual(
        byName?.map(player => `${player.name}:${player.clan}@${player.server.name}`),
        ['Alice:TST@Test Server', 'Alice:OTHER@Test Server', 'Alice:CTF@CTF Server']
      );

      const ddraceOnly = await findPlayer('Alice', 'name', { ddraceOnly: true });
      assert.deepEqual(
        ddraceOnly?.map(player => `${player.name}:${player.clan}@${player.server.name}`),
        ['Alice:TST@Test Server', 'Alice:OTHER@Test Server']
      );

      assert.equal(await findPlayer(''), null);
      assert.equal(await findPlayer('Nobody'), null);
      assert.ok(requests.every(url => url === 'https://master1.ddnet.org/ddnet/15/servers.json'));
    }
  );
});
