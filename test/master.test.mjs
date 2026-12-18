import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { importDDNet, makeJsonResponse, makePlayerData, makePngResponse, makeSolidPng, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, TeeSkin6, _Schema_MasterSrv, _Schema_MasterSrv_Info_DDRace, findPlayer, getMasterSrvData, isMasterServerInfoData, makeMasterRequest } = mod;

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

test('DDRace schema keeps 0.6 and 0.7 custom skin data', () => {
  const parsed06 = _Schema_MasterSrv_Info_DDRace.parse(
    makeInfo({
      clients: [makeClient({ skin: { name: 'glow', color_body: 11272064, color_feet: 10944384 } })]
    })
  );
  assert.deepEqual(parsed06.clients[0].skin, {
    name: 'glow',
    color_body: 11272064,
    color_feet: 10944384
  });

  const parsed07 = _Schema_MasterSrv_Info_DDRace.parse(
    makeInfo({
      clients: [
        makeClient({
          skin: {
            body: { name: 'fox', color: 1 },
            marking: { name: 'fox', color: 2 },
            decoration: { name: 'hair', color: 3 },
            hands: { name: 'standard', color: 4 },
            feet: { name: 'standard', color: 5 },
            eyes: { name: 'negative', color: 6 }
          }
        })
      ]
    })
  );
  assert.equal(parsed07.clients[0].skin.body.name, 'fox');
  assert.equal(parsed07.clients[0].skin.eyes.color, 6);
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
  assert.equal(isMasterServerInfoData(makeInfo()), true);
  assert.equal(isMasterServerInfoData({ game_type: 'DDraceNetwork' }), false);
  assert.equal(_Schema_MasterSrv.safeParse({ servers: [{ addresses: [], info: { custom: true } }] }).success, true);
});

test('findPlayer returns every matching client with server data and returns [] when none match', async () => {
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
      },
      {
        addresses: ['tw-0.6+udp://127.0.0.1:8305'],
        info: { custom: 'unknown server info shape' }
      }
    ]
  };

  await withFetchStub(
    async url => {
      if (url === 'https://master1.ddnet.org/ddnet/15/servers.json') return makeJsonResponse(fixture);
      if (url.startsWith('https://ddnet.org/players/?json2=')) {
        return makeJsonResponse(makePlayerData({ player: decodeURIComponent(url.split('json2=')[1]) }));
      }
      return makeJsonResponse({});
    },
    async requests => {
      const byClan = await findPlayer('TST', { field: 'clan', ddraceOnly: true });
      assert.deepEqual(
        byClan.map(player => player.name),
        ['Alice', 'Bob']
      );
      assert.deepEqual(byClan[0].server.addresses, ['tw-0.6+udp://127.0.0.1:8303']);
      assert.deepEqual(byClan[0].skin, { name: 'default' });
      assert.equal(byClan[0].server.self.info.name, 'Test Server');
      assert.equal(byClan[0].self.name, 'Alice');

      const byName = await findPlayer('Alice');
      assert.deepEqual(
        byName.map(player => `${player.name}:${player.clan}@${player.server.name}`),
        ['Alice:TST@Test Server', 'Alice:OTHER@Test Server', 'Alice:CTF@CTF Server']
      );

      const ddraceOnly = await findPlayer('Alice', { field: 'name', ddraceOnly: true });
      assert.deepEqual(
        ddraceOnly.map(player => `${player.name}:${player.clan}@${player.server.name}`),
        ['Alice:TST@Test Server', 'Alice:OTHER@Test Server']
      );

      const player = await byName[0].toPlayer({ force: true });
      assert.equal(player.name, 'Alice');
      assert.equal(requests.at(-1), 'https://ddnet.org/players/?json2=Alice');

      assert.deepEqual(await findPlayer(''), []);
      assert.deepEqual(await findPlayer('Nobody'), []);
      assert.deepEqual(await findPlayer('tst', { field: 'clan' }), []);
      assert.ok(requests.filter(url => url === 'https://master1.ddnet.org/ddnet/15/servers.json').length >= 4);
    }
  );
});

test('findPlayer renderSkin renders through the lazy skin module and propagates invalid 0.7 part errors', async () => {
  await TeeSkin6.clearCache();
  const sheet = await makeSolidPng(512, 256, { r: 255, g: 255, b: 255, alpha: 1 });

  await withFetchStub(
    async url => {
      if (url === 'https://master1.ddnet.org/ddnet/15/servers.json') {
        return makeJsonResponse({
          servers: [
            {
              addresses: ['tw-0.6+udp://127.0.0.1:8303'],
              info: makeInfo({
                clients: [makeClient({ name: 'Skinny', skin: { name: 'default' } })]
              })
            }
          ]
        });
      }
      if (url.includes('default.png')) return makePngResponse(sheet);
      return makeJsonResponse({});
    },
    async () => {
      const [found] = await findPlayer('Skinny');
      const png = await found.renderSkin({ size: 32 });
      const metadata = await sharp(png).metadata();
      assert.equal(metadata.width, 32);
      assert.equal(metadata.height, 32);
      assert.equal(metadata.format, 'png');
    }
  );

  await TeeSkin6.clearCache();

  await withFetchStub(
    async () =>
      makeJsonResponse({
        servers: [
          {
            addresses: ['tw-0.6+udp://127.0.0.1:8303'],
            info: makeInfo({
              game_type: 'DDraceNetwork',
              version: '0.7',
              clients: [
                {
                  ...makeClient({ name: 'BadPart' }),
                  skin: {
                    body: { name: 'not-a-real-part' },
                    marking: { name: 'fox' },
                    decoration: { name: 'hair' },
                    hands: { name: 'standard' },
                    feet: { name: 'standard' },
                    eyes: { name: 'standard' }
                  }
                }
              ]
            })
          }
        ]
      }),
    async () => {
      const [found] = await findPlayer('BadPart');
      await assert.rejects(
        () => found.renderSkin(),
        error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /Unknown 0\.7 skin body asset "not-a-real-part"/.test(error.message)
      );
    }
  );
});

test('master request helpers validate responses and expose typed errors', async () => {
  const customUrl = 'https://master.example.test/servers.json';

  await withFetchStub(
    async () => makeJsonResponse({ servers: [] }),
    async requests => {
      assert.deepEqual(await makeMasterRequest(customUrl), { servers: [] });
      assert.deepEqual(await getMasterSrvData(customUrl), { servers: [] });
      assert.deepEqual(requests, [customUrl, customUrl]);
    }
  );

  await withFetchStub(
    async () => makeJsonResponse([]),
    async () => {
      await assert.rejects(
        () => makeMasterRequest(customUrl),
        error => error instanceof DDNetError && error.code === 'INVALID_RESPONSE' && error.url === customUrl
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse(null),
    async () => {
      await assert.rejects(
        () => makeMasterRequest(customUrl),
        error => error instanceof DDNetError && error.code === 'INVALID_RESPONSE'
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({ servers: [{ addresses: 'not-an-array', info: {} }] }),
    async () => {
      await assert.rejects(
        () => getMasterSrvData(customUrl),
        error => error instanceof DDNetError && error.code === 'SCHEMA' && error.url === customUrl && error.cause?.name === 'ZodError'
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({}, 503, 'Service Unavailable'),
    async () => {
      await assert.rejects(
        () => getMasterSrvData(customUrl),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && error.url === customUrl
      );
    }
  );
});
