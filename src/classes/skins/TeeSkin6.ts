import { getImageCodec } from '../../internal/imageCodec.js';
import { DDNetError, type DDNetErrorCode } from '../../internal/errors.js';
import { fetchCachedPngWithTimeout } from '../../internal/http.js';
import type { RequestOptions } from '../../options.js';
import { CacheManager } from '../other/CacheManager.js';
import { renderTee6Raw, resolveTeeSkinRenderOptions } from './skinRenderer.js';
import { createSkinSource, DEFAULT_TEE_SKIN_6_SOURCES, normalizeSkinBaseUrl } from './skinSources.js';
import type { D2Required, ResolvedTeeSkin6Options, SkinSource, TeeSkin6Options, TeeSkinRenderOptions } from './skinTypes.js';

export type { D2Required, ResolvedTeeSkin6Options, SkinSource, TeeSkin6Options };

const DEFAULT_TIMEOUT_MS = 5000;
const RESOLVED_SOURCE_TTL_MS = 60 * 60 * 1000;

interface SkinAttempt {
  sourceId: string;
  url: string;
  kind: 'miss' | 'invalid' | 'error';
  code?: string;
  status?: number;
  message: string;
}

function isMissError(error: DDNetError): boolean {
  return error.code === 'NOT_FOUND' || (error.code === 'HTTP' && (error.status === 400 || error.status === 410));
}

/**
 * Class used to render TW 0.6 skins (DDNet).
 */
export class TeeSkin6 {
  /**
   * 0.6 Tee Skin file responses cache. (48h default TTL)
   */
  private static cache = new CacheManager<Uint8Array>('teeSkins6-cache', 48 * 60 * 60 * 1000); // 48h ttl

  /**
   * Cache of the source id that last resolved a skin name for a given source chain.
   */
  private static resolvedSourceCache = new CacheManager<string>('teeSkins6-source-cache', RESOLVED_SOURCE_TTL_MS);

  /**
   * In-flight skin fetches keyed by source chain + skin name.
   */
  private static inFlight = new Map<string, Promise<Uint8Array>>();

  /**
   * Sets the TTL (Time-To-Live) for newly cached skin data. The resolved-source
   * preference cache keeps its own shorter fixed TTL.
   */
  public static setTTL = (ttlMs?: number): void => {
    TeeSkin6.cache.setTTL(ttlMs);
  };

  /**
   * Clears the {@link TeeSkin6.cache} and resolved-source cache.
   */
  public static clearCache = async (): Promise<void> => {
    await Promise.all([TeeSkin6.cache.clearCache(), TeeSkin6.resolvedSourceCache.clearCache()]);
    TeeSkin6.inFlight.clear();
  };

  /**
   * Options for this instance.
   */
  public readonly opts: ResolvedTeeSkin6Options;

  /**
   * Skin file bytes.
   */
  private ogFileBuf: Uint8Array;

  /**
   * Stable signature for the configured source chain, used for cache keys.
   */
  private readonly chainSignature: string;

  /**
   * Construct a new {@link TeeSkin6} instance.
   */
  constructor(options: TeeSkin6Options = {}) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new DDNetError('`timeoutMs` must be a positive finite number.', {
        code: 'INVALID_INPUT',
        cause: { timeoutMs }
      });
    }

    let skinSources: readonly SkinSource[];
    let skinDbUrl: string | null = null;

    if (options.skinDbUrl !== undefined) {
      if (options.skinDbUrl.trim().length === 0) {
        throw new DDNetError('`skinDbUrl` must not be empty.', { code: 'INVALID_INPUT' });
      }

      skinDbUrl = normalizeSkinBaseUrl(options.skinDbUrl);
      skinSources = [createSkinSource('custom', skinDbUrl)];
    } else if (options.skinSources !== undefined) {
      if (options.skinSources.length === 0) {
        throw new DDNetError('`skinSources` must contain at least one skin source.', { code: 'INVALID_INPUT' });
      }

      skinSources = [...options.skinSources];
    } else {
      skinSources = DEFAULT_TEE_SKIN_6_SOURCES;
    }

    const skinResource = options.skinResource ?? 'default';
    this.opts = {
      skinResource,
      skinDbUrl,
      skinSources,
      timeoutMs,
      fallbackOnError: options.fallbackOnError ?? true
    };
    this.chainSignature = skinSources.map(source => `${source.id}\0${source.buildUrl('')}`).join('\u0001');
    this.ogFileBuf = typeof skinResource === 'string' ? new Uint8Array() : skinResource;
  }

  /**
   * Get the skin PNG bytes, resolving the configured sources in order.
   */
  public async getSkinFileBuf(options: RequestOptions = {}): Promise<Uint8Array> {
    if (typeof this.opts.skinResource !== 'string') return this.ogFileBuf;

    const name = this.opts.skinResource;
    const force = options.force ?? false;
    const cacheKey = `${this.chainSignature}\0${name}`;
    const inFlightKey = `${cacheKey}\0${force ? 'force' : 'default'}`;

    const pending = TeeSkin6.inFlight.get(inFlightKey);
    if (pending) {
      const bytes = await pending;
      this.ogFileBuf = bytes;
      return bytes;
    }

    const work = (async () => {
      if (force) await TeeSkin6.resolvedSourceCache.delete(cacheKey);
      return await this.fetchFromSources(name, cacheKey, force);
    })().finally(() => {
      if (TeeSkin6.inFlight.get(inFlightKey) === work) TeeSkin6.inFlight.delete(inFlightKey);
    });

    TeeSkin6.inFlight.set(inFlightKey, work);

    const bytes = await work;
    this.ogFileBuf = bytes;
    return bytes;
  }

  /**
   * Renders a tee image.
   */
  public async render(
    /**
     * Render options to use.
     */
    options: TeeSkinRenderOptions = {}
  ): Promise<Uint8Array> {
    const resolved = resolveTeeSkinRenderOptions(options);
    const skinBytes = await this.getSkinFileBuf({ force: options.force });
    const codec = getImageCodec();
    const sheet = await codec.decodePng(skinBytes);
    const rendered = renderTee6Raw(sheet, resolved);
    const png = await codec.encodePng(rendered);

    if (options.saveFilePath) {
      if (!codec.writeFile) {
        throw new DDNetError('`saveFilePath` is not supported on this platform.', {
          code: 'UNSUPPORTED_PLATFORM'
        });
      }
      await codec.writeFile(options.saveFilePath, png);
    }

    return png;
  }

  /**
   * Tries the configured sources in fallback order until one returns a valid PNG.
   */
  private async fetchFromSources(name: string, cacheKey: string, force: boolean): Promise<Uint8Array> {
    const resolvedId = force ? undefined : await TeeSkin6.resolvedSourceCache.get(cacheKey);
    const sources = [...this.opts.skinSources];
    if (resolvedId) {
      const index = sources.findIndex(source => source.id === resolvedId);
      if (index > 0) sources.unshift(...sources.splice(index, 1));
    }

    const attempts: SkinAttempt[] = [];

    for (const source of sources) {
      let url: string;

      try {
        url = source.buildUrl(name);
      } catch (error) {
        const wrapped = new DDNetError(`Skin source "${source.id}" failed to build a URL for "${name}".`, {
          code: 'INVALID_INPUT',
          cause: error
        });
        attempts.push({
          sourceId: source.id,
          url: '',
          kind: 'error',
          code: wrapped.code,
          message: wrapped.message
        });
        if (!this.opts.fallbackOnError) throw wrapped;
        continue;
      }

      try {
        const bytes = await this.fetchSource(url, name, source.id, force);
        await TeeSkin6.resolvedSourceCache.set(cacheKey, source.id);
        return bytes;
      } catch (error) {
        const detailed =
          error instanceof DDNetError ? error : (
            new DDNetError(`Failed to fetch skin "${name}" from source "${source.id}".`, {
              code: 'UNKNOWN',
              url,
              cause: error
            })
          );

        if (detailed.code === 'UNSUPPORTED_PLATFORM' || detailed.code === 'MISSING_DEPENDENCY') {
          throw detailed;
        }

        const kind: SkinAttempt['kind'] =
          isMissError(detailed) ? 'miss'
          : detailed.code === 'INVALID_RESPONSE' ? 'invalid'
          : 'error';

        attempts.push({
          sourceId: source.id,
          url,
          kind,
          code: detailed.code,
          status: detailed.status,
          message: detailed.message
        });

        if (kind === 'error' && !this.opts.fallbackOnError) {
          throw detailed;
        }
      }
    }

    const providerError = attempts.find(attempt => attempt.kind === 'error');
    const invalidError = attempts.find(attempt => attempt.kind === 'invalid');
    const primary = providerError ?? invalidError;

    if (primary) {
      throw new DDNetError(`Failed to fetch skin "${name}" from all configured sources: ${primary.message}`, {
        code: (primary.code ?? 'UNKNOWN') as DDNetErrorCode,
        status: primary.status,
        url: primary.url,
        cause: attempts
      });
    }

    throw new DDNetError(`Skin "${name}" was not found in any configured source.`, {
      code: 'NOT_FOUND',
      cause: attempts
    });
  }

  /**
   * Fetches one source URL through the PNG cache with a per-source timeout.
   */
  private async fetchSource(url: string, name: string, sourceId: string, force: boolean): Promise<Uint8Array> {
    return await fetchCachedPngWithTimeout({
      url,
      cache: TeeSkin6.cache,
      force,
      timeoutMs: this.opts.timeoutMs,
      errorMessage: `Failed to fetch skin "${name}" from source "${sourceId}".`,
      notFoundMessage: `Skin "${name}" was not found in source "${sourceId}".`
    });
  }
}
