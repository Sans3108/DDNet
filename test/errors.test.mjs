import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { importDDNet, makeJsonResponse, makePngResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { CacheManager, DDNetError } = mod;
const { fetchCachedJson, fetchCachedPng, fetchJson, fetchPng, fetchValidatedJson, isPng, parseFetchedJson } = await import('../dist/internal/http.js');
const { isEmptyObject, wrapError } = await import('../dist/internal/errors.js');

const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

test('DDNetError exposes code, status, url and cause with documented defaults', () => {
  const plain = new DDNetError();
  assert.equal(plain.name, 'DDNetError');
  assert.equal(plain.code, 'UNKNOWN');
  assert.equal(plain.status, undefined);
  assert.equal(plain.url, undefined);
  assert.equal(plain.cause, undefined);
  assert.match(plain.message, /No error message/);

  const cause = new Error('root cause');
  const detailed = new DDNetError('Detailed message', {
    code: 'HTTP',
    status: 503,
    url: 'https://example.test/data',
    cause
  });
  assert.equal(detailed.message, 'Detailed message');
  assert.equal(detailed.code, 'HTTP');
  assert.equal(detailed.status, 503);
  assert.equal(detailed.url, 'https://example.test/data');
  assert.equal(detailed.cause, cause);
  assert.ok(detailed instanceof Error);
  assert.ok(detailed instanceof DDNetError);
});

test('wrapError preserves DDNetError metadata without nesting another DDNetError as cause', () => {
  const inner = new DDNetError('inner failure', {
    code: 'SCHEMA',
    status: 502,
    url: 'https://example.test/inner',
    cause: 'zod detail'
  });

  const wrapped = wrapError(inner, 'Outer context');
  assert.equal(wrapped.message, 'Outer context: inner failure');
  assert.equal(wrapped.code, 'SCHEMA');
  assert.equal(wrapped.status, 502);
  assert.equal(wrapped.url, 'https://example.test/inner');
  assert.equal(wrapped.cause, 'zod detail');

  const innerWithoutCause = new DDNetError('inner only', { code: 'NETWORK' });
  const wrappedWithoutCause = wrapError(innerWithoutCause, 'Outer');
  assert.equal(wrappedWithoutCause.code, 'NETWORK');
  assert.equal(wrappedWithoutCause.cause, innerWithoutCause);

  const raw = new TypeError('boom');
  const wrappedRaw = wrapError(raw, 'Unknown context');
  assert.equal(wrappedRaw.code, 'UNKNOWN');
  assert.equal(wrappedRaw.message, 'Unknown context: boom');
  assert.equal(wrappedRaw.cause, raw);

  const wrappedString = wrapError('plain failure', 'String context');
  assert.equal(wrappedString.message, 'String context: plain failure');
  assert.equal(wrappedString.cause, 'plain failure');
});

test('isEmptyObject only matches plain empty objects', () => {
  assert.equal(isEmptyObject({}), true);
  assert.equal(isEmptyObject({ a: 1 }), false);
  assert.equal(isEmptyObject([]), false);
  assert.equal(isEmptyObject(null), false);
  assert.equal(isEmptyObject(''), false);
});

test('fetchJson classifies network, HTTP, not-found and invalid response failures', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = undefined;
    await assert.rejects(
      () => fetchJson('https://example.test/no-fetch', { errorMessage: 'Fetch failed' }),
      error => error instanceof DDNetError && error.code === 'UNSUPPORTED_PLATFORM' && error.url === 'https://example.test/no-fetch'
    );

    await withFetchStub(
      async () => {
        throw new TypeError('network down');
      },
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/network', { errorMessage: 'Fetch failed' }),
          error => error.code === 'NETWORK' && error.message === 'Fetch failed' && error.url === 'https://example.test/network' && error.cause instanceof TypeError
        );
      }
    );

    await withFetchStub(
      async () => makeJsonResponse({}, 503, 'Service Unavailable'),
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/http', { errorMessage: 'Fetch failed' }),
          error => error.code === 'HTTP' && error.status === 503 && /HTTP 503 Service Unavailable/.test(error.message) && error.url === 'https://example.test/http'
        );
      }
    );

    await withFetchStub(
      async () => makeJsonResponse({}, 404, 'Not Found'),
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/missing', { errorMessage: 'Fetch failed' }),
          error => error.code === 'NOT_FOUND' && error.status === 404 && error.url === 'https://example.test/missing'
        );
      }
    );

    await withFetchStub(
      async () => new Response('{invalid json', { status: 200, headers: { 'content-type': 'application/json' } }),
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/bad-json', { errorMessage: 'Fetch failed' }),
          error => error.code === 'INVALID_RESPONSE' && /Invalid JSON response from/.test(error.message) && error.cause instanceof SyntaxError
        );
      }
    );

    await withFetchStub(
      async () => new Response('"just a string"', { status: 200, headers: { 'content-type': 'application/json' } }),
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/string', { errorMessage: 'Fetch failed' }),
          error => error.code === 'INVALID_RESPONSE' && /Unexpected JSON string response/.test(error.message)
        );
      }
    );

    await withFetchStub(
      async () =>
        ({
          ok: true,
          status: 200,
          statusText: 'OK',
          async text() {
            throw new Error('stream failed');
          }
        })(),
      async () => {
        await assert.rejects(
          () => fetchJson('https://example.test/stream', { errorMessage: 'Fetch failed' }),
          error => error.code === 'NETWORK' && error.cause instanceof Error
        );
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchJson sends custom headers and accepts a JSON array', async () => {
  let receivedHeaders;
  await withFetchStub(
    async (_url, init) => {
      receivedHeaders = init?.headers;
      return makeJsonResponse([1, 2, 3]);
    },
    async () => {
      assert.deepEqual(await fetchJson('https://example.test/headers', { errorMessage: 'Fetch failed', headers: { 'X-Test': 'yes' } }), [1, 2, 3]);
    }
  );
  assert.deepEqual(receivedHeaders, { 'X-Test': 'yes' });
});

test('parseFetchedJson classifies not-found and schema errors with context', () => {
  const schema = z.array(z.number());

  assert.throws(
    () => parseFetchedJson({}, { url: 'https://example.test/x', schema, label: 'numbers', isNotFound: isEmptyObject, notFoundMessage: 'Nothing here.' }),
    error => error instanceof DDNetError && error.code === 'NOT_FOUND' && error.message === 'Nothing here.' && error.url === 'https://example.test/x'
  );

  assert.throws(
    () => parseFetchedJson({}, { url: 'https://example.test/x', schema, label: 'numbers' }),
    error => error instanceof DDNetError && error.code === 'SCHEMA' && /Invalid numbers response from/.test(error.message) && error.cause instanceof z.ZodError
  );
});

test('fetchValidatedJson validates payloads and reports schema errors', async () => {
  const schema = z.object({ name: z.string() });

  await withFetchStub(
    async url => (url.endsWith('/good') ? makeJsonResponse({ name: 'ok' }) : makeJsonResponse({ name: 42 })),
    async () => {
      assert.deepEqual(await fetchValidatedJson({ url: 'https://example.test/good', schema, label: 'thing', errorMessage: 'Fetch failed' }), { name: 'ok' });

      await assert.rejects(
        () => fetchValidatedJson({ url: 'https://example.test/bad', schema, label: 'thing', errorMessage: 'Fetch failed' }),
        error => error.code === 'SCHEMA' && error.url === 'https://example.test/bad' && error.cause instanceof z.ZodError
      );
    }
  );
});

test('fetchCachedJson validates before caching, applies defaults on cache hits, evicts invalid cache entries and honors force', async () => {
  const cache = new CacheManager('validation-before-cache', 1000);
  const schema = z.object({ value: z.number().default(5) });
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse(calls === 1 ? { invalid: true } : { value: 7 });
    },
    async () => {
      await assert.rejects(
        () =>
          fetchCachedJson({
            url: 'https://example.test/data',
            schema: z.object({ value: z.number() }),
            label: 'data',
            cache,
            errorMessage: 'Request failed'
          }),
        error => error.code === 'SCHEMA'
      );

      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/data', schema, label: 'data', cache, errorMessage: 'Request failed' }), { value: 7 });
      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/data', schema, label: 'data', cache, errorMessage: 'Request failed' }), { value: 7 });
      assert.equal(calls, 2);

      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/data', schema, label: 'data', cache, force: true, errorMessage: 'Request failed' }), { value: 7 });
      assert.equal(calls, 3);
    }
  );

  await cache.set('https://example.test/default-hit', {});
  calls = 0;
  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse({ value: 9 });
    },
    async () => {
      assert.deepEqual(
        await fetchCachedJson({
          url: 'https://example.test/default-hit',
          schema,
          label: 'data',
          cache,
          errorMessage: 'Request failed'
        }),
        { value: 5 }
      );
      assert.equal(calls, 0);
    }
  );

  await cache.set('https://example.test/bad-cache', { value: 'not-a-number' });
  calls = 0;
  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse({ value: 11 });
    },
    async () => {
      assert.deepEqual(await fetchCachedJson({ url: 'https://example.test/bad-cache', schema, label: 'data', cache, errorMessage: 'Request failed' }), { value: 11 });
      assert.equal(calls, 1);
    }
  );
});

test('fetchCachedJson does not cache upstream not-found payloads', async () => {
  const cache = new CacheManager('not-found-cache', 1000);
  const schema = z.object({ name: z.string() });
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makeJsonResponse({});
    },
    async () => {
      for (let i = 0; i < 2; i++) {
        await assert.rejects(
          () =>
            fetchCachedJson({
              url: 'https://example.test/missing',
              schema,
              label: 'thing',
              cache,
              errorMessage: 'Fetch failed',
              isNotFound: isEmptyObject,
              notFoundMessage: 'Thing missing.'
            }),
          error => error.code === 'NOT_FOUND' && error.message === 'Thing missing.'
        );
      }
      assert.equal(calls, 2);
    }
  );
});

test('fetchPng validates status, content type and PNG signature', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = undefined;
    await assert.rejects(
      () => fetchPng('https://example.test/no-fetch', 'PNG failed'),
      error => error.code === 'UNSUPPORTED_PLATFORM'
    );

    await withFetchStub(
      async () => {
        throw new TypeError('offline');
      },
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/network', 'PNG failed'),
          error => error.code === 'NETWORK' && error.cause instanceof TypeError
        );
      }
    );

    await withFetchStub(
      async () => new Response('', { status: 404 }),
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/missing', 'PNG failed', 'Skin missing!'),
          error => error.code === 'NOT_FOUND' && error.status === 404 && error.message === 'Skin missing!'
        );
      }
    );

    await withFetchStub(
      async () => new Response('', { status: 500, statusText: 'Server Error' }),
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/error', 'PNG failed'),
          error => error.code === 'HTTP' && error.status === 500 && /HTTP 500 Server Error/.test(error.message)
        );
      }
    );

    await withFetchStub(
      async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/html', 'PNG failed'),
          error => error.code === 'INVALID_RESPONSE' && /expected "image\/png"/.test(error.message)
        );
      }
    );

    await withFetchStub(
      async () => makePngResponse(new TextEncoder().encode('not a png')),
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/not-png', 'PNG failed'),
          error => error.code === 'INVALID_RESPONSE' && /Invalid PNG response/.test(error.message)
        );
      }
    );

    await withFetchStub(
      async () =>
        ({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'content-type': 'image/png' }),
          async arrayBuffer() {
            throw new Error('body failed');
          }
        })(),
      async () => {
        await assert.rejects(
          () => fetchPng('https://example.test/body', 'PNG failed'),
          error => error.code === 'NETWORK' && error.cause instanceof Error
        );
      }
    );

    await withFetchStub(
      async () => new Response(pngBytes, { status: 200, headers: { 'content-type': 'image/png; charset=binary' } }),
      async () => {
        assert.deepEqual(await fetchPng('https://example.test/valid', 'PNG failed'), pngBytes);
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('isPng checks the complete PNG signature', () => {
  assert.equal(isPng(pngBytes), true);
  assert.equal(isPng(pngBytes.subarray(0, 8)), true);
  assert.equal(isPng(pngBytes.subarray(0, 7)), false);
  assert.equal(isPng(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8])), false);
});

test('fetchCachedPng caches validated PNGs, evicts invalid cache values and honors force', async () => {
  const cache = new CacheManager('png-cache', 1000);
  let calls = 0;

  await cache.set('https://example.test/skin.png', new Uint8Array([1, 2, 3]));
  await withFetchStub(
    async () => {
      calls++;
      return makePngResponse(pngBytes);
    },
    async () => {
      assert.deepEqual(await fetchCachedPng({ url: 'https://example.test/skin.png', cache, errorMessage: 'PNG failed' }), pngBytes);
      assert.equal(calls, 1);

      assert.deepEqual(await fetchCachedPng({ url: 'https://example.test/skin.png', cache, errorMessage: 'PNG failed' }), pngBytes);
      assert.equal(calls, 1);

      assert.deepEqual(await fetchCachedPng({ url: 'https://example.test/skin.png', cache, force: true, errorMessage: 'PNG failed' }), pngBytes);
      assert.equal(calls, 2);
    }
  );
});
