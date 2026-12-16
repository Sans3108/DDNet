import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet, makeJsonResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Community, Info } = mod;

test('Community handles an optional icon.servers field', () => {
  const community = new Community({
    id: 'example',
    name: 'Example Community',
    has_finishes: false,
    icon: {
      sha256: 'abc',
      url: 'https://example.com/icon.png'
    },
    contact_urls: []
  });

  assert.deepEqual(community.serverLocations, []);
  assert.deepEqual(community.getAllServerAddresses(), []);
});

test('Info accepts payloads without servers-kog and only injects servers for the ddnet community', async () => {
  const fixture = {
    'servers': [{ name: 'GER', flagId: 276, servers: { DDNet: ['1.2.3.4:8303'] } }],
    'communities': [
      { id: 'ddnet', name: 'DDraceNetwork', has_finishes: true, icon: { sha256: 'a', url: 'https://example.com/a.png' }, contact_urls: [] },
      { id: 'kog', name: 'KoG', has_finishes: false, icon: { sha256: 'b', url: 'https://example.com/b.png' }, contact_urls: [] }
    ],
    'community-icons-download-url': 'https://example.com/icons/',
    'news': 'News',
    'map-download-url': 'https://example.com/maps/',
    'location': 'GER',
    'version': '18.0',
    'stun-servers-ipv6': [],
    'stun-servers-ipv4': [],
    'warn-pnglite-incompatible-images': false
  };

  await withFetchStub(
    async () => makeJsonResponse(fixture),
    async () => {
      const info = await Info.new(true);
      const ddnet = info.communities.find(community => community.id === 'ddnet');
      const kog = info.communities.find(community => community.id === 'kog');

      assert.deepEqual(ddnet?.getAllServerAddresses(), ['1.2.3.4:8303']);
      assert.deepEqual(kog?.getAllServerAddresses(), []);
    }
  );
});
