/**
 * Import the built Node entry point.
 */
export async function importDDNet() {
  const mod = await import('../dist/DDNet.js');
  return { mod };
}

export function makeJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

export function makePngResponse(bytes, status = 200) {
  return new Response(bytes, {
    status,
    headers: { 'content-type': 'image/png' }
  });
}

/**
 * Temporarily replaces global fetch with an async handler and records request URLs.
 */
export async function withFetchStub(handler, fn) {
  const originalFetch = globalThis.fetch;
  const requests = [];

  globalThis.fetch = async input => {
    const url = String(input);
    requests.push(url);
    return await handler(url);
  };

  try {
    return await fn(requests);
  } finally {
    globalThis.fetch = originalFetch;
  }
}
