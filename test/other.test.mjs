import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, loadFixture, makeJsonResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Community, DDNetError, Info, ServerStatus, ServerStatuses } = mod;

const infoFixture = await loadFixture('info.json');
const statusFixture = await loadFixture('status.json');

test('Community handles optional icon.servers and contact_urls', () => {
  const community = new Community({
    id: 'example',
    name: 'Example Community',
    has_finishes: false,
    icon: {
      sha256: 'abc',
      url: 'https://example.com/icon.png'
    },
    contact_urls: ['https://example.com/contact']
  });

  assert.deepEqual(community.serverLocations, []);
  assert.deepEqual(community.getAllServerAddresses(), []);
  assert.deepEqual(community.contactUrls, ['https://example.com/contact']);
  assert.equal(community.icon.sha256, 'abc');
  assert.equal(community.toString(), 'Example Community');

  const noContacts = new Community({
    id: 'example2',
    name: 'No Contacts',
    has_finishes: true,
    icon: { sha256: 'def', url: 'https://example.com/icon2.png' }
  });
  assert.deepEqual(noContacts.contactUrls, []);
});

test('Community server locations expose region, flag id and typed server addresses', () => {
  const community = new Community({
    id: 'example',
    name: 'Example',
    has_finishes: true,
    icon: {
      sha256: 'abc',
      url: 'https://example.com/icon.png',
      servers: [
        { name: 'GER', flagId: 276, servers: { DDNet: ['1.2.3.4:8303'], Race: ['5.6.7.8:8303'] } },
        { name: 'USA', flagId: 840, servers: { DDNet: ['9.9.9.9:8303'] } }
      ]
    },
    contact_urls: []
  });

  assert.equal(community.serverLocations.length, 2);
  assert.equal(community.serverLocations[0].region, 'GER');
  assert.equal(community.serverLocations[0].flagId, 276);
  assert.deepEqual(community.serverLocations[0].types, [
    { name: 'DDNet', addresses: ['1.2.3.4:8303'] },
    { name: 'Race', addresses: ['5.6.7.8:8303'] }
  ]);
  assert.deepEqual(community.getAllServerAddresses(), ['1.2.3.4:8303', '5.6.7.8:8303', '9.9.9.9:8303']);
});

test('Info.new parses the recorded live payload and injects ddnet top-level servers', async () => {
  await Info.clearCache();
  const topLevelAddresses = infoFixture.servers.flatMap(location => Object.values(location.servers).flat());

  await withFetchStub(
    async () => makeJsonResponse(infoFixture),
    async requests => {
      const info = await Info.new({ force: true });
      assert.deepEqual(requests, ['https://info.ddnet.org/info']);

      assert.equal(info.communities.length, infoFixture.communities.length);
      const ddnet = info.communities.find(community => community.id === 'ddnet');
      assert.ok(ddnet);
      assert.deepEqual(ddnet.getAllServerAddresses(), topLevelAddresses);
      assert.deepEqual(ddnet.contactUrls, infoFixture.communities.find(community => community.id === 'ddnet').contact_urls);

      const kogFixture = infoFixture.communities.find(community => community.id === 'kog');
      const kog = info.communities.find(community => community.id === 'kog');
      assert.deepEqual(
        kog.getAllServerAddresses(),
        (kogFixture.icon.servers ?? []).flatMap(location => Object.values(location.servers).flat())
      );
      assert.deepEqual(kog.contactUrls, kogFixture.contact_urls);

      assert.equal(info.communityIconsDownloadUrl, infoFixture['community-icons-download-url']);
      assert.equal(info.news, infoFixture.news);
      assert.equal(info.mapDownloadUrl, infoFixture['map-download-url']);
      assert.equal(info.version, infoFixture.version);
      assert.equal(info.other.location, infoFixture.location);
      assert.deepEqual(info.other.stunServersIpv6, infoFixture['stun-servers-ipv6']);
      assert.deepEqual(info.other.stunServersIpv4, infoFixture['stun-servers-ipv4']);
      assert.equal(info.other.warnPngliteIncompatibleImages, infoFixture['warn-pnglite-incompatible-images']);
      assert.deepEqual(
        info.getAllServerAddresses(),
        info.communities.flatMap(community => community.getAllServerAddresses())
      );
    }
  );

  await Info.clearCache();
});

test('Info.new tolerates omitted optional fields from the upstream script', async () => {
  const minimal = {
    'community-icons-download-url': 'https://info.ddnet.org/icons'
  };

  await withFetchStub(
    async () => makeJsonResponse(minimal),
    async () => {
      const info = await Info.new({ force: true });
      assert.deepEqual(info.communities, []);
      assert.equal(info.communityIconsDownloadUrl, 'https://info.ddnet.org/icons');
      assert.equal(info.news, null);
      assert.equal(info.mapDownloadUrl, null);
      assert.equal(info.version, null);
      assert.deepEqual(info.other, {
        location: null,
        stunServersIpv6: [],
        stunServersIpv4: [],
        warnPngliteIncompatibleImages: false
      });
      assert.deepEqual(info.getAllServerAddresses(), []);
    }
  );
});

test('Info.new caches, honors force, refreshes in place and preserves error metadata', async () => {
  await Info.clearCache();
  let call = 0;

  await withFetchStub(
    async () => {
      call++;
      return makeJsonResponse({
        ...infoFixture,
        version: call === 1 ? '1.0' : '2.0'
      });
    },
    async requests => {
      const info = await Info.new();
      assert.equal(info.version, '1.0');
      await Info.new();
      assert.equal(call, 1);
      await Info.new({ force: true });
      assert.equal(call, 2);
      assert.equal(requests.length, 2);

      const refreshed = await info.refresh();
      assert.equal(refreshed, info);
      assert.equal(info.version, call === 1 ? '1.0' : '2.0');
      assert.equal(call, 3);
    }
  );

  const broken = Object.create(Info.prototype);
  await withFetchStub(
    async () => makeJsonResponse({}, 500, 'Down'),
    async () => {
      await assert.rejects(
        () => broken.refresh(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 500 && error.url === 'https://info.ddnet.org/info' && /Failed to refresh server info:/.test(error.message)
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({ not: 'valid' }),
    async () => {
      await assert.rejects(
        () => Info.new({ force: true }),
        error => error instanceof DDNetError && error.code === 'SCHEMA' && error.url === 'https://info.ddnet.org/info'
      );
    }
  );

  await Info.clearCache();
});

test('ServerStatuses.new parses the recorded live status payload and maps units to camelCase fields', async () => {
  const first = statusFixture.servers[0];

  await withFetchStub(
    async () => makeJsonResponse(statusFixture),
    async requests => {
      const statuses = await ServerStatuses.new();
      assert.deepEqual(requests, ['https://ddnet.org/status/json/stats.json']);
      assert.equal(statuses.servers.length, statusFixture.servers.length);
      assert.equal(statuses.lastUpdatedTimestamp, Number(statusFixture.updated) * 1000);
      assert.equal(statuses.reload, false);

      const server = statuses.servers[0];
      assert.ok(server instanceof ServerStatus);
      assert.equal(server.name, first.name);
      assert.equal(server.domain, first.type);
      assert.equal(server.host, first.host);
      assert.equal(server.location, first.location);
      assert.equal(server.online4, first.online4);
      assert.equal(server.online6, first.online6);
      assert.equal(server.uptime, first.uptime === undefined ? null : String(first.uptime));
      assert.equal(server.load, first.load ?? null);
      assert.equal(server.cpu, first.cpu ?? null);
      assert.equal(server.networkRxBytesPerSecond, first.network_rx ?? null);
      assert.equal(server.networkTxBytesPerSecond, first.network_tx ?? null);
      assert.equal(server.packetsRxPerSecond, first.packets_rx ?? null);
      assert.equal(server.packetsTxPerSecond, first.packets_tx ?? null);
      assert.equal(server.memoryTotalKb, first.memory_total ?? null);
      assert.equal(server.memoryUsedKb, first.memory_used ?? null);
      assert.equal(server.swapTotalKb, first.swap_total ?? null);
      assert.equal(server.swapUsedKb, first.swap_used ?? null);
      assert.equal(server.hddTotalMb, first.hdd_total ?? null);
      assert.equal(server.hddUsedMb, first.hdd_used ?? null);
    }
  );
});

test('ServerStatuses accepts numeric updated timestamps, reload and numeric uptime, and defaults missing optional fields', async () => {
  const payload = {
    servers: [
      {
        name: 'TEST',
        type: 'test.ddnet.org',
        host: '1.2.3.4',
        location: 'Somewhere',
        online4: true,
        online6: false,
        uptime: 3600
      }
    ],
    updated: 1700000000,
    reload: true
  };

  await withFetchStub(
    async () => makeJsonResponse(payload),
    async () => {
      const statuses = await ServerStatuses.new();
      assert.equal(statuses.lastUpdatedTimestamp, 1700000000 * 1000);
      assert.equal(statuses.reload, true);
      const server = statuses.servers[0];
      assert.equal(server.uptime, '3600');
      assert.equal(server.load, null);
      assert.equal(server.cpu, null);
      assert.equal(server.networkRxBytesPerSecond, null);
      assert.equal(server.memoryTotalKb, null);
      assert.equal(server.hddUsedMb, null);
    }
  );
});

test('ServerStatuses refresh mutates in place, keeps metadata on errors and rejects invalid payloads', async () => {
  let call = 0;
  await withFetchStub(
    async () => {
      call++;
      return makeJsonResponse({
        servers: [],
        updated: call === 1 ? '10' : '20'
      });
    },
    async () => {
      const statuses = await ServerStatuses.new();
      assert.equal(statuses.lastUpdatedTimestamp, 10_000);
      const refreshed = await statuses.refresh();
      assert.equal(refreshed, statuses);
      assert.equal(statuses.lastUpdatedTimestamp, 20_000);
    }
  );

  const statuses = Object.create(ServerStatuses.prototype);
  await withFetchStub(
    async () => makeJsonResponse({}, 503, 'Down'),
    async () => {
      await assert.rejects(
        () => statuses.refresh(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 503 && /Failed to refresh server statuses:/.test(error.message)
      );
    }
  );

  await withFetchStub(
    async () => makeJsonResponse({ servers: [], updated: 'not-a-number' }),
    async () => {
      await assert.rejects(
        () => ServerStatuses.new(),
        error => error instanceof DDNetError && error.code === 'SCHEMA' && error.url === 'https://ddnet.org/status/json/stats.json'
      );
    }
  );
});
