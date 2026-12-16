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
   * Context used when wrapping network failures.
   */
  errorMessage: string;
  /**
   * Extra request headers.
   */
  headers?: Record<string, string>;
}

/**
 * Checks whether a byte array starts with the PNG file signature.
 */
export function isPng(bytes: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return bytes.length >= signature.length && signature.every((byte, index) => bytes[index] === byte);
}

/**
 * Fetches and parses a JSON response using the runtime's native fetch implementation.
 */
export async function fetchJson(url: string, options: JsonFetchOptions): Promise<unknown> {
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new DDNetError('This runtime does not provide the global fetch API.');
  }

  let response: Response;
  try {
    response = await fetchFn(url, options.headers ? { headers: options.headers } : undefined);
  } catch (error) {
    throw new DDNetError(options.errorMessage, error);
  }

  if (!response.ok) {
    throw new DDNetError(`${options.errorMessage} (HTTP ${response.status})`, {
      url,
      status: response.status,
      statusText: response.statusText
    });
  }

  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw new DDNetError(options.errorMessage, error);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new DDNetError('Invalid response!', { url, body: text.slice(0, 500), error });
  }

  if (typeof data === 'string') {
    throw new DDNetError('Invalid response!', { url, data });
  }

  return data;
}

/**
 * Fetches a PNG image and validates its content type and signature.
 */
export async function fetchPng(url: string, errorMessage: string, notFoundMessage = 'Resource not found!'): Promise<Uint8Array> {
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new DDNetError('This runtime does not provide the global fetch API.');
  }

  let response: Response;
  try {
    response = await fetchFn(url, { headers: { Accept: 'image/png' } });
  } catch (error) {
    throw new DDNetError(errorMessage, error);
  }

  if (response.status === 404) {
    throw new DDNetError(notFoundMessage, { url });
  }

  if (!response.ok) {
    throw new DDNetError(errorMessage, { url, status: response.status, statusText: response.statusText });
  }

  const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'image/png') {
    throw new DDNetError('Invalid response type!', { url, contentType });
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await response.arrayBuffer();
  } catch (error) {
    throw new DDNetError(errorMessage, error);
  }

  const bytes = new Uint8Array(buffer);
  if (!isPng(bytes)) {
    throw new DDNetError('Invalid response type!', { url, message: 'Response is not a valid PNG image.' });
  }

  return bytes;
}

export interface CachedJsonOptions<T> extends JsonFetchOptions {
  url: string;
  schema: ZodType<T>;
  cache: CacheLike<unknown>;
  force?: boolean;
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
  const parsed = schema.safeParse(raw);

  if (!parsed.success) {
    throw new DDNetError('Failed to parse received data.', parsed.error);
  }

  await cache.set(url, raw);
  return parsed.data;
}

export interface CachedPngOptions {
  url: string;
  cache: CacheLike<Uint8Array>;
  force?: boolean;
  errorMessage: string;
  notFoundMessage?: string;
}

/**
 * Fetches PNG bytes through a cache after validating the response.
 */
export async function fetchCachedPng(options: CachedPngOptions): Promise<Uint8Array> {
  const { url, cache, force = false, errorMessage, notFoundMessage } = options;

  if (!force) {
    const cached = await cache.get(url);
    if (cached !== undefined && isPng(cached)) return cached;
    if (cached !== undefined) await cache.delete(url);
  }

  const bytes = await fetchPng(url, errorMessage, notFoundMessage);
  await cache.set(url, bytes);
  return bytes;
}
