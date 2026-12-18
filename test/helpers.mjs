import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

/**
 * Import the built Node entry point.
 */
export async function importDDNet() {
  const mod = await import('../dist/DDNet.js');
  return { mod };
}

/**
 * Loads a recorded live response fixture from `test/fixtures`.
 */
export async function loadFixture(name) {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return JSON.parse(await readFile(url, 'utf8'));
}

export function makeJsonResponse(data, status = 200, statusText = '') {
  return new Response(JSON.stringify(data), {
    status,
    statusText,
    headers: { 'content-type': 'application/json' }
  });
}

export function makePngResponse(bytes, status = 200, statusText = '') {
  return new Response(bytes, {
    status,
    statusText,
    headers: { 'content-type': 'image/png' }
  });
}

/**
 * Temporarily replaces global fetch with an async handler and records requests.
 */
export async function withFetchStub(handler, fn) {
  const originalFetch = globalThis.fetch;
  const requests = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    requests.push(url);
    return await handler(url, init);
  };

  try {
    return await fn(requests);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export const SERVER_TYPE_NAMES = ['Novice', 'Moderate', 'Brutal', 'Insane', 'Dummy', 'DDmaX.Easy', 'DDmaX.Next', 'DDmaX.Pro', 'DDmaX.Nut', 'Oldschool', 'Solo', 'Race', 'Fun', 'Event'];

export function makeTypes(overrides = {}) {
  return Object.fromEntries(
    SERVER_TYPE_NAMES.map(type => [
      type,
      {
        points: { rank: null, total: 0 },
        team_rank: { rank: null },
        rank: { rank: null },
        maps: {},
        ...(overrides[type] ?? {})
      }
    ])
  );
}

export function makePlayerData(overrides = {}) {
  return {
    player: 'Test Player',
    points: { rank: 1, points: 10, total: 100 },
    team_rank: { rank: null },
    rank: { rank: null },
    points_last_year: { rank: null },
    points_last_month: { rank: null },
    points_last_week: { rank: null },
    favorite_server: { server: 'GER' },
    first_finish: { timestamp: 1438531140, map: 'Kobra 4', time: 10 },
    last_finishes: [],
    favorite_partners: [],
    types: makeTypes(),
    deleted_ranks: [],
    activity: [],
    hours_played_past_365_days: 0,
    ...overrides
  };
}

export function makeMapData(overrides = {}) {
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

export async function makeSolidPng(width, height, color) {
  return await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: color
    }
  })
    .png()
    .toBuffer();
}

export function makeRaw(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

export function fillRect(raw, x, y, width, height, [r, g, b, a = 255]) {
  for (let py = y; py < y + height; py++) {
    for (let px = x; px < x + width; px++) {
      const index = (py * raw.width + px) * 4;
      raw.data[index] = r;
      raw.data[index + 1] = g;
      raw.data[index + 2] = b;
      raw.data[index + 3] = a;
    }
  }
}

export function pixelAt(raw, x, y) {
  const index = (y * raw.width + x) * 4;
  return [...raw.data.subarray(index, index + 4)];
}

export function toRawPng(raw) {
  return sharp(Buffer.from(raw.data), { raw: { width: raw.width, height: raw.height, channels: 4 } })
    .png()
    .toBuffer();
}
