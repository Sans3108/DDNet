import { getImageCodec } from '../../internal/imageCodec.js';
import { fetchCachedPng } from '../../internal/http.js';
import { DeepRequired, DDNetError } from '../../util.js';
import { CacheManager } from '../other/CacheManager.js';
import { renderTee7Raw, resolveTeeSkinRenderOptions } from './skinRenderer.js';
import { Asset, AssetType, assertSkinPart, TeeSkin7AssetTypes, TeeSkin7Options, TeeSkinEyeVariant, TeeSkinRenderOptions } from './skinTypes.js';

export { TeeSkin7AssetTypes, assertSkinPart };
export type { Asset, AssetType, TeeSkin7Options };

const TEEWORLDS_SKINS_BASE_URL = 'https://raw.githubusercontent.com/teeworlds/teeworlds/5d682733e482950f686663c129adc4b751c8d790/datasrc/skins';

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
    this.opts = {
      body: options?.body ?? 'standard',
      marking: options?.marking ?? null,
      decoration: options?.decoration ?? null,
      feet: options?.feet ?? 'standard',
      eyes: options?.eyes ?? 'standard'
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
      TeeSkin7.fetchPart('body', this.opts.body),
      TeeSkin7.fetchPart('feet', this.opts.feet),
      TeeSkin7.fetchPart('eyes', this.opts.eyes),
      this.opts.marking ? TeeSkin7.fetchPart('marking', this.opts.marking) : Promise.resolve(null),
      this.opts.decoration ? TeeSkin7.fetchPart('decoration', this.opts.decoration) : Promise.resolve(null)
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
      if (!codec.writeFile) throw new DDNetError('`saveFilePath` is not supported on this platform.');
      await codec.writeFile(options.saveFilePath, png);
    }

    return png;
  }

  /**
   * Fetch a skin part's PNG bytes, using the cache when possible.
   */
  private static async fetchPart<T extends AssetType>(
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
    const url = `${TEEWORLDS_SKINS_BASE_URL}/${type}/${asset}.png`;
    return await fetchCachedPng({
      url,
      cache: this.cache,
      force,
      errorMessage: 'An error has occurred while fetching a skin asset!',
      notFoundMessage: 'Asset not found!'
    });
  }
}
