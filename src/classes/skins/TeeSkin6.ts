import { getImageCodec } from '../../internal/imageCodec.js';
import { fetchCachedPng } from '../../internal/http.js';
import { DDNetError } from '../../util.js';
import { CacheManager } from '../other/CacheManager.js';
import { renderTee6Raw, resolveTeeSkinRenderOptions } from './skinRenderer.js';
import { D2Required, TeeSkin6Options, TeeSkinRenderOptions } from './skinTypes.js';

export type { D2Required, TeeSkin6Options };

/**
 * Class used to render TW 0.6 skins (DDNet).
 */
export class TeeSkin6 {
  /**
   * 0.6 Tee Skin file responses cache. (48h default TTL)
   */
  private static cache = new CacheManager<Uint8Array>('teeSkins6-cache', 48 * 60 * 60 * 1000); // 48h ttl

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link TeeSkin6.cache}.
   */
  public static clearCache = this.cache.clearCache;

  /**
   * Options for this instance.
   */
  public readonly opts: D2Required<TeeSkin6Options>;

  /**
   * Skin file bytes.
   */
  private ogFileBuf: Uint8Array;

  /**
   * Construct a new {@link TeeSkin6} instance.
   */
  constructor(options: TeeSkin6Options = {}) {
    this.opts = {
      skinResource: options.skinResource ?? 'default',
      skinDbUrl: options.skinDbUrl ?? 'https://skins.scrumplex.net/skin/'
    };

    if (typeof this.opts.skinResource === 'string') {
      this.ogFileBuf = new Uint8Array();
    } else {
      this.ogFileBuf = this.opts.skinResource;
    }
  }

  /**
   * Get the skin PNG bytes.
   */
  public async getSkinFileBuf(
    /**
     * Wether to bypass the cache when fetching.
     */
    force = false
  ): Promise<Uint8Array> {
    if (typeof this.opts.skinResource !== 'string') return this.ogFileBuf;

    const url = `${this.opts.skinDbUrl}${encodeURIComponent(this.opts.skinResource)}.png`;
    this.ogFileBuf = await fetchCachedPng({
      url,
      cache: TeeSkin6.cache,
      force,
      errorMessage: 'An error has occurred while fetching the skin!',
      notFoundMessage: 'Skin not found! Try changing the `dbUrl`.'
    });

    return this.ogFileBuf;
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
    const skinBytes = await this.getSkinFileBuf();
    const codec = getImageCodec();
    const sheet = await codec.decodePng(skinBytes);
    const rendered = renderTee6Raw(sheet, resolved);
    const png = await codec.encodePng(rendered);

    if (options.saveFilePath) {
      if (!codec.writeFile) throw new DDNetError('`saveFilePath` is not supported on this platform.');
      await codec.writeFile(options.saveFilePath, png);
    }

    return png;
  }
}
