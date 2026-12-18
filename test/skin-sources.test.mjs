import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillRect, importDDNet, makePngResponse, makeRaw, toRawPng, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { DDNetError, DEFAULT_TEE_SKIN_6_SOURCES, TeeSkin6, TeeSkin7, createSkinSource, renderTee } = mod;

const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const DEFAULT_URLS = ['https://skins.ddnet.org/skin/community/', 'https://skins.ddnet.org/skin/', 'https://skins.ddstats.tw/', 'https://skins.tee.world/'];

test('default 0.6 skin sources are ordered official-first and URL-encode names', async () => {
  await TeeSkin6.clearCache();
  assert.deepEqual(
    DEFAULT_TEE_SKIN_6_SOURCES.map(source => source.id),
    ['ddnet-community', 'ddnet-normal', 'ddstats', 'tee-world']
  );
  assert.deepEqual(
    DEFAULT_TEE_SKIN_6_SOURCES.map(source => source.buildUrl('Ablush NeoN')),
    DEFAULT_URLS.map(base => `${base}Ablush%20NeoN.png`)
  );

  const source = createSkinSource('special', 'https://example.test/api');
  assert.equal(source.buildUrl('a & b?c#d+e%20f'), 'https://example.test/api/a%20%26%20b%3Fc%23d%2Be%2520f.png');

  await withFetchStub(
    async () => makePngResponse(validPng),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'Ablush NeoN' });
      assert.deepEqual(new Uint8Array(await skin.getSkinFileBuf()), validPng);
      assert.deepEqual(requests, ['https://skins.ddnet.org/skin/community/Ablush%20NeoN.png']);
    }
  );
});

test('0.6 skin fetching falls back through sources on misses and invalid responses', async () => {
  await TeeSkin6.clearCache();
  const responses = [() => new Response('', { status: 404 }), () => new Response('invalid', { status: 400 }), () => new Response('<html>not png</html>', { status: 200, headers: { 'content-type': 'text/html' } }), () => makePngResponse(validPng)];

  await withFetchStub(
    async () => responses.shift()(),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'glowfox' });
      assert.deepEqual(new Uint8Array(await skin.getSkinFileBuf()), validPng);
      assert.deepEqual(
        requests,
        DEFAULT_URLS.map(base => `${base}glowfox.png`)
      );
    }
  );

  await TeeSkin6.clearCache();
});

test('resolved source caching avoids re-probing earlier sources when byte cache misses', async () => {
  await TeeSkin6.clearCache();
  let calls = 0;

  await withFetchStub(
    async url => {
      calls++;
      if (url.includes('skins.ddstats.tw')) return makePngResponse(validPng);
      return new Response('', { status: 404 });
    },
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'community-only' });
      await skin.getSkinFileBuf();
      assert.equal(requests.length, 3);
      assert.equal(requests[2], 'https://skins.ddstats.tw/community-only.png');

      await TeeSkin6.cache.delete('https://skins.ddstats.tw/community-only.png');
      await skin.getSkinFileBuf();
      assert.equal(requests.length, 4);
      assert.equal(requests[3], 'https://skins.ddstats.tw/community-only.png');
      assert.equal(calls, 4);

      const beforeForce = requests.length;
      await skin.getSkinFileBuf({ force: true });
      const forcedRequests = requests.slice(beforeForce);
      assert.equal(forcedRequests[0], 'https://skins.ddnet.org/skin/community/community-only.png');
      assert.equal(forcedRequests.at(-1), 'https://skins.ddstats.tw/community-only.png');
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching returns NOT_FOUND when every source misses and does not negatively cache', async () => {
  await TeeSkin6.clearCache();

  await withFetchStub(
    async () => new Response('', { status: 404 }),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'definitely-missing' });
      for (let i = 0; i < 2; i++) {
        await assert.rejects(
          () => skin.getSkinFileBuf(),
          error =>
            error instanceof DDNetError &&
            error.code === 'NOT_FOUND' &&
            /Skin "definitely-missing" was not found in any configured source\./.test(error.message) &&
            Array.isArray(error.cause) &&
            error.cause.length === 4 &&
            error.cause.map(attempt => attempt.sourceId).join(',') === 'ddnet-community,ddnet-normal,ddstats,tee-world'
        );
      }
      assert.equal(requests.length, 8);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching surfaces invalid-response errors when no source serves a valid PNG', async () => {
  await TeeSkin6.clearCache();

  await withFetchStub(
    async () =>
      new Response('<html>maintenance</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      }),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'broken' });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error => error instanceof DDNetError && error.code === 'INVALID_RESPONSE' && error.url === 'https://skins.ddnet.org/skin/community/broken.png' && error.cause.length === 4
      );
      assert.equal(requests.length, 4);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching falls back on provider errors and surfaces the primary error when all fail', async () => {
  await TeeSkin6.clearCache();

  await withFetchStub(
    async url => {
      if (url.includes('skins.ddnet.org')) return new Response('', { status: 503 });
      if (url.includes('ddstats')) return makePngResponse(validPng);
      return new Response('', { status: 404 });
    },
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'flaky' });
      assert.deepEqual(new Uint8Array(await skin.getSkinFileBuf()), validPng);
      assert.deepEqual(requests, ['https://skins.ddnet.org/skin/community/flaky.png', 'https://skins.ddnet.org/skin/flaky.png', 'https://skins.ddstats.tw/flaky.png']);
    }
  );

  await TeeSkin6.clearCache();

  await withFetchStub(
    async url => {
      if (url.includes('skins.ddnet.org/skin/community/')) return new Response('', { status: 404 });
      if (url === 'https://skins.ddnet.org/skin/very-flaky.png') return new Response('', { status: 503, statusText: 'Down' });
      if (url.includes('ddstats')) {
        throw new TypeError('network down');
      }
      return new Response('', { status: 404 });
    },
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'very-flaky' });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error =>
          error instanceof DDNetError &&
          error.code === 'HTTP' &&
          error.status === 503 &&
          error.url === 'https://skins.ddnet.org/skin/very-flaky.png' &&
          /Failed to fetch skin "very-flaky" from all configured sources/.test(error.message) &&
          error.cause.length === 4 &&
          error.cause.find(attempt => attempt.sourceId === 'ddstats')?.code === 'NETWORK'
      );
      assert.equal(requests.length, 4);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching honors fallbackOnError=false for provider errors but still falls through misses', async () => {
  await TeeSkin6.clearCache();

  await withFetchStub(
    async () => new Response('', { status: 500, statusText: 'Error' }),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'strict', fallbackOnError: false });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error => error instanceof DDNetError && error.code === 'HTTP' && error.status === 500
      );
      assert.deepEqual(requests, ['https://skins.ddnet.org/skin/community/strict.png']);
    }
  );

  await TeeSkin6.clearCache();

  await withFetchStub(
    async url => (url.includes('skins.ddnet.org/skin/community/') ? new Response('', { status: 404 }) : makePngResponse(validPng)),
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'strict-miss', fallbackOnError: false });
      assert.deepEqual(new Uint8Array(await skin.getSkinFileBuf()), validPng);
      assert.equal(requests.length, 2);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching enforces per-source timeouts and aborts the request signal', async () => {
  await TeeSkin6.clearCache();
  let observedSignal;
  const started = Date.now();

  await withFetchStub(
    async (_url, init) => {
      observedSignal = init?.signal;
      return await new Promise(() => {});
    },
    async () => {
      const skin = new TeeSkin6({
        skinResource: 'slow',
        skinSources: [createSkinSource('slow', 'https://slow.example.test/')],
        timeoutMs: 25
      });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error => error instanceof DDNetError && error.code === 'TIMEOUT' && error.url === 'https://slow.example.test/slow.png' && error.cause.length === 1 && error.cause[0].code === 'TIMEOUT'
      );
    }
  );

  assert.ok(Date.now() - started < 2000);
  assert.ok(observedSignal instanceof AbortSignal);
  assert.equal(observedSignal.aborted, true);
  await TeeSkin6.clearCache();
});

test('0.6 skin options validate sources, timeout and explicit skinDbUrl behavior', async () => {
  assert.throws(
    () => new TeeSkin6({ skinSources: [] }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );
  assert.throws(
    () => new TeeSkin6({ skinDbUrl: '   ' }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );
  for (const timeoutMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => new TeeSkin6({ timeoutMs }),
      error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
    );
  }

  await TeeSkin6.clearCache();

  await withFetchStub(
    async () => new Response('', { status: 404 }),
    async requests => {
      const skin = new TeeSkin6({
        skinResource: 'override',
        skinDbUrl: 'https://mirror.example.test/skins'
      });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error => error.code === 'NOT_FOUND' && error.cause.length === 1 && error.cause[0].sourceId === 'custom'
      );
      assert.deepEqual(requests, ['https://mirror.example.test/skins/override.png']);
    }
  );

  await TeeSkin6.clearCache();

  await withFetchStub(
    async url => (url.startsWith('https://second.example.test/') ? makePngResponse(validPng) : new Response('', { status: 404 })),
    async requests => {
      const skin = new TeeSkin6({
        skinResource: 'chain',
        skinSources: [createSkinSource('first', 'https://first.example.test/'), createSkinSource('second', 'https://second.example.test/')]
      });
      await skin.getSkinFileBuf();
      assert.deepEqual(requests, ['https://first.example.test/chain.png', 'https://second.example.test/chain.png']);
    }
  );

  await TeeSkin6.clearCache();

  await withFetchStub(
    async () => new Response('', { status: 404 }),
    async requests => {
      const skin = new TeeSkin6({
        skinResource: 'precedence',
        skinDbUrl: 'https://explicit.example.test/',
        skinSources: [createSkinSource('ignored', 'https://ignored.example.test/')]
      });
      await assert.rejects(
        () => skin.getSkinFileBuf(),
        error => error.code === 'NOT_FOUND' && error.cause.length === 1
      );
      assert.deepEqual(requests, ['https://explicit.example.test/precedence.png']);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 skin fetching deduplicates concurrent in-flight requests', async () => {
  await TeeSkin6.clearCache();
  let resolveFetch;
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return await new Promise(resolve => {
        resolveFetch = () => resolve(makePngResponse(validPng));
      });
    },
    async () => {
      const first = new TeeSkin6({ skinResource: 'concurrent' });
      const second = new TeeSkin6({ skinResource: 'concurrent' });
      const pending = [first.getSkinFileBuf(), second.getSkinFileBuf()];
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(calls, 1);
      resolveFetch();
      const results = await Promise.all(pending);
      assert.deepEqual(new Uint8Array(results[0]), validPng);
      assert.deepEqual(new Uint8Array(results[1]), validPng);
    }
  );

  await TeeSkin6.clearCache();
});

test('0.6 force requests deduplicate with each other', async () => {
  await TeeSkin6.clearCache();
  let calls = 0;
  const resolvers = [];

  await withFetchStub(
    async () => {
      calls++;
      return await new Promise(resolve => {
        resolvers.push(() => resolve(makePngResponse(validPng)));
      });
    },
    async () => {
      const first = new TeeSkin6({ skinResource: 'force-concurrent' });
      const second = new TeeSkin6({ skinResource: 'force-concurrent' });
      const pending = [first.getSkinFileBuf({ force: true }), second.getSkinFileBuf({ force: true })];
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(calls, 1);
      resolvers[0]();
      const results = await Promise.all(pending);
      assert.deepEqual(new Uint8Array(results[0]), validPng);
      assert.deepEqual(new Uint8Array(results[1]), validPng);
    }
  );

  await TeeSkin6.clearCache();
});

test('TeeSkin7 enforces per-part timeouts and validates timeoutMs', async () => {
  await TeeSkin7.clearCache();
  assert.throws(
    () => new TeeSkin7({ timeoutMs: 0 }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );
  assert.throws(
    () => new TeeSkin7({ timeoutMs: Number.POSITIVE_INFINITY }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );

  const signals = [];
  await withFetchStub(
    async (_url, init) => {
      signals.push(init?.signal);
      return await new Promise(() => {});
    },
    async () => {
      const skin = new TeeSkin7({ baseUrl: 'https://slow-parts.example.test/', timeoutMs: 25 });
      await assert.rejects(
        () => skin.render({ size: 1 }),
        error => error instanceof DDNetError && error.code === 'TIMEOUT' && error.url.startsWith('https://slow-parts.example.test/')
      );
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  );

  assert.equal(signals.length, 3);
  assert.ok(signals.every(signal => signal instanceof AbortSignal && signal.aborted));
  await TeeSkin7.clearCache();
});

test('renderTee forwards 0.6 skinOptions and resolves custom sources', async () => {
  await TeeSkin6.clearCache();
  const sheetRaw = makeRaw(512, 256);
  fillRect(sheetRaw, 0, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 192, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 384, 64, 128, 64, [255, 0, 0]);
  fillRect(sheetRaw, 384, 128, 128, 128, [255, 0, 0]);
  const sheetPng = await toRawPng(sheetRaw);

  await withFetchStub(
    async () => makePngResponse(sheetPng),
    async requests => {
      await renderTee({ name: 'custom-name' }, { size: 32 }, { skinDbUrl: 'https://custom-skins.example.test/' });
      assert.deepEqual(requests, ['https://custom-skins.example.test/custom-name.png']);

      await renderTee(
        { name: 'second-name' },
        { size: 32 },
        {
          skinSources: [createSkinSource('test-source', 'https://sources.example.test/skins')]
        }
      );
      assert.deepEqual(requests.at(-1), 'https://sources.example.test/skins/second-name.png');
    }
  );

  await TeeSkin6.clearCache();
});

test('TeeSkin7 supports a custom asset baseUrl', async () => {
  await TeeSkin7.clearCache();
  const png = makePngResponse(validPng);

  await withFetchStub(
    async () => png,
    async requests => {
      const skin = new TeeSkin7({ baseUrl: 'https://parts.example.test/skins' });
      await skin.render({ size: 1 }).catch(() => {});
      assert.deepEqual(requests.sort(), ['https://parts.example.test/skins/body/standard.png', 'https://parts.example.test/skins/eyes/standard.png', 'https://parts.example.test/skins/feet/standard.png']);
    }
  );

  await TeeSkin7.clearCache();
});
