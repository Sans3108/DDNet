import { getImageCodec } from '../../internal/imageCodec.js';
import { fetchCachedPngWithTimeout } from '../../internal/http.js';
import { DeepRequired, DDNetError } from '../../util.js';
import { CacheManager } from '../other/CacheManager.js';
import { renderTee7Raw, resolveTeeSkinRenderOptions } from './skinRenderer.js';
import { normalizeSkinBaseUrl } from './skinSources.js';
import { Asset, AssetType, assertSkinPart, TeeSkin7AssetTypes, TeeSkin7Options, TeeSkinEyeVariant, TeeSkinRenderOptions } from './skinTypes.js';

export { TeeSkin7AssetTypes, assertSkinPart };
export type { Asset, AssetType, TeeSkin7Options };

const TEEWORLDS_SKINS_BASE_URL = 'https://raw.githubusercontent.com/teeworlds/teeworlds/5d682733e482950f686663c129adc4b751c8d790/datasrc/skins';
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Class used to render TW 0.7 skins (teeworlds).
 */
export class TeeSkin7 {
  /**
   * 0.7 Tee Skin part responses cache. (48h default TTL)
   */
  private static cache = new CacheManager<Uint8Array>('teeParts7-cache', 48 * 60 * 60 * 1000); // 48h ttl

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link TeeSkin7.cache}.
   */
  public static clearCache = this.cache.clearCache;

  /**
   * Options for this instance.
   */
  public opts: DeepRequired<TeeSkin7Options>;

  /**
   * Construct a new {@link TeeSkin7} instance.
   */
  constructor(options?: TeeSkin7Options) {
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new DDNetError('`timeoutMs` must be a positive finite number.', {
        code: 'INVALID_INPUT',
        cause: { timeoutMs }
      });
    }

    this.opts = {
      body: options?.body ?? 'standard',
      marking: options?.marking ?? null,
      decoration: options?.decoration ?? null,
      feet: options?.feet ?? 'standard',
      eyes: options?.eyes ?? 'standard',
      baseUrl: normalizeSkinBaseUrl(options?.baseUrl ?? TEEWORLDS_SKINS_BASE_URL),
      timeoutMs
    };
  }

  /**
   * Renders the tee skin image.
   */
  public async render(
    /**
     * Render options to use.
     */
    options: Omit<TeeSkinRenderOptions, 'eyeVariant'> & {
      eyeVariant?: Exclude<TeeSkinEyeVariant, TeeSkinEyeVariant.dead>;
    } = {}
  ): Promise<Uint8Array> {
    const resolved = resolveTeeSkinRenderOptions(options);
    const [body, feet, eyes, marking, decoration] = await Promise.all([
      this.fetchPart('body', this.opts.body, options.force),
      this.fetchPart('feet', this.opts.feet, options.force),
      this.fetchPart('eyes', this.opts.eyes, options.force),
      this.opts.marking ? this.fetchPart('marking', this.opts.marking, options.force) : Promise.resolve(null),
      this.opts.decoration ? this.fetchPart('decoration', this.opts.decoration, options.force) : Promise.resolve(null)
    ]);

    const codec = getImageCodec();
    const [bodyRaw, feetRaw, eyesRaw, markingRaw, decorationRaw] = await Promise.all([codec.decodePng(body), codec.decodePng(feet), codec.decodePng(eyes), marking ? codec.decodePng(marking) : Promise.resolve(null), decoration ? codec.decodePng(decoration) : Promise.resolve(null)]);

    const rendered = renderTee7Raw(
      {
        body: bodyRaw,
        feet: feetRaw,
        eyes: eyesRaw,
        marking: markingRaw,
        decoration: decorationRaw
      },
      resolved
    );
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
   * Fetch a skin part's PNG bytes, using the cache when possible.
   */
  private async fetchPart<T extends AssetType>(
    /**
     * The type of the asset.
     */
    type: T,
    /**
     * The name of the asset.
     */
    asset: Asset<T>,
    /**
     * Wether to bypass the cache.
     */
    force = false
  ): Promise<Uint8Array> {
    const url = `${this.opts.baseUrl}${type}/${encodeURIComponent(asset)}.png`;
    return await fetchCachedPngWithTimeout({
      url,
      cache: TeeSkin7.cache,
      force,
      timeoutMs: this.opts.timeoutMs,
      errorMessage: `Failed to fetch 0.7 skin asset "${type}/${asset}".`,
      notFoundMessage: `0.7 skin asset "${type}/${asset}" was not found.`
    });
  }
}
