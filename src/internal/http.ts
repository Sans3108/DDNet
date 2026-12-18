import type { ZodType } from 'zod';
import { DDNetError } from './errors.js';

/**
 * Minimal cache contract used by the shared fetch helpers.
 */
export interface CacheLike<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export interface JsonFetchOptions {
  /**
   * Context used when wrapping network or HTTP failures.
   */
  errorMessage: string;
  /**
   * Extra request headers.
   */
  headers?: Record<string, string>;
}

export interface SchemaParseOptions {
  /**
   * Endpoint URL involved in the failure.
   */
  url: string;
  /**
   * Human-readable name of the payload, used in error messages.
   */
  label: string;
}

export interface ParsedJsonOptions<T> extends SchemaParseOptions {
  /**
   * Zod schema used to validate the JSON payload.
   */
  schema: ZodType<T>;
  /**
   * Detects upstream "empty" payloads that mean the requested resource does
   * not exist (ddnet.org returns HTTP 200 `{}` for unknown players/maps).
   */
  isNotFound?: (data: unknown) => boolean;
  /**
   * Message for the NOT_FOUND error when {@link isNotFound} matches.
   */
  notFoundMessage?: string;
}

export interface ValidatedJsonOptions<T> extends JsonFetchOptions, ParsedJsonOptions<T> {}

/**
 * Checks whether a byte array starts with the PNG file signature.
 */
export function isPng(bytes: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return bytes.length >= signature.length && signature.every((byte, index) => bytes[index] === byte);
}

/**
 * Throws a NOT_FOUND or SCHEMA error if a parsed-only payload is invalid.
 */
export function parseFetchedJson<T>(data: unknown, options: ParsedJsonOptions<T>): T {
  if (options.isNotFound?.(data)) {
    throw new DDNetError(options.notFoundMessage ?? `Resource not found at ${options.url}.`, {
      code: 'NOT_FOUND',
      url: options.url
    });
  }

  const parsed = options.schema.safeParse(data);
  if (!parsed.success) {
    throw new DDNetError(`Invalid ${options.label} response from ${options.url}.`, {
      code: 'SCHEMA',
      url: options.url,
      cause: parsed.error
    });
  }

  return parsed.data;
}

/**
 * Fetches and parses a JSON response using the runtime's native fetch implementation.
 */
export async function fetchJson(url: string, options: JsonFetchOptions): Promise<unknown> {
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new DDNetError('This runtime does not provide the global fetch API.', {
      code: 'UNSUPPORTED_PLATFORM',
      url
    });
  }

  let response: Response;
  try {
    response = await fetchFn(url, options.headers ? { headers: options.headers } : undefined);
  } catch (error) {
    throw new DDNetError(options.errorMessage, {
      code: 'NETWORK',
      url,
      cause: error
    });
  }

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    throw new DDNetError(`${options.errorMessage} (HTTP ${response.status}${statusText})`, {
      code: response.status === 404 ? 'NOT_FOUND' : 'HTTP',
      status: response.status,
      url
    });
  }

  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw new DDNetError(options.errorMessage, {
      code: 'NETWORK',
      url,
      cause: error
    });
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const preview = text.trim().slice(0, 160);
    throw new DDNetError(`Invalid JSON response from ${url}${preview ? `: ${preview}` : '.'}`, {
      code: 'INVALID_RESPONSE',
      url,
      cause: error
    });
  }

  if (typeof data === 'string') {
    throw new DDNetError(`Unexpected JSON string response from ${url}.`, {
      code: 'INVALID_RESPONSE',
      url,
      cause: data
    });
  }

  return data;
}

/**
 * Fetches, validates and parses a JSON response without caching.
 */
export async function fetchValidatedJson<T>(options: ValidatedJsonOptions<T>): Promise<T> {
  const raw = await fetchJson(options.url, {
    errorMessage: options.errorMessage,
    headers: options.headers
  });

  return parseFetchedJson(raw, options);
}

export interface PngFetchOptions {
  /**
   * Optional abort signal used to cancel the request (for example a per-source timeout).
   */
  signal?: AbortSignal;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

/**
 * Fetches a PNG image and validates its content type and signature.
 */
export async function fetchPng(url: string, errorMessage: string, notFoundMessage = 'Resource not found!', options: PngFetchOptions = {}): Promise<Uint8Array> {
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new DDNetError('This runtime does not provide the global fetch API.', {
      code: 'UNSUPPORTED_PLATFORM',
      url
    });
  }

  let response: Response;
  try {
    response = await fetchFn(url, options.signal ? { headers: { Accept: 'image/png' }, signal: options.signal } : { headers: { Accept: 'image/png' } });
  } catch (error) {
    const aborted = options.signal?.aborted || isAbortError(error);
    throw new DDNetError(aborted ? `${errorMessage} (request timed out or was aborted)` : errorMessage, {
      code: aborted ? 'TIMEOUT' : 'NETWORK',
      url,
      cause: error
    });
  }

  if (response.status === 404) {
    throw new DDNetError(notFoundMessage, {
      code: 'NOT_FOUND',
      status: 404,
      url
    });
  }

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    throw new DDNetError(`${errorMessage} (HTTP ${response.status}${statusText})`, {
      code: 'HTTP',
      status: response.status,
      url
    });
  }

  const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'image/png') {
    throw new DDNetError(`Invalid response type from ${url}: expected "image/png" but received "${contentType || 'none'}".`, {
      code: 'INVALID_RESPONSE',
      url,
      cause: { contentType }
    });
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await response.arrayBuffer();
  } catch (error) {
    const aborted = options.signal?.aborted || isAbortError(error);
    throw new DDNetError(aborted ? `${errorMessage} (request timed out or was aborted)` : errorMessage, {
      code: aborted ? 'TIMEOUT' : 'NETWORK',
      url,
      cause: error
    });
  }

  const bytes = new Uint8Array(buffer);
  if (!isPng(bytes)) {
    throw new DDNetError(`Invalid PNG response from ${url}.`, {
      code: 'INVALID_RESPONSE',
      url
    });
  }

  return bytes;
}

export interface CachedJsonOptions<T> extends ParsedJsonOptions<T> {
  cache: CacheLike<unknown>;
  force?: boolean;
  /**
   * Context used when wrapping network or HTTP failures.
   */
  errorMessage: string;
  /**
   * Extra request headers.
   */
  headers?: Record<string, string>;
}

/**
 * Fetches JSON through a cache, validating payloads before they are stored.
 */
export async function fetchCachedJson<T>(options: CachedJsonOptions<T>): Promise<T> {
  const { url, schema, cache, force = false, errorMessage, headers } = options;

  if (!force) {
    const cached = await cache.get(url);
    if (cached !== undefined) {
      const parsed = schema.safeParse(cached);
      if (parsed.success) return parsed.data;
      await cache.delete(url);
    }
  }

  const raw = await fetchJson(url, { errorMessage, headers });
  const parsed = parseFetchedJson(raw, options);
  await cache.set(url, raw);
  return parsed;
}

export interface CachedPngOptions {
  url: string;
  cache: CacheLike<Uint8Array>;
  force?: boolean;
  errorMessage: string;
  notFoundMessage?: string;
  signal?: AbortSignal;
}

/**
 * Fetches PNG bytes through a cache after validating the response.
 */
export async function fetchCachedPng(options: CachedPngOptions): Promise<Uint8Array> {
  const { url, cache, force = false, errorMessage, notFoundMessage, signal } = options;

  if (!force) {
    const cached = await cache.get(url);
    if (cached !== undefined && isPng(cached)) return cached;
    if (cached !== undefined) await cache.delete(url);
  }

  const bytes = await fetchPng(url, errorMessage, notFoundMessage, { signal });
  await cache.set(url, bytes);
  return bytes;
}

export interface CachedPngTimeoutOptions extends CachedPngOptions {
  /**
   * Per-request timeout in milliseconds.
   */
  timeoutMs: number;
}

/**
 * Fetches PNG bytes through the cache with a per-request timeout and abort signal.
 */
export async function fetchCachedPngWithTimeout(options: CachedPngTimeoutOptions): Promise<Uint8Array> {
  const { timeoutMs, url, ...fetchOptions } = options;

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new DDNetError('`timeoutMs` must be a positive finite number.', {
      code: 'INVALID_INPUT',
      url,
      cause: { timeoutMs }
    });
  }

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(
        new DDNetError(`Request timed out after ${timeoutMs}ms.`, {
          code: 'TIMEOUT',
          url
        })
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([fetchCachedPng({ ...fetchOptions, url, signal: controller.signal }), timeout]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}
