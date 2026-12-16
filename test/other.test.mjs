import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importDDNet } from './helpers.mjs';

const { mod } = await importDDNet();
const { Community } = mod;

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
